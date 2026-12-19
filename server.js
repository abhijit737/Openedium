const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const Parser = require('rss-parser');
const cheerio = require('cheerio');
const { marked } = require('marked');
const sanitizeHtml = require('sanitize-html');
const QRCode = require('qrcode');
const {
  initDatabase,
  queryAll,
  queryOne,
  runSql,
  mapArticleRow,
  saveDbSync
} = require('./db');

const app = express();
const PORT = process.env.PORT || 3456;

// In-memory response cache for high-throughput reads
const feedCache = new Map();
function invalidateArticleCache() {
  feedCache.clear();
}

const DEFAULT_ADMIN_PASSWORD = process.env.OPENREAD_ADMIN_PASSWORD || 'admin123';
const activeAdminTokens = new Set();

function hashPasscode(passcode) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(passcode), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPasscodeHash(passcode, stored) {
  const parts = String(stored || '').split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(String(passcode), salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function verifyAdminPassword(inputPassword) {
  if (!inputPassword) return false;
  // Env var always acts as an emergency override if explicitly set
  if (process.env.OPENREAD_ADMIN_PASSWORD && inputPassword === process.env.OPENREAD_ADMIN_PASSWORD) {
    return true;
  }
  const row = queryOne("SELECT value FROM settings WHERE key = 'admin_passcode_hash'");
  if (row && row.value) {
    return verifyPasscodeHash(inputPassword, row.value);
  }
  return inputPassword === DEFAULT_ADMIN_PASSWORD;
}

const VALID_POST_TYPES = [
  'Technology',
  'Programming',
  'Life',
  'Society',
  'Culture',
  'Business'
];

function requireSuperuser(req, res, next) {
  const token = req.headers['x-admin-token'] || '';
  if (!token || !activeAdminTokens.has(token)) {
    return res.status(403).json({ error: 'Superuser access required.' });
  }
  next();
}

// Database-backed helpers (SQLite via db.js)
function insertArticle(a) {
  runSql(
    `INSERT INTO articles
      (id, title, subtitle, author, authorEmail, authorHandle, publishedAt, tags, source, postType, canonicalUrl, isMeteredPreview, pinned, claps, readingTime, contentHtml)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      a.id,
      a.title,
      a.subtitle || '',
      a.author || 'Anonymous',
      a.authorEmail || '',
      a.authorHandle || '',
      a.publishedAt,
      JSON.stringify(a.tags || []),
      a.source || 'community',
      a.postType || 'Technology',
      a.canonicalUrl || '',
      a.isMeteredPreview ? 1 : 0,
      a.pinned ? 1 : 0,
      Number(a.claps) || 0,
      Number(a.readingTime) || 1,
      a.contentHtml || ''
    ]
  );
  invalidateArticleCache();
}

const SUPPORT_CONFIG = {
  upiId: process.env.OPENREAD_UPI_ID || 'openread@upi',
  upiName: process.env.OPENREAD_UPI_NAME || 'Openedium',
  razorpayKeyId: process.env.RAZORPAY_KEY_ID || '',
  razorpayLink: process.env.RAZORPAY_PAYMENT_LINK || 'https://razorpay.me/@abhijit3854'
};

app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, x-admin-token');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h', etag: true }));

const rssParser = new Parser({
  timeout: 10000,
  customFields: {
    item: [['content:encoded', 'contentEncoded']]
  }
});

const SANITIZE_OPTIONS = {
  allowedTags: [
    'p', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'pre', 'code',
    'ul', 'ol', 'li', 'a', 'img', 'strong', 'b', 'em', 'i',
    'figure', 'figcaption', 'hr', 'br'
  ],
  allowedAttributes: {
    a: ['href', 'target', 'rel'],
    img: ['src', 'alt', 'title']
  },
  allowedSchemes: ['http', 'https'],
  transformTags: {
    a: sanitizeHtml.simpleTransform('a', {
      target: '_blank',
      rel: 'noopener noreferrer nofollow'
    })
  }
};

// Removed legacy JSON read/write helpers in favor of SQLite (db.js)

function estimateReadingTime(html) {
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const words = text ? text.split(' ').length : 0;
  return Math.max(1, Math.ceil(words / 200));
}

function makeExcerpt(html, maxLen = 180) {
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen).trim() + '...';
}

function slugify(str) {
  return String(str)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60) + '-' + Date.now().toString(36);
}

function isSafeExternalUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host === '0.0.0.0' ||
      host.endsWith('.local')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function normalizeMediumFeedUrl(input) {
  const trimmed = String(input || '').trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    if (!isSafeExternalUrl(trimmed)) return null;
    const u = new URL(trimmed);
    // Convert profile/publication URL to feed URL if user pasted a regular Medium URL
    if (u.hostname === 'medium.com' || u.hostname.endsWith('.medium.com')) {
      if (!u.pathname.startsWith('/feed/')) {
        const cleanPath = u.pathname.replace(/^\/+/, '');
        if (cleanPath) {
          return `${u.origin}/feed/${cleanPath}`;
        }
      }
      return u.toString();
    }
    return u.toString();
  }

  // Handle @username or publication slug
  const clean = trimmed.replace(/^\/+/, '');
  return `https://medium.com/feed/${clean}`;
}

// GET /api/articles - Paginated, cached, lightweight feed (authorEmail ONLY returned to Superuser)
app.get('/api/articles', (req, res) => {
  const { tag, q, source, postType } = req.query;
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const adminToken = req.headers['x-admin-token'] || '';
  const isSuperuser = Boolean(adminToken && activeAdminTokens.has(adminToken));
  const cacheKey = `${isSuperuser ? 'admin' : 'pub'}|${source || ''}|${postType || ''}|${tag || ''}|${q || ''}|${limit}|${offset}`;

  if (feedCache.has(cacheKey)) {
    return res.json(feedCache.get(cacheKey));
  }

  const where = [];
  const params = [];
  if (source && source !== 'all') {
    where.push('source = ?');
    params.push(source);
  }
  if (postType && postType !== 'All') {
    where.push('postType = ?');
    params.push(postType);
  }
  if (tag && tag !== 'All') {
    where.push('(LOWER(tags) LIKE ? OR LOWER(postType) = ?)');
    params.push(`%"${tag.toLowerCase()}"%`, tag.toLowerCase());
  }
  if (q && q.trim()) {
    const needle = `%${q.trim().toLowerCase()}%`;
    where.push('(LOWER(title) LIKE ? OR LOWER(subtitle) LIKE ? OR LOWER(author) LIKE ? OR LOWER(tags) LIKE ? OR LOWER(postType) LIKE ?)');
    params.push(needle, needle, needle, needle, needle);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = queryAll(
    `SELECT id, title, subtitle, author, ${isSuperuser ? 'authorEmail, ' : ''}authorHandle, publishedAt, tags, source, postType, canonicalUrl, isMeteredPreview, pinned, claps, readingTime
     FROM articles ${whereSql}
     ORDER BY pinned DESC, publishedAt DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const summaries = rows.map((row) => {
    const a = mapArticleRow(row);
    a.excerpt = a.subtitle || '';
    if (isSuperuser) {
      a.authorEmail = row.authorEmail || '';
    }
    return a;
  });

  if (feedCache.size > 200) feedCache.clear();
  feedCache.set(cacheKey, summaries);
  res.json(summaries);
});

// GET /api/articles/:id
app.get('/api/articles/:id', (req, res) => {
  const cacheKey = `article:${req.params.id}`;
  if (feedCache.has(cacheKey)) {
    return res.json(feedCache.get(cacheKey));
  }
  const row = queryOne('SELECT * FROM articles WHERE id = ?', [req.params.id]);
  if (!row) {
    return res.status(404).json({ error: 'Article not found' });
  }
  const article = mapArticleRow(row);
  if (feedCache.size > 200) feedCache.clear();
  feedCache.set(cacheKey, article);
  res.json(article);
});

function validateMediaLimits(html) {
  const $ = cheerio.load(html || '');
  const imageCount = $('img').length;
  const linkCount = $('a').length;
  if (imageCount > 10) {
    return { ok: false, imageCount, linkCount, error: `Maximum 10 images allowed per article (found ${imageCount}).` };
  }
  if (linkCount > 20) {
    return { ok: false, imageCount, linkCount, error: `Maximum 20 links allowed per article (found ${linkCount}).` };
  }
  return { ok: true, imageCount, linkCount, error: '' };
}

// POST /api/preview - Render Markdown preview safely before publishing
app.post('/api/preview', (req, res) => {
  const { markdown } = req.body || {};
  const rawHtml = marked.parse(String(markdown || '').trim(), { breaks: true });
  const contentHtml = sanitizeHtml(rawHtml, SANITIZE_OPTIONS);
  const media = validateMediaLimits(contentHtml);
  res.json({
    contentHtml,
    readingTime: estimateReadingTime(contentHtml),
    ...media
  });
});

// POST /api/articles - Publish a new open-access article (title, author, authorEmail, postType mandatory)
app.post('/api/articles', (req, res) => {
  const { title, subtitle, author, authorEmail, postType, tags, markdown } = req.body || {};
  if (!title || !title.trim() || !markdown || !markdown.trim()) {
    return res.status(400).json({ error: 'Title and article content are required.' });
  }
  if (!author || !author.trim()) {
    return res.status(400).json({ error: 'Author name is mandatory.' });
  }
  const cleanEmail = String(authorEmail || '').trim();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'A valid author email is mandatory (kept private for admin only).' });
  }
  if (!postType || !VALID_POST_TYPES.includes(postType)) {
    return res.status(400).json({
      error: `Post Type is mandatory. Choose one of: ${VALID_POST_TYPES.join(', ')}.`
    });
  }

  const rawHtml = marked.parse(markdown.trim(), { breaks: true });
  const contentHtml = sanitizeHtml(rawHtml, SANITIZE_OPTIONS);
  const media = validateMediaLimits(contentHtml);
  if (!media.ok) {
    return res.status(400).json({ error: media.error });
  }
  const parsedTags = Array.isArray(tags)
    ? tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 5)
    : String(tags || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 5);

  const newArticle = {
    id: slugify(title),
    title: title.trim(),
    subtitle: (subtitle || '').trim() || makeExcerpt(contentHtml, 140),
    author: author.trim(),
    authorEmail: cleanEmail,
    authorHandle: '',
    publishedAt: new Date().toISOString(),
    tags: parsedTags.length ? parsedTags : ['General'],
    source: 'community',
    postType,
    canonicalUrl: '',
    isMeteredPreview: false,
    pinned: false,
    claps: 0,
    readingTime: estimateReadingTime(contentHtml),
    contentHtml
  };

  insertArticle(newArticle);
  // Never expose authorEmail in public API response
  const { authorEmail: _hidden, ...publicArticle } = newArticle;
  res.status(201).json(publicArticle);
});

// POST /api/articles/:id/clap
app.post('/api/articles/:id/clap', (req, res) => {
  const row = queryOne('SELECT id, claps FROM articles WHERE id = ?', [req.params.id]);
  if (!row) {
    return res.status(404).json({ error: 'Article not found' });
  }
  const nextClaps = (Number(row.claps) || 0) + 1;
  runSql('UPDATE articles SET claps = ? WHERE id = ?', [nextClaps, req.params.id]);
  invalidateArticleCache();
  res.json({ id: req.params.id, claps: nextClaps });
});

// DELETE /api/articles/:id (Superuser only)
app.delete('/api/articles/:id', requireSuperuser, (req, res) => {
  const row = queryOne('SELECT id FROM articles WHERE id = ?', [req.params.id]);
  if (!row) {
    return res.status(404).json({ error: 'Article not found' });
  }
  runSql('DELETE FROM articles WHERE id = ?', [req.params.id]);
  invalidateArticleCache();
  res.json({ deleted: true });
});

// POST /api/articles/:id/pin (Superuser only - mark what to keep/feature)
app.post('/api/articles/:id/pin', requireSuperuser, (req, res) => {
  const row = queryOne('SELECT id, pinned FROM articles WHERE id = ?', [req.params.id]);
  if (!row) {
    return res.status(404).json({ error: 'Article not found' });
  }
  const nextPinned = row.pinned ? 0 : 1;
  runSql('UPDATE articles SET pinned = ? WHERE id = ?', [nextPinned, req.params.id]);
  invalidateArticleCache();
  res.json({ id: req.params.id, pinned: Boolean(nextPinned) });
});

// POST /api/admin/login - Authenticate Superuser
app.post('/api/admin/login', (req, res) => {
  const { password } = req.body || {};
  if (!verifyAdminPassword(password)) {
    return res.status(401).json({ error: 'Invalid superuser passcode.' });
  }
  const token = crypto.randomBytes(24).toString('hex');
  activeAdminTokens.add(token);
  res.json({ role: 'superuser', token });
});

// POST /api/admin/change-password - Change Superuser passcode & revoke all other sessions
app.post('/api/admin/change-password', requireSuperuser, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!verifyAdminPassword(currentPassword)) {
    return res.status(401).json({ error: 'Current passcode is incorrect.' });
  }
  if (!newPassword || String(newPassword).trim().length < 6) {
    return res.status(400).json({ error: 'New passcode must be at least 6 characters.' });
  }
  const hashed = hashPasscode(String(newPassword).trim());
  runSql(
    `INSERT INTO settings (key, value) VALUES ('admin_passcode_hash', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [hashed]
  );
  // Immediately kick out all other active superuser sessions
  activeAdminTokens.clear();
  const freshToken = crypto.randomBytes(24).toString('hex');
  activeAdminTokens.add(freshToken);
  res.json({ updated: true, token: freshToken });
});

app.post('/api/admin/logout', (req, res) => {
  const token = req.headers['x-admin-token'] || '';
  activeAdminTokens.delete(token);
  res.json({ loggedOut: true });
});

// POST /api/visits - Track visitor session & optional 10s survey answers
app.post('/api/visits', (req, res) => {
  const { sessionId, nation, gender, profession, skipped } = req.body || {};
  const id = String(sessionId || crypto.randomBytes(8).toString('hex')).slice(0, 64);
  const existing = queryOne('SELECT visitedAt FROM visits WHERE sessionId = ?', [id]);
  const now = new Date().toISOString();

  const cleanNation = String(nation || '').trim().slice(0, 60);
  const cleanGender = String(gender || '').trim().slice(0, 20);
  const cleanProfession = String(profession || '').trim().slice(0, 60);
  const answered = Boolean(cleanNation || cleanGender || cleanProfession);

  runSql(
    `INSERT INTO visits (sessionId, nation, gender, profession, skipped, answered, userAgent, visitedAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(sessionId) DO UPDATE SET
       nation = excluded.nation,
       gender = excluded.gender,
       profession = excluded.profession,
       skipped = excluded.skipped,
       answered = excluded.answered,
       updatedAt = excluded.updatedAt`,
    [
      id,
      cleanNation,
      cleanGender,
      cleanProfession,
      skipped ? 1 : 0,
      answered ? 1 : 0,
      String(req.headers['user-agent'] || '').slice(0, 120),
      existing ? existing.visitedAt : now,
      now
    ]
  );

  res.status(201).json({ ok: true, sessionId: id });
});

// GET /api/admin/stats - Superuser statistics dashboard data (SQL GROUP BY aggregations)
app.get('/api/admin/stats', requireSuperuser, (req, res) => {
  const visitSummary = queryOne(
    `SELECT COUNT(*) AS totalVisits,
            COALESCE(SUM(answered), 0) AS answeredSurveys,
            COALESCE(SUM(skipped), 0) AS skippedSurveys
     FROM visits`
  ) || { totalVisits: 0, answeredSurveys: 0, skippedSurveys: 0 };

  const articleStats = queryOne(
    'SELECT COUNT(*) AS totalArticles, COALESCE(SUM(pinned), 0) AS pinnedArticles, COALESCE(SUM(claps), 0) AS totalClaps FROM articles'
  ) || { totalArticles: 0, pinnedArticles: 0, totalClaps: 0 };

  const supporterStats = queryOne('SELECT COUNT(*) AS totalSupporters FROM supporters') || { totalSupporters: 0 };

  const groupVisitsBy = (col) =>
    queryAll(
      `SELECT CASE
                WHEN ${col} IS NOT NULL AND ${col} != '' THEN ${col}
                WHEN skipped = 1 THEN 'Skipped'
                ELSE 'Not Answered'
              END AS label,
              COUNT(*) AS count
       FROM visits
       GROUP BY label
       ORDER BY count DESC
       LIMIT 25`
    ).map((r) => ({ label: r.label, count: Number(r.count) }));

  const recentVisits = queryAll('SELECT * FROM visits ORDER BY visitedAt DESC LIMIT 25').map((v) => ({
    ...v,
    skipped: Boolean(v.skipped),
    answered: Boolean(v.answered)
  }));

  const supporters = queryAll('SELECT * FROM supporters ORDER BY createdAt DESC LIMIT 500');
  const supporterTotals = queryAll(
    'SELECT currency, COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count FROM supporters GROUP BY currency'
  ).map((r) => ({
    currency: r.currency || 'USD',
    total: Number(r.total) || 0,
    count: Number(r.count) || 0
  }));

  const moderationArticles = queryAll(
    'SELECT id, title, author, authorEmail, postType, publishedAt, pinned FROM articles ORDER BY pinned DESC, publishedAt DESC LIMIT 200'
  ).map((a) => ({
    ...a,
    pinned: Boolean(a.pinned)
  }));

  res.json({
    summary: {
      totalVisits: Number(visitSummary.totalVisits) || 0,
      answeredSurveys: Number(visitSummary.answeredSurveys) || 0,
      skippedSurveys: Number(visitSummary.skippedSurveys) || 0,
      totalArticles: Number(articleStats.totalArticles) || 0,
      pinnedArticles: Number(articleStats.pinnedArticles) || 0,
      totalClaps: Number(articleStats.totalClaps) || 0,
      totalSupporters: Number(supporterStats.totalSupporters) || 0
    },
    byNation: groupVisitsBy('nation'),
    byGender: groupVisitsBy('gender'),
    byProfession: groupVisitsBy('profession'),
    recentVisits,
    supporters,
    supporterTotals,
    moderationArticles
  });
});

// POST /api/medium-rss - Legally import public Medium RSS feed items
app.post('/api/medium-rss', async (req, res) => {
  const { feedInput } = req.body || {};
  const feedUrl = normalizeMediumFeedUrl(feedInput);
  if (!feedUrl || !isSafeExternalUrl(feedUrl)) {
    return res.status(400).json({
      error: 'Please enter a valid Medium @username, publication slug, or https://medium.com/feed/... URL.'
    });
  }

  try {
    const feed = await rssParser.parseURL(feedUrl);
    const existingRows = queryAll('SELECT canonicalUrl FROM articles WHERE canonicalUrl != ""');
    const existingUrls = new Set(existingRows.map((r) => r.canonicalUrl));
    const imported = [];

    for (const item of (feed.items || []).slice(0, 10)) {
      const link = (item.link || '').split('?')[0];
      if (!link || existingUrls.has(link)) continue;

      const rawBody = item.contentEncoded || item.content || item.summary || '';
      const cleanHtml = sanitizeHtml(rawBody, SANITIZE_OPTIONS);
      const plainText = cleanHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

      // Medium metered RSS feeds only include a short snippet + "Continue reading on Medium"
      const isPreview =
        !item.contentEncoded ||
        plainText.length < 350 ||
        /continue reading on/i.test(plainText.slice(-120));

      const categories = Array.isArray(item.categories)
        ? item.categories.map((c) => String(c).trim()).filter(Boolean).slice(0, 4)
        : ['Medium'];

      const entry = {
        id: slugify(item.title || 'medium-article'),
        title: (item.title || 'Untitled').trim(),
        subtitle: makeExcerpt(cleanHtml, 150),
        author: (item.creator || item.author || feed.title || 'Medium Author').trim(),
        authorHandle: '',
        publishedAt: item.isoDate || item.pubDate || new Date().toISOString(),
        tags: categories.length ? categories : ['Medium'],
        source: 'medium-rss',
        canonicalUrl: item.link || link,
        isMeteredPreview: isPreview,
        claps: 0,
        readingTime: estimateReadingTime(cleanHtml),
        contentHtml: cleanHtml || '<p>Preview not available in RSS feed.</p>'
      };

      insertArticle(entry);
      existingUrls.add(link);
      imported.push(entry);
    }

    res.json({
      feedTitle: feed.title || feedUrl,
      importedCount: imported.length,
      articles: imported
    });
  } catch (err) {
    res.status(502).json({
      error: 'Could not fetch or parse that RSS feed. Make sure the Medium username or feed URL is public and valid.',
      details: err.message
    });
  }
});

// POST /api/medium-link - Legally read a public Medium URL or author-shared Friend Link
app.post('/api/medium-link', async (req, res) => {
  const { url } = req.body || {};
  if (!url || !isSafeExternalUrl(url)) {
    return res.status(400).json({ error: 'Please provide a valid https:// URL.' });
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(url.trim());
  } catch {
    return res.status(400).json({ error: 'Invalid URL format.' });
  }

  if (
    parsedUrl.hostname !== 'medium.com' &&
    !parsedUrl.hostname.endsWith('.medium.com')
  ) {
    return res.status(400).json({
      error: 'Please enter a Medium article URL (medium.com or *.medium.com).'
    });
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const response = await fetch(parsedUrl.toString(), {
      signal: controller.signal,
      headers: {
        Accept: 'text/html,application/xhtml+xml'
      }
    });
    clearTimeout(timer);

    if (!response.ok) {
      return res.status(502).json({
        error: `Medium returned HTTP ${response.status}. You can open the article directly on Medium.`,
        canonicalUrl: parsedUrl.toString()
      });
    }

    const html = await response.text();
    const $ = cheerio.load(html);
    const title =
      $('meta[property="og:title"]').attr('content') ||
      $('h1').first().text().trim() ||
      'Medium Article';
    const description =
      $('meta[property="og:description"]').attr('content') || '';
    const author =
      $('meta[name="author"]').attr('content') || 'Medium Author';

    // Respect paywall: never attempt to bypass Member-only gates
    const pageText = $.text();
    const hasFriendToken = parsedUrl.searchParams.has('sk');
    const isMemberOnly =
      !hasFriendToken &&
      (/member-only story/i.test(pageText) ||
        /get unlimited access to the best of medium/i.test(pageText));

    if (isMemberOnly) {
      return res.status(200).json({
        isMetered: true,
        title,
        subtitle: description,
        author,
        canonicalUrl: parsedUrl.toString(),
        message:
          'This is a Medium Member-only story. OpenRead respects creator paywalls—read it on Medium with a membership or ask the author for an official Friend Link (?sk=...).'
      });
    }

    const articleEl = $('article').first();
    const rawArticleHtml = articleEl.length ? articleEl.html() : '';
    const cleanHtml = sanitizeHtml(rawArticleHtml || `<p>${description}</p>`, SANITIZE_OPTIONS);

    const newArticle = {
      id: slugify(title),
      title: title.trim(),
      subtitle: description.trim() || makeExcerpt(cleanHtml, 150),
      author: author.trim(),
      authorHandle: '',
      publishedAt: new Date().toISOString(),
      tags: ['Medium', hasFriendToken ? 'Friend Link' : 'Open Access'],
      source: 'medium-rss',
      canonicalUrl: parsedUrl.toString(),
      isMeteredPreview: false,
      claps: 0,
      readingTime: estimateReadingTime(cleanHtml),
      contentHtml: cleanHtml
    };

    insertArticle(newArticle);

    res.json({
      isMetered: false,
      article: newArticle
    });
  } catch (err) {
    res.status(502).json({
      error: 'Could not reach Medium to fetch that link.',
      details: err.message
    });
  }
});

// GET /api/support-qr - Generate UPI QR code and return Razorpay/UPI config
app.get('/api/support-qr', async (req, res) => {
  const rawAmount = Number(req.query.amount);
  const amount = Number.isFinite(rawAmount) && rawAmount >= 1 && rawAmount <= 100000
    ? Math.round(rawAmount)
    : 99;

  const params = new URLSearchParams({
    pa: SUPPORT_CONFIG.upiId,
    pn: SUPPORT_CONFIG.upiName,
    am: String(amount),
    cu: 'INR',
    tn: 'Buy Me a Coffee - Openedium'
  });
  const upiUri = `upi://pay?${params.toString()}`;

  try {
    const qrDataUrl = await QRCode.toDataURL(upiUri, {
      width: 220,
      margin: 1
    });
    res.json({
      upiId: SUPPORT_CONFIG.upiId,
      upiName: SUPPORT_CONFIG.upiName,
      amount,
      upiUri,
      qrDataUrl,
      razorpayKeyId: SUPPORT_CONFIG.razorpayKeyId,
      razorpayLink: SUPPORT_CONFIG.razorpayLink
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate UPI QR code.' });
  }
});

// GET /api/supporters & POST /api/supporters
app.get('/api/supporters', (req, res) => {
  const rows = queryAll('SELECT * FROM supporters ORDER BY createdAt DESC LIMIT 30');
  res.json(rows);
});

app.post('/api/supporters', (req, res) => {
  const { name, amount, currency, method, message } = req.body || {};
  const cleanAmount = Math.max(1, Math.min(100000, Number(amount) || 1));
  const rawCur = String(currency || '').trim().toUpperCase();
  const cleanCurrency = /^[A-Z]{3}$/.test(rawCur) ? rawCur : 'USD';

  const entry = {
    id: Date.now().toString(36),
    name: String(name || 'Anonymous Reader').trim().slice(0, 50) || 'Anonymous Reader',
    amount: cleanAmount,
    currency: cleanCurrency,
    method: method === 'razorpay' ? 'Internet Banking' : 'UPI QR',
    message: String(message || '').trim().slice(0, 160),
    createdAt: new Date().toISOString()
  };

  runSql(
    `INSERT INTO supporters (id, name, amount, currency, method, message, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [entry.id, entry.name, entry.amount, entry.currency, entry.method, entry.message, entry.createdAt]
  );
  res.status(201).json(entry);
});

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// SEO: robots.txt
app.get('/robots.txt', (req, res) => {
  const origin = `${req.protocol}://${req.get('host')}`;
  res.type('text/plain').send(
    `User-agent: *\nAllow: /\nDisallow: /api/admin/\nSitemap: ${origin}/sitemap.xml\n`
  );
});

// SEO: Dynamic XML Sitemap
app.get('/sitemap.xml', (req, res) => {
  const origin = `${req.protocol}://${req.get('host')}`;
  const rows = queryAll(
    'SELECT id, publishedAt FROM articles ORDER BY pinned DESC, publishedAt DESC LIMIT 5000'
  );
  const urls = rows
    .map(
      (r) => `  <url>
    <loc>${escapeXml(`${origin}/article/${encodeURIComponent(r.id)}`)}</loc>
    <lastmod>${escapeXml((r.publishedAt || new Date().toISOString()).split('T')[0])}</lastmod>
    <changefreq>weekly</changefreq>
  </url>`
    )
    .join('\n');

  res.type('application/xml').send(
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${escapeXml(`${origin}/`)}</loc>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
${urls}
</urlset>`
  );
});

// SEO: Server-Side Rendered (SSR) semantic HTML article page with OpenGraph + JSON-LD Schema
app.get('/article/:id', (req, res) => {
  const row = queryOne('SELECT * FROM articles WHERE id = ?', [req.params.id]);
  if (!row) {
    return res.status(404).send('<h1>Article not found</h1><p><a href="/">Back to Openedium</a></p>');
  }
  const a = mapArticleRow(row);
  const origin = `${req.protocol}://${req.get('host')}`;
  const pageUrl = `${origin}/article/${encodeURIComponent(a.id)}`;
  const canonical = a.canonicalUrl || pageUrl;
  const desc = a.subtitle || makeExcerpt(a.contentHtml, 160);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: a.title,
    description: desc,
    articleSection: a.postType || 'Technology',
    keywords: (a.tags || []).join(', '),
    datePublished: a.publishedAt,
    author: {
      '@type': 'Person',
      name: a.author || 'Anonymous'
    },
    publisher: {
      '@type': 'Organization',
      name: 'Openedium'
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': pageUrl
    }
  };

  res.type('text/html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeXml(a.title)} | Openedium</title>
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <meta name="description" content="${escapeXml(desc)}" />
  <meta name="author" content="${escapeXml(a.author)}" />
  <meta name="robots" content="index, follow" />
  <link rel="canonical" href="${escapeXml(canonical)}" />
  <meta property="og:site_name" content="Openedium" />
  <meta property="og:type" content="article" />
  <meta property="og:title" content="${escapeXml(a.title)}" />
  <meta property="og:description" content="${escapeXml(desc)}" />
  <meta property="og:url" content="${escapeXml(pageUrl)}" />
  <meta property="article:published_time" content="${escapeXml(a.publishedAt)}" />
  <meta property="article:section" content="${escapeXml(a.postType || 'Technology')}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeXml(a.title)}" />
  <meta name="twitter:description" content="${escapeXml(desc)}" />
  <link rel="stylesheet" href="/styles.css" />
  <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <a href="/" class="brand" style="text-decoration:none;color:inherit;">
        <span class="brand-mark">O</span>
        <span class="brand-name">Openedium</span>
      </a>
      <nav class="nav-actions">
        <a href="/" class="btn btn-ghost">← All Articles</a>
      </nav>
    </div>
  </header>
  <main class="reader-article">
    <article>
      <header class="reader-header">
        <h1>${escapeXml(a.title)}</h1>
        ${a.subtitle ? `<p class="reader-subtitle">${escapeXml(a.subtitle)}</p>` : ''}
        <div class="card-meta">
          <strong>${escapeXml(a.author)}</strong>
          <span>·</span>
          <span>${escapeXml(a.postType || 'Technology')}</span>
          <span>·</span>
          <span>${a.readingTime || 1} min read</span>
        </div>
      </header>
      <div class="reader-body">${a.contentHtml}</div>
    </article>
  </main>
</body>
</html>`);
});

initDatabase()
  .then(() => {
    const server = app.listen(PORT, () => {
      console.log(`Openedium server running with SQLite at http://localhost:${PORT}`);
    });
    const shutdown = () => {
      saveDbSync();
      server.close(() => process.exit(0));
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  })
  .catch((err) => {
    console.error('Failed to initialize SQLite database:', err);
    process.exit(1);
  });
