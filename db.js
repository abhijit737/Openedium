const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'openread.db');
const LEGACY_ARTICLES = path.join(DATA_DIR, 'articles.json');
const LEGACY_VISITS = path.join(DATA_DIR, 'visits.json');
const LEGACY_SUPPORTERS = path.join(DATA_DIR, 'supporters.json');

let db = null;
let flushTimer = null;
let isFlushing = false;
let pendingFlush = false;

async function flushDbAsync() {
  if (!db) return;
  if (isFlushing) {
    pendingFlush = true;
    return;
  }
  isFlushing = true;
  try {
    const data = db.export();
    await fs.promises.writeFile(DB_FILE, Buffer.from(data));
  } catch (err) {
    console.error('Async DB flush error:', err);
  } finally {
    isFlushing = false;
    if (pendingFlush) {
      pendingFlush = false;
      flushDbAsync();
    }
  }
}

function saveDb() {
  if (!db) return;
  if (flushTimer) return;
  // Debounce async disk writes so high-throughput requests never block the event loop
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushDbAsync();
  }, 500);
}

function saveDbSync() {
  if (!db) return;
  const data = db.export();
  fs.writeFileSync(DB_FILE, Buffer.from(data));
}

function queryAll(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

function queryOne(sql, params = []) {
  const rows = queryAll(sql, params);
  return rows.length ? rows[0] : null;
}

function runSql(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.run(params);
  stmt.free();
  saveDbSync();
}

function mapArticleRow(row) {
  if (!row) return null;
  let tags = [];
  try {
    tags = JSON.parse(row.tags || '[]');
  } catch {
    tags = [];
  }
  return {
    id: row.id,
    title: row.title,
    subtitle: row.subtitle || '',
    author: row.author || 'Anonymous',
    authorHandle: row.authorHandle || '',
    publishedAt: row.publishedAt,
    tags,
    source: row.source || 'community',
    postType: row.postType || 'Technology',
    canonicalUrl: row.canonicalUrl || '',
    isMeteredPreview: Boolean(row.isMeteredPreview),
    pinned: Boolean(row.pinned),
    claps: Number(row.claps) || 0,
    readingTime: Number(row.readingTime) || 1,
    contentHtml: row.contentHtml || ''
  };
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return [];
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return [];
  }
}

function migrateLegacyJson() {
  const articleCount = queryOne('SELECT COUNT(*) AS cnt FROM articles')?.cnt || 0;
  if (articleCount === 0) {
    const legacy = readJsonSafe(LEGACY_ARTICLES);
    for (const a of legacy) {
      db.run(
        `INSERT OR IGNORE INTO articles
          (id, title, subtitle, author, authorHandle, publishedAt, tags, source, canonicalUrl, isMeteredPreview, pinned, claps, readingTime, contentHtml)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          a.id,
          a.title,
          a.subtitle || '',
          a.author || 'Anonymous',
          a.authorHandle || '',
          a.publishedAt || new Date().toISOString(),
          JSON.stringify(Array.isArray(a.tags) ? a.tags : []),
          a.source || 'community',
          a.canonicalUrl || '',
          a.isMeteredPreview ? 1 : 0,
          a.pinned ? 1 : 0,
          Number(a.claps) || 0,
          Number(a.readingTime) || 1,
          a.contentHtml || ''
        ]
      );
    }
  }

  const visitCount = queryOne('SELECT COUNT(*) AS cnt FROM visits')?.cnt || 0;
  if (visitCount === 0) {
    const legacy = readJsonSafe(LEGACY_VISITS);
    for (const v of legacy) {
      db.run(
        `INSERT OR IGNORE INTO visits
          (sessionId, nation, gender, profession, skipped, answered, userAgent, visitedAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          v.sessionId,
          v.nation || '',
          v.gender || '',
          v.profession || '',
          v.skipped ? 1 : 0,
          v.answered ? 1 : 0,
          v.userAgent || '',
          v.visitedAt || new Date().toISOString(),
          v.updatedAt || new Date().toISOString()
        ]
      );
    }
  }

  const supporterCount = queryOne('SELECT COUNT(*) AS cnt FROM supporters')?.cnt || 0;
  if (supporterCount === 0) {
    const legacy = readJsonSafe(LEGACY_SUPPORTERS);
    for (const s of legacy) {
      db.run(
        `INSERT OR IGNORE INTO supporters
          (id, name, amount, currency, method, message, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          s.id,
          s.name || 'Anonymous Reader',
          Number(s.amount) || 1,
          s.currency || 'USD',
          s.method || 'UPI QR',
          s.message || '',
          s.createdAt || new Date().toISOString()
        ]
      );
    }
  }

  saveDbSync();
}

async function initDatabase() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const SQL = await initSqlJs();
  if (fs.existsSync(DB_FILE)) {
    const buffer = fs.readFileSync(DB_FILE);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS articles (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT,
      author TEXT,
      authorEmail TEXT DEFAULT '',
      authorHandle TEXT,
      publishedAt TEXT,
      tags TEXT,
      source TEXT,
      postType TEXT DEFAULT 'Technology',
      canonicalUrl TEXT,
      isMeteredPreview INTEGER DEFAULT 0,
      pinned INTEGER DEFAULT 0,
      claps INTEGER DEFAULT 0,
      readingTime INTEGER DEFAULT 1,
      contentHtml TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_articles_published ON articles(pinned DESC, publishedAt DESC);

    CREATE TABLE IF NOT EXISTS visits (
      sessionId TEXT PRIMARY KEY,
      nation TEXT,
      gender TEXT,
      profession TEXT,
      skipped INTEGER DEFAULT 0,
      answered INTEGER DEFAULT 0,
      userAgent TEXT,
      visitedAt TEXT,
      updatedAt TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_visits_time ON visits(visitedAt DESC);

    CREATE TABLE IF NOT EXISTS supporters (
      id TEXT PRIMARY KEY,
      name TEXT,
      amount INTEGER,
      currency TEXT,
      method TEXT,
      message TEXT,
      createdAt TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_supporters_time ON supporters(createdAt DESC);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  try {
    db.run("ALTER TABLE articles ADD COLUMN postType TEXT DEFAULT 'Technology'");
  } catch {
    // Column already exists
  }
  try {
    db.run("ALTER TABLE articles ADD COLUMN authorEmail TEXT DEFAULT ''");
  } catch {
    // Column already exists
  }

  migrateLegacyJson();
}

module.exports = {
  initDatabase,
  queryAll,
  queryOne,
  runSql,
  mapArticleRow,
  saveDbSync
};
