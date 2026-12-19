const TOPIC_CATALOG = {
  Technology: [
    'Technology', 'AI', 'Artificial Intelligence', 'Cybersecurity', 'AWS', 'LLM',
    'ChatGPT', 'UX', 'UX Design', 'Android', 'iOS', 'Apple', 'AI Agent', 'Future',
    'Tech', 'Kubernetes'
  ],
  Programming: [
    'Programming', 'Data Science', 'Software Development', 'Python',
    'Software Engineering', 'Machine Learning', 'DevOps', 'Web Development'
  ],
  Life: [
    'Life', 'Relationships', 'Love', 'Life Lessons', 'Health',
    'This Happened To Me', 'Travel', 'Lifestyle', 'Family', 'Parenting',
    'Faith', 'Healing', 'Sexuality'
  ],
  Society: [
    'Politics', 'Women', 'History', 'Society', 'News', 'War', 'Economics',
    'Religion', 'Christianity', 'Feminism', 'Geopolitics', 'World', 'Justice',
    'Equality', 'Ukraine War'
  ],
  Culture: [
    'Science', 'Writing', 'Culture', 'Philosophy', 'Education', 'Books',
    'Humor', 'Space', 'Inspiration', 'Creativity', 'Art', 'Music', 'Gaming', 'Math'
  ],
  Business: [
    'Business', 'Money', 'Entrepreneurship', 'Leadership', 'Startup', 'Careers',
    'Finance', 'Investing', 'Work', 'Marketing', 'Cryptocurrency'
  ]
};

const state = {
  articles: [],
  source: 'all',
  postType: 'All',
  tag: 'All',
  query: '',
  currentArticle: null,
  fontSize: 20,
  bookmarks: new Set(JSON.parse(localStorage.getItem('openread_bookmarks') || '[]')),
  adminToken: sessionStorage.getItem('openread_admin_token') || '',
  sessionId: sessionStorage.getItem('openread_session_id') || ''
};

if (!state.sessionId) {
  state.sessionId = 'sess_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  sessionStorage.setItem('openread_session_id', state.sessionId);
}

const els = {
  articlesList: document.getElementById('articlesList'),
  tagStrip: document.getElementById('tagStrip'),
  searchInput: document.getElementById('searchInput'),
  readerView: document.getElementById('readerView'),
  readerContent: document.getElementById('readerContent'),
  readerClapCount: document.getElementById('readerClapCount'),
  readerClapBtn: document.getElementById('readerClapBtn'),
  readerBookmarkBtn: document.getElementById('readerBookmarkBtn'),
  readingProgress: document.getElementById('readingProgress'),
  writeModal: document.getElementById('writeModal'),
  mediumModal: document.getElementById('mediumModal'),
  mediumStatus: document.getElementById('mediumStatus')
};

function saveBookmarks() {
  localStorage.setItem('openread_bookmarks', JSON.stringify([...state.bookmarks]));
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(iso) {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  } catch {
    return '';
  }
}

async function fetchArticles() {
  const params = new URLSearchParams();
  if (state.source !== 'all' && state.source !== 'bookmarked') {
    params.set('source', state.source);
  }
  if (state.postType && state.postType !== 'All') {
    params.set('postType', state.postType);
  }
  if (state.tag && state.tag !== 'All') {
    params.set('tag', state.tag);
  }
  if (state.query.trim()) {
    params.set('q', state.query.trim());
  }

  const fetchOpts = state.adminToken
    ? { headers: { 'x-admin-token': state.adminToken } }
    : {};
  const res = await fetch(`/api/articles?${params.toString()}`, fetchOpts);
  let data = await res.json();
  if (state.source === 'bookmarked') {
    data = data.filter((a) => state.bookmarks.has(a.id));
  }
  state.articles = data;
  renderPostTypes();
  renderTopicsCatalog();
  renderTags();
  renderFeed();
}

const postTypeStrip = document.getElementById('postTypeStrip');
const topicsCatalogPanel = document.getElementById('topicsCatalogPanel');

document.getElementById('toggleTopicsBtn').addEventListener('click', () => {
  topicsCatalogPanel.classList.toggle('hidden');
});

function renderPostTypes() {
  const types = ['All', ...Object.keys(TOPIC_CATALOG)];
  postTypeStrip.innerHTML = types
    .map(
      (pt) =>
        `<button type="button" class="tag-pill ${state.postType === pt ? 'active' : ''}" data-pt="${escapeHtml(pt)}">${escapeHtml(pt)}</button>`
    )
    .join('');

  postTypeStrip.querySelectorAll('.tag-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.postType = btn.dataset.pt;
      state.tag = 'All';
      fetchArticles();
    });
  });
}

function renderTopicsCatalog() {
  topicsCatalogPanel.innerHTML = Object.entries(TOPIC_CATALOG)
    .map(
      ([category, topics]) => `
        <div>
          <div class="topic-group-title">${escapeHtml(category)}</div>
          <div class="topic-group-pills">
            ${topics
              .map(
                (t) =>
                  `<button type="button" class="tag-pill ${state.tag === t ? 'active' : ''}" data-cat="${escapeHtml(category)}" data-topic="${escapeHtml(t)}">${escapeHtml(t)}</button>`
              )
              .join('')}
          </div>
        </div>
      `
    )
    .join('');

  topicsCatalogPanel.querySelectorAll('.tag-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.postType = btn.dataset.cat;
      state.tag = btn.dataset.topic;
      topicsCatalogPanel.classList.add('hidden');
      fetchArticles();
    });
  });
}

function renderTags() {
  const tagCounts = new Map();
  state.articles.forEach((a) => {
    (a.tags || []).forEach((t) => {
      tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    });
  });

  const tags = ['All', ...[...tagCounts.keys()].slice(0, 10)];
  els.tagStrip.innerHTML = tags
    .map(
      (t) =>
        `<button class="tag-pill ${state.tag === t ? 'active' : ''}" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`
    )
    .join('');

  els.tagStrip.querySelectorAll('.tag-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tag = btn.dataset.tag;
      fetchArticles();
    });
  });
}

function buildAlertMailto(article) {
  const email = article.authorEmail || '';
  if (!email) return '';
  const subject = encodeURIComponent(`[Openedium Alert] Review needed for "${article.title}"`);
  const body = encodeURIComponent(
    `Hi ${article.author || 'Author'},\n\nYour article "${article.title}" on Openedium has been flagged for review. Please update or address any policy concerns; otherwise it may be removed by the Superadmin.\n\nThank you,\nOpenedium Admin`
  );
  return `mailto:${encodeURIComponent(email)}?subject=${subject}&body=${body}`;
}

function renderFeed() {
  if (!state.articles.length) {
    els.articlesList.innerHTML =
      '<div class="empty-state">No articles match your filter. Try writing one or importing a public Medium RSS feed.</div>';
    return;
  }

  els.articlesList.innerHTML = state.articles
    .map((a) => {
      const isSaved = state.bookmarks.has(a.id);
      let badge = '<span class="badge badge-free">Open Access</span>';
      if (a.source === 'medium-rss') {
        badge = a.isMeteredPreview
          ? '<span class="badge badge-preview">Medium · Member Preview</span>'
          : '<span class="badge badge-free">Medium · Free</span>';
      }

      const alertLink = state.adminToken && a.authorEmail
        ? `<a class="mini-btn" href="${buildAlertMailto(a)}" title="Email ${escapeHtml(a.authorEmail)}">✉️ Alert</a>`
        : '';
      const adminControls = state.adminToken
        ? `${alertLink}
           <button class="mini-btn pin-btn ${a.pinned ? 'pinned' : ''}" data-id="${escapeHtml(a.id)}">${a.pinned ? '★ Kept' : '☆ Keep'}</button>
           <button class="mini-btn danger delete-btn" data-id="${escapeHtml(a.id)}">Remove</button>`
        : '';

      return `
        <article class="article-card" data-id="${escapeHtml(a.id)}">
          <div class="card-meta">
            <strong>${escapeHtml(a.author)}</strong>
            <span>·</span>
            <span>${formatDate(a.publishedAt)}</span>
            <span>·</span>
            <span>${a.readingTime || 1} min read</span>
            <span class="badge">${escapeHtml(a.postType || 'Technology')}</span>
            ${badge}
            ${a.pinned ? '<span class="badge badge-free">★ Featured</span>' : ''}
          </div>
          <h2 class="card-title">${escapeHtml(a.title)}</h2>
          <p class="card-excerpt">${escapeHtml(a.excerpt || a.subtitle || '')}</p>
          <div class="card-footer">
            <div class="card-tags">
              ${(a.tags || []).map((t) => `<span class="badge">${escapeHtml(t)}</span>`).join('')}
            </div>
            <div class="card-actions">
              <button class="mini-btn clap-btn" data-id="${escapeHtml(a.id)}">👏 ${a.claps || 0}</button>
              <button class="mini-btn save-btn ${isSaved ? 'saved' : ''}" data-id="${escapeHtml(a.id)}">
                ${isSaved ? 'Saved' : 'Save'}
              </button>
              ${adminControls}
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  els.articlesList.querySelectorAll('.article-card').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      openReader(card.dataset.id);
    });
  });

  els.articlesList.querySelectorAll('.clap-btn').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      await clapArticle(btn.dataset.id);
    });
  });

  els.articlesList.querySelectorAll('.save-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleBookmark(btn.dataset.id);
    });
  });

  els.articlesList.querySelectorAll('.pin-btn').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const res = await fetch(`/api/articles/${encodeURIComponent(btn.dataset.id)}/pin`, {
        method: 'POST',
        headers: { 'x-admin-token': state.adminToken }
      });
      if (res.ok) fetchArticles();
    });
  });

  els.articlesList.querySelectorAll('.delete-btn').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const res = await fetch(`/api/articles/${encodeURIComponent(btn.dataset.id)}`, {
        method: 'DELETE',
        headers: { 'x-admin-token': state.adminToken }
      });
      if (res.ok) fetchArticles();
    });
  });
}

async function openReader(id) {
  const res = await fetch(`/api/articles/${encodeURIComponent(id)}`);
  if (!res.ok) return;
  const a = await res.json();
  state.currentArticle = a;

  const isSaved = state.bookmarks.has(a.id);
  els.readerBookmarkBtn.textContent = isSaved ? 'Saved ✓' : 'Save';
  els.readerClapCount.textContent = a.claps || 0;

  let callout = '';
  if (a.canonicalUrl) {
    callout = `
      <div class="canonical-callout">
        ${
          a.isMeteredPreview
            ? '<strong>Medium Member Preview:</strong> This story is behind Medium’s partner paywall, so OpenRead shows only the official RSS excerpt. '
            : '<strong>Original Source:</strong> Legally aggregated from Medium’s public feed / Friend Link. '
        }
        <a href="${escapeHtml(a.canonicalUrl)}" target="_blank" rel="noopener noreferrer">Read on Medium →</a>
      </div>
    `;
  }

  els.readerContent.innerHTML = `
    <div class="reader-header">
      <h1>${escapeHtml(a.title)}</h1>
      ${a.subtitle ? `<p class="reader-subtitle">${escapeHtml(a.subtitle)}</p>` : ''}
      <div class="card-meta">
        <strong>${escapeHtml(a.author)}</strong>
        <span>·</span>
        <span>${formatDate(a.publishedAt)}</span>
        <span>·</span>
        <span>${a.readingTime || 1} min read</span>
      </div>
    </div>
    <div class="reader-body">${a.contentHtml}</div>
    ${callout}
    <div class="reader-coffee-callout">
      <span><strong>Openedium</strong> is 100% free and ad-free. To support this service, please donate via Buy Me a Coffee.</span>
      <button type="button" class="btn btn-coffee reader-coffee-trigger">☕ Buy Me a Coffee</button>
    </div>
  `;

  const readerCoffeeBtn = els.readerContent.querySelector('.reader-coffee-trigger');
  if (readerCoffeeBtn) {
    readerCoffeeBtn.addEventListener('click', openCoffeeModal);
  }

  els.readerView.classList.remove('hidden');
  els.readerView.scrollTop = 0;
  els.readingProgress.style.width = '0%';
  document.title = `${a.title} | Openedium`;
}

async function clapArticle(id) {
  const res = await fetch(`/api/articles/${encodeURIComponent(id)}/clap`, { method: 'POST' });
  if (!res.ok) return;
  const data = await res.json();
  if (state.currentArticle && state.currentArticle.id === id) {
    state.currentArticle.claps = data.claps;
    els.readerClapCount.textContent = data.claps;
  }
  fetchArticles();
}

function toggleBookmark(id) {
  if (state.bookmarks.has(id)) {
    state.bookmarks.delete(id);
  } else {
    state.bookmarks.add(id);
  }
  saveBookmarks();
  if (state.currentArticle && state.currentArticle.id === id) {
    els.readerBookmarkBtn.textContent = state.bookmarks.has(id) ? 'Saved ✓' : 'Save';
  }
  fetchArticles();
}

// Event Listeners
document.querySelectorAll('.source-tabs .tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.source-tabs .tab-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.source = btn.dataset.source;
    fetchArticles();
  });
});

let searchTimer;
els.searchInput.addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.query = e.target.value;
    fetchArticles();
  }, 200);
});

document.getElementById('homeBtn').addEventListener('click', () => {
  els.readerView.classList.add('hidden');
  state.source = 'all';
  state.tag = 'All';
  state.query = '';
  els.searchInput.value = '';
  fetchArticles();
});

document.getElementById('backToFeedBtn').addEventListener('click', () => {
  els.readerView.classList.add('hidden');
});

els.readerClapBtn.addEventListener('click', () => {
  if (state.currentArticle) clapArticle(state.currentArticle.id);
});

els.readerBookmarkBtn.addEventListener('click', () => {
  if (state.currentArticle) toggleBookmark(state.currentArticle.id);
});

document.getElementById('fontIncBtn').addEventListener('click', () => {
  state.fontSize = Math.min(28, state.fontSize + 2);
  document.documentElement.style.setProperty('--reader-font-size', `${state.fontSize}px`);
});

document.getElementById('fontDecBtn').addEventListener('click', () => {
  state.fontSize = Math.max(15, state.fontSize - 2);
  document.documentElement.style.setProperty('--reader-font-size', `${state.fontSize}px`);
});

els.readerView.addEventListener('scroll', () => {
  const el = els.readerView;
  const max = el.scrollHeight - el.clientHeight;
  const pct = max > 0 ? (el.scrollTop / max) * 100 : 0;
  els.readingProgress.style.width = `${Math.min(100, pct)}%`;
});

// Theme toggle
const savedTheme = localStorage.getItem('openread_theme') || 'light';
if (savedTheme === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
document.getElementById('themeToggle').addEventListener('click', () => {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const next = isDark ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('openread_theme', next);
});

// Modals
document.getElementById('writeBtn').addEventListener('click', () => {
  document.getElementById('publishEditStep').classList.remove('hidden');
  document.getElementById('publishPreviewStep').classList.add('hidden');
  els.writeModal.classList.remove('hidden');
});

document.getElementById('importMediumBtn').addEventListener('click', () => {
  els.mediumStatus.classList.add('hidden');
  els.mediumModal.classList.remove('hidden');
});

document.querySelectorAll('.close-modal').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.getElementById(btn.dataset.close).classList.add('hidden');
  });
});

document.querySelectorAll('.modal-tabs .tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.modal-tabs .tab-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.mtab-panel').forEach((p) => p.classList.add('hidden'));
    document.getElementById(`mtab-${btn.dataset.mtab}`).classList.remove('hidden');
  });
});

// Publish Form + Free Voice-to-Text (Web Speech API)
const pubMarkdownEl = document.getElementById('pubMarkdown');
const voiceToggleBtn = document.getElementById('voiceToggleBtn');
const voiceLangEl = document.getElementById('voiceLang');
const voiceStatusEl = document.getElementById('voiceStatus');
const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
let isRecording = false;

function stopVoiceTyping() {
  if (recognition && isRecording) {
    isRecording = false;
    recognition.stop();
  }
  voiceToggleBtn.classList.remove('btn-recording');
  voiceToggleBtn.textContent = '🎙️ Voice to Text';
}

function appendSpeechWithParagraphs(existingText, newChunk) {
  let clean = newChunk.trim();
  if (!clean) return existingText;

  // Capitalize first letter of a new paragraph or sentence
  const capitalizeFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  if (!existingText.trim()) {
    return capitalizeFirst(clean);
  }

  const lastPara = existingText.split(/\n\s*\n/).pop() || '';
  const wordCount = lastPara.trim().split(/\s+/).filter(Boolean).length;
  const sentenceCount = (lastPara.match(/[.!?।]+/g) || []).length;

  // Start a new paragraph automatically if current paragraph is >= 45 words or >= 3 sentences
  if (wordCount >= 45 || sentenceCount >= 3) {
    let base = existingText.trimEnd();
    if (!/[.!?।]$/.test(base)) {
      base += '.';
    }
    return `${base}\n\n${capitalizeFirst(clean)}`;
  }

  const sep = existingText.endsWith(' ') || existingText.endsWith('\n') ? '' : ' ';
  return existingText + sep + clean;
}

voiceToggleBtn.addEventListener('click', () => {
  if (!SpeechRec) {
    voiceStatusEl.textContent = 'Voice typing requires Chrome, Edge, or Safari.';
    return;
  }

  if (isRecording) {
    stopVoiceTyping();
    voiceStatusEl.textContent = 'Voice typing stopped.';
    return;
  }

  recognition = new SpeechRec();
  recognition.lang = voiceLangEl.value || 'en-IN';
  recognition.continuous = true;
  recognition.interimResults = true;

  recognition.onstart = () => {
    isRecording = true;
    voiceToggleBtn.classList.add('btn-recording');
    voiceToggleBtn.textContent = '⏹ Stop Voice';
    voiceStatusEl.textContent = 'Listening... speak now.';
  };

  recognition.onresult = (event) => {
    let finalChunk = '';
    let interimChunk = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const transcript = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        finalChunk += transcript;
      } else {
        interimChunk += transcript;
      }
    }
    if (finalChunk.trim()) {
      pubMarkdownEl.value = appendSpeechWithParagraphs(pubMarkdownEl.value, finalChunk);
    }
    voiceStatusEl.textContent = interimChunk
      ? `Hearing: "${interimChunk.trim()}"`
      : 'Listening... speak now.';
  };

  recognition.onerror = (err) => {
    voiceStatusEl.textContent = `Voice error: ${err.error}. Check microphone permission.`;
    stopVoiceTyping();
  };

  recognition.onend = () => {
    if (isRecording) {
      stopVoiceTyping();
    }
  };

  recognition.start();
});

const publishEditStep = document.getElementById('publishEditStep');
const publishPreviewStep = document.getElementById('publishPreviewStep');
const publishPreviewContent = document.getElementById('publishPreviewContent');
const publishErrorBox = document.getElementById('publishErrorBox');
const mediaCounterEl = document.getElementById('mediaCounter');
const insertMediaBar = document.getElementById('insertMediaBar');
const mediaLabelInput = document.getElementById('mediaLabelInput');
const mediaUrlInput = document.getElementById('mediaUrlInput');
let pendingMediaType = 'link';

function countMarkdownMedia(md) {
  const text = String(md || '');
  const images = (text.match(/!\[[^\]]*\]\([^)]+\)/g) || []).length;
  // Count [text](url) that are NOT preceded by !
  const allLinks = (text.match(/(^|[^!])\[[^\]]+\]\([^)]+\)/g) || []).length;
  return { images, links: allLinks };
}

function updateMediaCounter() {
  const { images, links } = countMarkdownMedia(pubMarkdownEl.value);
  mediaCounterEl.textContent = `Images: ${images}/10 · Links: ${links}/20`;
}

pubMarkdownEl.addEventListener('input', updateMediaCounter);

function openMediaInsert(type) {
  const { images, links } = countMarkdownMedia(pubMarkdownEl.value);
  publishErrorBox.classList.add('hidden');
  if (type === 'image' && images >= 10) {
    publishErrorBox.classList.remove('hidden');
    publishErrorBox.textContent = 'Limit reached: Maximum 10 images allowed per article.';
    return;
  }
  if (type === 'link' && links >= 20) {
    publishErrorBox.classList.remove('hidden');
    publishErrorBox.textContent = 'Limit reached: Maximum 20 links allowed per article.';
    return;
  }
  pendingMediaType = type;
  mediaLabelInput.placeholder = type === 'image' ? 'Image description (alt text)' : 'Link text (e.g. Read docs)';
  mediaLabelInput.value = '';
  mediaUrlInput.value = '';
  insertMediaBar.classList.remove('hidden');
  mediaLabelInput.focus();
}

document.getElementById('insertLinkBtn').addEventListener('click', () => openMediaInsert('link'));
document.getElementById('insertImageBtn').addEventListener('click', () => openMediaInsert('image'));
document.getElementById('cancelMediaInsertBtn').addEventListener('click', () => {
  insertMediaBar.classList.add('hidden');
});

document.getElementById('confirmMediaInsertBtn').addEventListener('click', () => {
  const label = mediaLabelInput.value.trim() || (pendingMediaType === 'image' ? 'Image' : 'Link');
  const url = mediaUrlInput.value.trim();
  if (!url) return;

  const snippet = pendingMediaType === 'image' ? `\n![${label}](${url})\n` : `[${label}](${url})`;
  const start = pubMarkdownEl.selectionStart ?? pubMarkdownEl.value.length;
  const end = pubMarkdownEl.selectionEnd ?? pubMarkdownEl.value.length;
  pubMarkdownEl.value =
    pubMarkdownEl.value.slice(0, start) + snippet + pubMarkdownEl.value.slice(end);
  pubMarkdownEl.focus();
  pubMarkdownEl.selectionStart = pubMarkdownEl.selectionEnd = start + snippet.length;

  insertMediaBar.classList.add('hidden');
  updateMediaCounter();
});

const pubPostTypeEl = document.getElementById('pubPostType');
const pubTagsEl = document.getElementById('pubTags');
const pubSuggestedTags = document.getElementById('pubSuggestedTags');

pubPostTypeEl.addEventListener('change', () => {
  const pt = pubPostTypeEl.value;
  const topics = TOPIC_CATALOG[pt] || [];
  if (!topics.length) {
    pubSuggestedTags.classList.add('hidden');
    pubSuggestedTags.innerHTML = '';
    return;
  }
  pubSuggestedTags.classList.remove('hidden');
  pubSuggestedTags.innerHTML = topics
    .map((t) => `<button type="button" class="mini-btn add-topic-chip" data-topic="${escapeHtml(t)}">+ ${escapeHtml(t)}</button>`)
    .join('');
  pubSuggestedTags.querySelectorAll('.add-topic-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const existing = pubTagsEl.value
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
      if (!existing.includes(btn.dataset.topic) && existing.length < 5) {
        existing.push(btn.dataset.topic);
        pubTagsEl.value = existing.join(', ');
      }
    });
  });
});

document.getElementById('previewArticleBtn').addEventListener('click', async () => {
  const title = document.getElementById('pubTitle').value.trim();
  const subtitle = document.getElementById('pubSubtitle').value.trim();
  const author = document.getElementById('pubAuthor').value.trim();
  const authorEmail = document.getElementById('pubEmail').value.trim();
  const postType = pubPostTypeEl.value;
  const tagsRaw = pubTagsEl.value.trim();
  const markdown = pubMarkdownEl.value.trim();
  publishErrorBox.classList.add('hidden');

  if (!title || !author || !authorEmail || !postType || !markdown) {
    document.getElementById('publishForm').reportValidity();
    return;
  }

  stopVoiceTyping();
  const res = await fetch('/api/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ markdown })
  });
  const data = await res.json();
  if (!data.ok) {
    publishErrorBox.classList.remove('hidden');
    publishErrorBox.textContent = data.error;
    return;
  }
  const tags = tagsRaw
    ? tagsRaw.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 5)
    : ['General'];

  publishPreviewContent.innerHTML = `
    <div class="reader-header">
      <h1>${escapeHtml(title)}</h1>
      ${subtitle ? `<p class="reader-subtitle">${escapeHtml(subtitle)}</p>` : ''}
      <div class="card-meta">
        <strong>${escapeHtml(author)}</strong>
        <span>·</span>
        <span>${data.readingTime || 1} min read</span>
        ${tags.map((t) => `<span class="badge">${escapeHtml(t)}</span>`).join('')}
      </div>
    </div>
    <div class="reader-body">${data.contentHtml}</div>
  `;

  publishEditStep.classList.add('hidden');
  publishPreviewStep.classList.remove('hidden');
});

document.getElementById('backToEditBtn').addEventListener('click', () => {
  publishPreviewStep.classList.add('hidden');
  publishEditStep.classList.remove('hidden');
});

document.getElementById('publishForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  stopVoiceTyping();
  const payload = {
    title: document.getElementById('pubTitle').value,
    subtitle: document.getElementById('pubSubtitle').value,
    author: document.getElementById('pubAuthor').value,
    authorEmail: document.getElementById('pubEmail').value,
    postType: pubPostTypeEl.value,
    tags: pubTagsEl.value,
    markdown: pubMarkdownEl.value
  };

  const res = await fetch('/api/articles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (res.ok) {
    const created = await res.json();
    e.target.reset();
    updateMediaCounter();
    publishPreviewStep.classList.add('hidden');
    publishEditStep.classList.remove('hidden');
    els.writeModal.classList.add('hidden');
    await fetchArticles();
    openReader(created.id);
  } else {
    const err = await res.json().catch(() => ({}));
    publishPreviewStep.classList.add('hidden');
    publishEditStep.classList.remove('hidden');
    publishErrorBox.classList.remove('hidden');
    publishErrorBox.textContent = err.error || 'Could not publish article.';
  }
});

// Medium RSS Form
document.getElementById('rssForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const feedInput = document.getElementById('rssInput').value;
  els.mediumStatus.classList.remove('hidden');
  els.mediumStatus.textContent = 'Fetching public Medium RSS feed...';

  const res = await fetch('/api/medium-rss', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ feedInput })
  });
  const data = await res.json();

  if (!res.ok) {
    els.mediumStatus.textContent = data.error || 'Failed to import RSS feed.';
    return;
  }

  els.mediumStatus.textContent = `Imported ${data.importedCount} new article(s) from "${data.feedTitle}".`;
  await fetchArticles();
});

// Medium Friend Link / Public URL Form
document.getElementById('linkForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const url = document.getElementById('linkInput').value;
  els.mediumStatus.classList.remove('hidden');
  els.mediumStatus.textContent = 'Checking Medium article availability...';

  const res = await fetch('/api/medium-link', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url })
  });
  const data = await res.json();

  if (!res.ok) {
    els.mediumStatus.textContent = data.error || 'Could not load that URL.';
    return;
  }

  if (data.isMetered) {
    els.mediumStatus.innerHTML = `${escapeHtml(data.message)} <a href="${escapeHtml(data.canonicalUrl)}" target="_blank" rel="noopener noreferrer">Open on Medium →</a>`;
    return;
  }

  els.mediumModal.classList.add('hidden');
  await fetchArticles();
  openReader(data.article.id);
});

// Buy Me a Coffee (Internet Banking / Razorpay + UPI QR) — Global Countries & Currencies
const CURRENCIES = {
  USD: { symbol: '$', presets: [1, 5, 10, 25] },
  INR: { symbol: '₹', presets: [1, 49, 99, 199] },
  GBP: { symbol: '£', presets: [1, 5, 10, 25] },
  EUR: { symbol: '€', presets: [1, 5, 10, 25] },
  CAD: { symbol: 'C$', presets: [1, 5, 10, 25] },
  AUD: { symbol: 'A$', presets: [1, 5, 10, 25] },
  SGD: { symbol: 'S$', presets: [1, 5, 10, 25] },
  AED: { symbol: 'AED ', presets: [1, 10, 25, 50] },
  SAR: { symbol: 'SAR ', presets: [1, 10, 25, 50] },
  JPY: { symbol: '¥', presets: [1, 100, 500, 1000] },
  CNY: { symbol: '¥', presets: [1, 10, 25, 50] },
  CHF: { symbol: 'CHF ', presets: [1, 5, 10, 25] },
  BRL: { symbol: 'R$', presets: [1, 5, 15, 30] },
  ZAR: { symbol: 'R', presets: [1, 20, 50, 100] },
  NZD: { symbol: 'NZ$', presets: [1, 5, 10, 25] },
  SEK: { symbol: 'kr ', presets: [1, 10, 50, 100] },
  NOK: { symbol: 'kr ', presets: [1, 10, 50, 100] },
  MXN: { symbol: 'MX$', presets: [1, 20, 50, 100] },
  KRW: { symbol: '₩', presets: [1, 1000, 5000, 10000] },
  IDR: { symbol: 'Rp ', presets: [1, 15000, 50000, 100000] },
  MYR: { symbol: 'RM ', presets: [1, 5, 15, 30] },
  THB: { symbol: '฿', presets: [1, 35, 100, 250] },
  PHP: { symbol: '₱', presets: [1, 50, 150, 300] },
  PKR: { symbol: 'Rs ', presets: [1, 100, 300, 500] },
  BDT: { symbol: '৳', presets: [1, 100, 300, 500] },
  LKR: { symbol: 'Rs ', presets: [1, 200, 500, 1000] },
  NPR: { symbol: 'Rs ', presets: [1, 100, 300, 500] },
  NGN: { symbol: '₦', presets: [1, 500, 1500, 3000] },
  KES: { symbol: 'KSh ', presets: [1, 100, 300, 500] },
  EGP: { symbol: 'E£', presets: [1, 50, 150, 300] },
  TRY: { symbol: '₺', presets: [1, 30, 100, 250] },
  PLN: { symbol: 'zł ', presets: [1, 10, 25, 50] },
  RUB: { symbol: '₽', presets: [1, 100, 300, 500] }
};

const COUNTRY_CURRENCY_MAP = {
  India: 'INR',
  'United States': 'USD',
  'United Kingdom': 'GBP',
  Canada: 'CAD',
  Australia: 'AUD',
  Germany: 'EUR',
  France: 'EUR',
  Italy: 'EUR',
  Spain: 'EUR',
  Netherlands: 'EUR',
  Belgium: 'EUR',
  Austria: 'EUR',
  Ireland: 'EUR',
  Portugal: 'EUR',
  Finland: 'EUR',
  Greece: 'EUR',
  Singapore: 'SGD',
  'United Arab Emirates': 'AED',
  'Saudi Arabia': 'SAR',
  Japan: 'JPY',
  China: 'CNY',
  Switzerland: 'CHF',
  Brazil: 'BRL',
  'South Africa': 'ZAR',
  'New Zealand': 'NZD',
  Sweden: 'SEK',
  Norway: 'NOK',
  Mexico: 'MXN',
  'South Korea': 'KRW',
  Indonesia: 'IDR',
  Malaysia: 'MYR',
  Thailand: 'THB',
  Philippines: 'PHP',
  Pakistan: 'PKR',
  Bangladesh: 'BDT',
  'Sri Lanka': 'LKR',
  Nepal: 'NPR',
  Nigeria: 'NGN',
  Kenya: 'KES',
  Egypt: 'EGP',
  Turkey: 'TRY',
  Poland: 'PLN',
  Russia: 'RUB'
};

let coffeeConfig = {
  upiId: 'openread@upi',
  upiName: 'Openedium',
  amount: 1,
  currency: 'USD',
  razorpayKeyId: '',
  razorpayLink: 'https://razorpay.me/@abhijit3854'
};

const coffeeModal = document.getElementById('coffeeModal');
const coffeeCurrencySelect = document.getElementById('coffeeCurrency');
const amountPillsContainer = document.getElementById('amountPills');
const coffeeAmountInput = document.getElementById('coffeeAmount');
const coffeeStatus = document.getElementById('coffeeStatus');
const supportersWall = document.getElementById('supportersWall');

function getCurrencySymbol(code) {
  return (CURRENCIES[code] || CURRENCIES.USD).symbol;
}

function renderAmountPills(currencyCode, selectedAmt) {
  const cfg = CURRENCIES[currencyCode] || CURRENCIES.USD;
  amountPillsContainer.innerHTML = cfg.presets
    .map(
      (amt) =>
        `<button type="button" class="amount-pill ${Number(selectedAmt) === amt ? 'active' : ''}" data-amt="${amt}">${cfg.symbol}${amt}</button>`
    )
    .join('');

  amountPillsContainer.querySelectorAll('.amount-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      amountPillsContainer.querySelectorAll('.amount-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      coffeeAmountInput.value = btn.dataset.amt;
      loadCoffeeQr(btn.dataset.amt);
    });
  });
}

async function loadCoffeeQr(amount) {
  const amt = Math.max(1, Math.min(100000, Number(amount) || 1));
  const currency = coffeeCurrencySelect.value || 'USD';
  const sym = getCurrencySymbol(currency);
  const formatted = `${sym}${amt}`;

  document.getElementById('qrAmtText').textContent = formatted;
  document.getElementById('rzpAmtText').textContent = formatted;
  document.getElementById('rzpLinkAmtText').textContent = formatted;

  const res = await fetch(`/api/support-qr?amount=${encodeURIComponent(amt)}`);
  if (!res.ok) return;
  const serverData = await res.json();
  coffeeConfig = { ...coffeeConfig, ...serverData, currency };

  document.getElementById('razorpayLinkBtn').href = coffeeConfig.razorpayLink;

  const rzpPayBtn = document.getElementById('razorpayPayBtn');
  const rzpLinkBtn = document.getElementById('razorpayLinkBtn');
  const rzpDesc = document.getElementById('razorpayDesc');
  rzpDesc.textContent = 'Pay securely via Internet Banking, Debit/Credit Cards, or Wallets.';
  if (coffeeConfig.razorpayKeyId) {
    rzpPayBtn.classList.remove('hidden');
    rzpLinkBtn.classList.add('hidden');
  } else {
    rzpPayBtn.classList.add('hidden');
    rzpLinkBtn.classList.remove('hidden');
  }
}

async function loadSupporters() {
  const res = await fetch('/api/supporters');
  if (!res.ok) return;
  const list = await res.json();
  if (!list.length) {
    supportersWall.classList.add('hidden');
    return;
  }
  supportersWall.classList.remove('hidden');
  supportersWall.innerHTML =
    '<strong>Recent Supporters</strong>' +
    list
      .slice(0, 5)
      .map((s) => {
        const sym = getCurrencySymbol(s.currency || 'INR');
        return `<div class="supporter-item"><span>☕ <strong>${escapeHtml(s.name)}</strong>${s.message ? ` — "${escapeHtml(s.message)}"` : ''}</span><span>${sym}${s.amount} · ${escapeHtml(s.method)}</span></div>`;
      })
      .join('');
}

async function recordSupporter(method) {
  const name = document.getElementById('supporterName').value;
  const message = document.getElementById('supporterMsg').value;
  const amount = Math.max(1, Number(coffeeAmountInput.value) || 1);
  const currency = coffeeCurrencySelect.value || 'USD';
  const sym = getCurrencySymbol(currency);
  await fetch('/api/supporters', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, amount, currency, method, message })
  });
  coffeeStatus.classList.remove('hidden');
  coffeeStatus.textContent = `Thank you for your ${sym}${amount} coffee via ${method === 'razorpay' ? 'Internet Banking' : 'UPI QR'}!`;
  await loadSupporters();
}

function populateCurrencyOptions() {
  coffeeCurrencySelect.innerHTML = Object.entries(CURRENCIES)
    .map(([code, cfg]) => `<option value="${code}">${code} (${cfg.symbol.trim()})</option>`)
    .join('');
}

function currencyForNation(nation) {
  const key = String(nation || '').trim();
  if (!key) return 'USD';
  if (COUNTRY_CURRENCY_MAP[key]) return COUNTRY_CURRENCY_MAP[key];
  const lower = key.toLowerCase();
  for (const [country, cur] of Object.entries(COUNTRY_CURRENCY_MAP)) {
    if (country.toLowerCase() === lower) return cur;
  }
  return 'USD';
}

populateCurrencyOptions();

let userOverrodeCurrency = false;

function openCoffeeModal() {
  coffeeStatus.classList.add('hidden');
  coffeeModal.classList.remove('hidden');
  if (!userOverrodeCurrency) {
    const savedNation = sessionStorage.getItem('openread_nation') || '';
    const autoCur = currencyForNation(savedNation);
    coffeeCurrencySelect.value = autoCur;
    coffeeAmountInput.value = 1;
  }
  renderAmountPills(coffeeCurrencySelect.value, coffeeAmountInput.value);
  loadCoffeeQr(coffeeAmountInput.value);
  loadSupporters();
}

document.getElementById('coffeeBtn').addEventListener('click', openCoffeeModal);

coffeeCurrencySelect.addEventListener('change', () => {
  userOverrodeCurrency = true;
  const currency = coffeeCurrencySelect.value;
  coffeeAmountInput.value = 1;
  renderAmountPills(currency, 1);
  loadCoffeeQr(1);
});

let amtTimer;
coffeeAmountInput.addEventListener('input', () => {
  amountPillsContainer.querySelectorAll('.amount-pill').forEach((b) => {
    b.classList.toggle('active', b.dataset.amt === coffeeAmountInput.value);
  });
  clearTimeout(amtTimer);
  amtTimer = setTimeout(() => loadCoffeeQr(coffeeAmountInput.value), 250);
});

document.querySelectorAll('.coffee-tabs .tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.coffee-tabs .tab-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.ctab-panel').forEach((p) => p.classList.add('hidden'));
    document.getElementById(`ctab-${btn.dataset.ctab}`).classList.remove('hidden');
  });
});

document.getElementById('confirmUpiBtn').addEventListener('click', () => {
  recordSupporter('upi');
});

document.getElementById('razorpayPayBtn').addEventListener('click', () => {
  if (!coffeeConfig.razorpayKeyId || typeof window.Razorpay !== 'function') {
    coffeeStatus.classList.remove('hidden');
    coffeeStatus.textContent = 'Please use the Internet Banking link or UPI QR.';
    return;
  }
  const amount = Math.max(1, Number(coffeeAmountInput.value) || 1);
  const currency = coffeeCurrencySelect.value || 'USD';
  const options = {
    key: coffeeConfig.razorpayKeyId,
    amount: amount * 100,
    currency,
    name: coffeeConfig.upiName || 'Openedium',
    description: 'Buy Me a Coffee',
    prefill: {
      name: document.getElementById('supporterName').value || ''
    },
    handler: function () {
      recordSupporter('razorpay');
    }
  };
  const rzp = new window.Razorpay(options);
  rzp.open();
});

// Superuser Role Controls & Visitor Statistics
const adminLoginBtn = document.getElementById('adminLoginBtn');
const adminStatsBtn = document.getElementById('adminStatsBtn');
const adminLogoutBtn = document.getElementById('adminLogoutBtn');
const adminLoginModal = document.getElementById('adminLoginModal');
const adminStatsModal = document.getElementById('adminStatsModal');
const adminLoginStatus = document.getElementById('adminLoginStatus');
const adminStatsBody = document.getElementById('adminStatsBody');

function syncAdminUi() {
  const isSuper = Boolean(state.adminToken);
  adminLoginBtn.classList.toggle('hidden', isSuper);
  adminStatsBtn.classList.toggle('hidden', !isSuper);
  adminLogoutBtn.classList.toggle('hidden', !isSuper);
}

adminLoginBtn.addEventListener('click', () => {
  adminLoginStatus.classList.add('hidden');
  adminLoginModal.classList.remove('hidden');
});

document.getElementById('adminLoginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const password = document.getElementById('adminPasswordInput').value;
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password })
  });
  const data = await res.json();
  if (!res.ok) {
    adminLoginStatus.classList.remove('hidden');
    adminLoginStatus.textContent = data.error || 'Login failed.';
    return;
  }
  state.adminToken = data.token;
  sessionStorage.setItem('openread_admin_token', data.token);
  e.target.reset();
  adminLoginModal.classList.add('hidden');
  syncAdminUi();
  fetchArticles();
});

adminLogoutBtn.addEventListener('click', async () => {
  await fetch('/api/admin/logout', {
    method: 'POST',
    headers: { 'x-admin-token': state.adminToken }
  });
  state.adminToken = '';
  sessionStorage.removeItem('openread_admin_token');
  syncAdminUi();
  fetchArticles();
});

async function openAdminStats() {
  adminStatsModal.classList.remove('hidden');
  adminStatsBody.innerHTML = '<div class="loading-state">Loading statistics...</div>';
  const res = await fetch('/api/admin/stats', {
    headers: { 'x-admin-token': state.adminToken }
  });
  if (res.status === 403) {
    state.adminToken = '';
    sessionStorage.removeItem('openread_admin_token');
    syncAdminUi();
    adminStatsBody.innerHTML = '<div class="empty-state">Superuser session expired. Please sign in again.</div>';
    return;
  }
  const data = await res.json();
  const s = data.summary;

  const renderStatRows = (items) =>
    items.length
      ? items
          .map((x) => `<div class="stat-row"><span>${escapeHtml(x.label)}</span><strong>${x.count}</strong></div>`)
          .join('')
      : '<div class="hint-text">No data yet</div>';

  const visitRows = data.recentVisits
    .map(
      (v) => `<tr>
        <td>${formatDate(v.visitedAt)}</td>
        <td>${escapeHtml(v.nation || (v.skipped ? 'Skipped' : '—'))}</td>
        <td>${escapeHtml(v.gender || '—')}</td>
        <td>${escapeHtml(v.profession || '—')}</td>
        <td>${v.skipped ? 'Skipped' : v.answered ? 'Answered' : 'Active'}</td>
      </tr>`
    )
    .join('');

  const totalsHtml = (data.supporterTotals || []).length
    ? data.supporterTotals
        .map(
          (t) =>
            `<span class="badge badge-free">${escapeHtml(t.currency)}: ${getCurrencySymbol(t.currency)}${t.total} (${t.count})</span>`
        )
        .join('')
    : '<span class="hint-text">No donations recorded yet.</span>';

  adminStatsBody.innerHTML = `
    <div class="stats-kpi-grid">
      <div class="kpi-card"><div class="kpi-val">${s.totalVisits}</div><div class="kpi-label">Total Visits</div></div>
      <div class="kpi-card"><div class="kpi-val">${s.answeredSurveys}</div><div class="kpi-label">Answered</div></div>
      <div class="kpi-card"><div class="kpi-val">${s.skippedSurveys}</div><div class="kpi-label">Skipped</div></div>
      <div class="kpi-card"><div class="kpi-val">${s.totalArticles}</div><div class="kpi-label">Articles</div></div>
      <div class="kpi-card"><div class="kpi-val">${s.pinnedArticles}</div><div class="kpi-label">Kept / Featured</div></div>
      <div class="kpi-card"><div class="kpi-val">${s.totalClaps}</div><div class="kpi-label">Claps</div></div>
      <div class="kpi-card"><div class="kpi-val">${s.totalSupporters}</div><div class="kpi-label">Supporters</div></div>
    </div>
    <div class="stats-panel">
      <h3>☕ Who Paid How Much (Donations &amp; Supporters)</h3>
      <div class="totals-strip">${totalsHtml}</div>
      <div class="admin-controls-bar">
        <input type="search" id="supSearch" placeholder="Search donor name or note..." class="input-field" />
        <select id="supCurrencyFilter" class="input-field">
          <option value="all">All Currencies</option>
          <option value="USD">USD ($)</option>
          <option value="GBP">GBP (£)</option>
          <option value="INR">INR (₹)</option>
        </select>
        <select id="supMethodFilter" class="input-field">
          <option value="all">All Methods</option>
          <option value="Internet Banking">Internet Banking</option>
          <option value="UPI QR">UPI QR</option>
          <option value="Apple IAP">Apple IAP</option>
        </select>
        <select id="supSort" class="input-field">
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
          <option value="highest">Highest Amount</option>
          <option value="lowest">Lowest Amount</option>
          <option value="name">Name (A–Z)</option>
        </select>
      </div>
      <table class="visits-table">
        <thead><tr><th>Date</th><th>Name</th><th>Amount</th><th>Method</th><th>Message</th></tr></thead>
        <tbody id="supportersTableBody"></tbody>
      </table>
    </div>
    <div class="stats-columns">
      <div class="stats-panel"><h3>By Nation</h3>${renderStatRows(data.byNation)}</div>
      <div class="stats-panel"><h3>By Gender</h3>${renderStatRows(data.byGender)}</div>
      <div class="stats-panel"><h3>By Profession</h3>${renderStatRows(data.byProfession)}</div>
    </div>
    <div class="stats-panel">
      <h3>🛡️ Article Moderation &amp; Private Author Emails</h3>
      <table class="visits-table">
        <thead><tr><th>Title</th><th>Author</th><th>Private Email</th><th>Type</th><th>Actions</th></tr></thead>
        <tbody id="adminModTableBody"></tbody>
      </table>
    </div>
    <div class="stats-panel">
      <h3>Recent Visitor Sessions</h3>
      <table class="visits-table">
        <thead><tr><th>Date</th><th>Nation</th><th>Gender</th><th>Profession</th><th>Status</th></tr></thead>
        <tbody>${visitRows || '<tr><td colspan="5">No visits recorded yet.</td></tr>'}</tbody>
      </table>
    </div>
    <div class="stats-panel">
      <h3>🔑 Change Superuser Passcode</h3>
      <p class="hint-text">Changing your passcode immediately signs out all other active Superuser sessions.</p>
      <form id="changePassForm" class="admin-controls-bar" style="margin-top:0.5rem;">
        <input type="password" id="curAdminPass" placeholder="Current passcode" required class="input-field" />
        <input type="password" id="newAdminPass" placeholder="New passcode (min 6 chars)" minlength="6" required class="input-field" />
        <button type="submit" class="btn btn-primary">Update Passcode</button>
      </form>
      <div id="changePassStatus" class="status-box hidden"></div>
    </div>
  `;

  document.getElementById('changePassForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const statusBox = document.getElementById('changePassStatus');
    const currentPassword = document.getElementById('curAdminPass').value;
    const newPassword = document.getElementById('newAdminPass').value;
    const r = await fetch('/api/admin/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-token': state.adminToken
      },
      body: JSON.stringify({ currentPassword, newPassword })
    });
    const out = await r.json();
    statusBox.classList.remove('hidden');
    if (!r.ok) {
      statusBox.textContent = out.error || 'Failed to update passcode.';
      return;
    }
    state.adminToken = out.token;
    sessionStorage.setItem('openread_admin_token', out.token);
    e.target.reset();
    statusBox.textContent = 'Passcode updated! All other Superuser sessions have been signed out.';
  });

  const allSupporters = data.supporters || [];
  const supSearch = document.getElementById('supSearch');
  const supCurrencyFilter = document.getElementById('supCurrencyFilter');
  const supMethodFilter = document.getElementById('supMethodFilter');
  const supSort = document.getElementById('supSort');
  const supTbody = document.getElementById('supportersTableBody');

  function renderSupportersTable() {
    const q = supSearch.value.trim().toLowerCase();
    const cur = supCurrencyFilter.value;
    const method = supMethodFilter.value;
    const sortBy = supSort.value;

    let filtered = allSupporters.filter((item) => {
      if (cur !== 'all' && (item.currency || 'USD') !== cur) return false;
      if (method !== 'all' && item.method !== method) return false;
      if (q) {
        const matchName = (item.name || '').toLowerCase().includes(q);
        const matchMsg = (item.message || '').toLowerCase().includes(q);
        if (!matchName && !matchMsg) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (sortBy === 'oldest') return new Date(a.createdAt) - new Date(b.createdAt);
      if (sortBy === 'highest') return (Number(b.amount) || 0) - (Number(a.amount) || 0);
      if (sortBy === 'lowest') return (Number(a.amount) || 0) - (Number(b.amount) || 0);
      if (sortBy === 'name') return (a.name || '').localeCompare(b.name || '');
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    supTbody.innerHTML = filtered.length
      ? filtered
          .map(
            (item) => `<tr>
              <td>${formatDate(item.createdAt)}</td>
              <td><strong>${escapeHtml(item.name)}</strong></td>
              <td>${getCurrencySymbol(item.currency || 'USD')}${item.amount} ${escapeHtml(item.currency || 'USD')}</td>
              <td>${escapeHtml(item.method)}</td>
              <td>${escapeHtml(item.message || '—')}</td>
            </tr>`
          )
          .join('')
      : '<tr><td colspan="5">No matching donations found.</td></tr>';
  }

  supSearch.addEventListener('input', renderSupportersTable);
  supCurrencyFilter.addEventListener('change', renderSupportersTable);
  supMethodFilter.addEventListener('change', renderSupportersTable);
  supSort.addEventListener('change', renderSupportersTable);
  renderSupportersTable();

  const modTbody = document.getElementById('adminModTableBody');
  const modArticles = data.moderationArticles || [];
  modTbody.innerHTML = modArticles.length
    ? modArticles
        .map((m) => {
          const mailto = buildAlertMailto(m);
          return `<tr>
            <td><strong>${escapeHtml(m.title)}</strong></td>
            <td>${escapeHtml(m.author)}</td>
            <td>${escapeHtml(m.authorEmail || '—')}</td>
            <td>${escapeHtml(m.postType || 'Technology')}</td>
            <td>
              ${mailto ? `<a class="mini-btn" href="${mailto}">✉️ Alert</a>` : ''}
              <button type="button" class="mini-btn danger mod-remove-btn" data-id="${escapeHtml(m.id)}">Remove</button>
            </td>
          </tr>`;
        })
        .join('')
    : '<tr><td colspan="5">No articles found.</td></tr>';

  modTbody.querySelectorAll('.mod-remove-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const delRes = await fetch(`/api/articles/${encodeURIComponent(btn.dataset.id)}`, {
        method: 'DELETE',
        headers: { 'x-admin-token': state.adminToken }
      });
      if (delRes.ok) {
        fetchArticles();
        openAdminStats();
      }
    });
  });
}

adminStatsBtn.addEventListener('click', openAdminStats);

// 10-Second Skippable Visitor Survey (Single Screen, Once Per Session)
const surveyModal = document.getElementById('visitorSurveyModal');
const surveyNation = document.getElementById('surveyNation');
const surveyNationOther = document.getElementById('surveyNationOther');
const surveyProfessionOther = document.getElementById('surveyProfessionOther');

// Populate country dropdown with all mapped countries + Other
surveyNation.innerHTML =
  '<option value="">Select your country (optional)</option>' +
  Object.keys(COUNTRY_CURRENCY_MAP)
    .sort()
    .map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
    .join('') +
  '<option value="Other">Other</option>';
let selectedGender = '';
let selectedProfession = '';

function wireToggleGroup(containerId, onSelect) {
  const container = document.getElementById(containerId);
  container.querySelectorAll('.toggle-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const wasActive = btn.classList.contains('active');
      container.querySelectorAll('.toggle-pill').forEach((b) => b.classList.remove('active'));
      if (wasActive) {
        onSelect('');
      } else {
        btn.classList.add('active');
        onSelect(btn.dataset.val);
      }
    });
  });
}

wireToggleGroup('genderToggleGroup', (val) => {
  selectedGender = val;
});

wireToggleGroup('professionToggleGroup', (val) => {
  selectedProfession = val;
  surveyProfessionOther.classList.toggle('hidden', val !== 'Other');
});

surveyNation.addEventListener('change', () => {
  surveyNationOther.classList.toggle('hidden', surveyNation.value !== 'Other');
});

async function sendVisit(payload) {
  try {
    await fetch('/api/visits', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: state.sessionId, ...payload })
    });
  } catch {
    // Non-blocking analytics
  }
}

function closeSurveyAsSkipped() {
  sessionStorage.setItem('openread_survey_done', '1');
  surveyModal.classList.add('hidden');
  sendVisit({ skipped: true });
}

document.getElementById('surveySkipBtn').addEventListener('click', closeSurveyAsSkipped);
document.getElementById('surveySkipTopBtn').addEventListener('click', closeSurveyAsSkipped);

document.getElementById('visitorSurveyForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nation =
    surveyNation.value === 'Other' ? surveyNationOther.value.trim() : surveyNation.value;
  const profession =
    selectedProfession === 'Other' ? surveyProfessionOther.value.trim() : selectedProfession;
  sessionStorage.setItem('openread_survey_done', '1');
  if (nation) {
    sessionStorage.setItem('openread_nation', nation);
  }
  surveyModal.classList.add('hidden');
  await sendVisit({
    nation,
    gender: selectedGender,
    profession,
    skipped: false
  });
});

// Track session visit immediately, then prompt skippable survey after 10 seconds
sendVisit({ skipped: false });
if (!sessionStorage.getItem('openread_survey_done')) {
  setTimeout(() => {
    if (!sessionStorage.getItem('openread_survey_done')) {
      surveyModal.classList.remove('hidden');
    }
  }, 10000);
}

syncAdminUi();
fetchArticles();
