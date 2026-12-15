// 星轨画廊 · 前端逻辑
// 数据来自 data/gallery.json（由 scripts/build-manifest.mjs 扫描 photos/ 生成）

const els = {
  grid: document.getElementById('grid'),
  chips: document.getElementById('chips'),
  stats: document.getElementById('stats'),
  empty: document.getElementById('empty'),
  emptyTitle: document.getElementById('empty-title'),
  emptyDesc: document.getElementById('empty-desc'),
  foot: document.getElementById('foot-note'),
  clock: document.getElementById('clock'),
  themeBtn: document.getElementById('theme-toggle'),
  lb: document.getElementById('lightbox'),
  lbImg: document.getElementById('lb-img'),
  lbTitle: document.getElementById('lb-title'),
  lbMeta: document.getElementById('lb-meta'),
  lbCounter: document.getElementById('lb-counter'),
  lbPrev: document.getElementById('lb-prev'),
  lbNext: document.getElementById('lb-next'),
  lbClose: document.getElementById('lb-close'),
};

const state = {
  items: [],
  view: [],
  categories: [],
  filter: 'all',
  cols: 4,
  lbIndex: -1,
  generatedAt: '',
};

const GAP = 16;
const ROW_H = 8;

/* ---------- 主题 ---------- */
function currentTheme() {
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}
function setTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  try {
    localStorage.setItem('image-gallery:theme', t);
  } catch (e) {
    /* 隐私模式：忽略 */
  }
}
els.themeBtn.addEventListener('click', () => {
  setTheme(currentTheme() === 'dark' ? 'light' : 'dark');
});

/* ---------- 顶栏时钟 ---------- */
function tickClock() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  els.clock.textContent = p(d.getHours()) + ':' + p(d.getMinutes());
}
tickClock();
setInterval(tickClock, 10000);

/* ---------- 数据 ---------- */
async function loadManifest() {
  const res = await fetch('./data/gallery.json?t=' + Date.now(), { cache: 'no-store' });
  if (!res.ok) throw new Error('manifest HTTP ' + res.status);
  const data = await res.json();
  state.items = Array.isArray(data.items) ? data.items : [];
  state.categories = Array.isArray(data.categories) ? data.categories : [];
  state.generatedAt = data.generatedAt || '';
}

function srcOf(item) {
  return item.src + (item.v ? '?v=' + item.v : '');
}

/* ---------- 筛选 ---------- */
function renderChips() {
  els.chips.innerHTML = '';
  const all = document.createElement('button');
  all.type = 'button';
  all.className = 'chip';
  all.setAttribute('aria-pressed', String(state.filter === 'all'));
  all.innerHTML = '全部 <b>' + state.items.length + '</b>';
  all.addEventListener('click', () => setFilter('all'));
  els.chips.appendChild(all);

  for (const cat of state.categories) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.setAttribute('aria-pressed', String(state.filter === cat.name));
    chip.innerHTML = escapeHtml(cat.name) + ' <b>' + cat.count + '</b>';
    chip.addEventListener('click', () => setFilter(cat.name));
    els.chips.appendChild(chip);
  }
}

function setFilter(name) {
  state.filter = name;
  state.view = name === 'all' ? state.items.slice() : state.items.filter((it) => it.category === name);
  renderChips();
  renderGrid();
  layout();
}

/* ---------- 网格 ---------- */
function renderGrid() {
  els.grid.innerHTML = '';
  const frag = document.createDocumentFragment();

  state.view.forEach((item, i) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'card';
    card.dataset.idx = String(i);
    const ratio = item.width && item.height ? item.width + ' / ' + item.height : '4 / 3';
    card.style.setProperty('--ar', ratio);

    const frame = document.createElement('span');
    frame.className = 'card-frame';
    const img = document.createElement('img');
    img.src = srcOf(item);
    img.alt = item.title || '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('load', () => img.classList.add('loaded'));
    frame.appendChild(img);

    const cap = document.createElement('span');
    cap.className = 'card-cap';
    const title = document.createElement('span');
    title.className = 'card-title';
    title.textContent = item.title || '未命名';
    const cat = document.createElement('span');
    cat.className = 'card-cat';
    cat.textContent = item.category || '未分类';
    cap.appendChild(title);
    cap.appendChild(cat);

    card.appendChild(frame);
    card.appendChild(cap);
    card.addEventListener('click', () => openLightbox(i));
    frag.appendChild(card);
  });

  els.grid.appendChild(frag);
}

function colCountFor(width) {
  if (width < 520) return 1;
  if (width < 820) return 2;
  if (width < 1120) return 3;
  return 4;
}

function layout() {
  // CSS columns 分栏：真正的瀑布流，不会像网格那样留出空洞
  const width = els.grid.clientWidth;
  if (!width) return;
  state.cols = colCountFor(width);
  els.grid.style.setProperty('--cols', state.cols);
}

if ('ResizeObserver' in window) {
  new ResizeObserver(() => layout()).observe(els.grid);
} else {
  window.addEventListener('resize', layout);
}

/* ---------- 灯箱 ---------- */
function openLightbox(i) {
  const item = state.view[i];
  if (!item) return;
  state.lbIndex = i;
  els.lbImg.src = srcOf(item);
  els.lbImg.alt = item.title || '';
  els.lbTitle.textContent = item.title || '未命名';
  els.lbMeta.textContent = (item.category || '未分类') + (item.width ? ' · ' + item.width + '×' + item.height : '');
  els.lbCounter.textContent = i + 1 + ' / ' + state.view.length;
  els.lb.hidden = false;
  document.body.style.overflow = 'hidden';
  preload(i + 1);
  preload(i - 1);
  els.lbClose.focus();
}

function closeLightbox() {
  els.lb.hidden = true;
  els.lbImg.src = '';
  document.body.style.overflow = '';
  state.lbIndex = -1;
  const card = els.grid.querySelector('.card[data-idx="' + focusIndex + '"]');
  if (card) card.focus();
}

function step(delta) {
  if (state.lbIndex < 0 || !state.view.length) return;
  const next = (state.lbIndex + delta + state.view.length) % state.view.length;
  openLightbox(next);
}

function preload(i) {
  const item = state.view[i];
  if (!item) return;
  const img = new Image();
  img.src = srcOf(item);
}

els.lbPrev.addEventListener('click', () => step(-1));
els.lbNext.addEventListener('click', () => step(1));
els.lbClose.addEventListener('click', closeLightbox);
els.lb.querySelector('.lb-backdrop').addEventListener('click', closeLightbox);

/* 触摸滑动 */
let touchX = null;
els.lb.addEventListener('touchstart', (e) => {
  touchX = e.changedTouches[0].clientX;
}, { passive: true });
els.lb.addEventListener('touchend', (e) => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  touchX = null;
  if (Math.abs(dx) > 48) step(dx < 0 ? 1 : -1);
}, { passive: true });

/* ---------- 键盘 ---------- */
let focusIndex = 0;

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !els.lb.hidden) {
    closeLightbox();
    return;
  }
  if (!els.lb.hidden) {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      step(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      step(1);
    }
    return;
  }
  const tag = (e.target && e.target.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const cards = els.grid.querySelectorAll('.card');
    if (!cards.length) return;
    e.preventDefault();
    let next = focusIndex;
    if (e.key === 'ArrowRight') next += 1;
    else if (e.key === 'ArrowLeft') next -= 1;
    else if (e.key === 'ArrowDown') next += state.cols;
    else next -= state.cols;
    next = Math.max(0, Math.min(cards.length - 1, next));
    focusIndex = next;
    cards[next].focus();
  }
  if (e.key === 'Enter' && e.target && e.target.classList && e.target.classList.contains('card')) {
    e.preventDefault();
    openLightbox(Number(e.target.dataset.idx));
  }
});

/* ---------- 启动 ---------- */
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function paintStats() {
  const n = state.items.length;
  const c = state.categories.length;
  const when = state.generatedAt ? state.generatedAt.slice(0, 10) : '';
  els.stats.textContent = n + ' 张照片 · ' + c + ' 个分类' + (when ? ' · 更新于 ' + when : '');
  els.foot.textContent = when ? 'manifest ' + when : '';
  if (!n) {
    els.empty.hidden = false;
    els.emptyTitle.textContent = '画廊还是空的';
    els.emptyDesc.innerHTML = '把照片放进仓库的 <code>photos/&lt;分类&gt;/</code> 目录（分类名即文件夹名），push 之后 CI 会自动生成清单并发布。';
  } else {
    els.empty.hidden = true;
  }
}

loadManifest()
  .then(() => {
    setFilter('all');
    paintStats();
    layout();
  })
  .catch((err) => {
    console.error(err);
    els.stats.textContent = '图集清单读取失败';
    els.empty.hidden = false;
    els.emptyTitle.textContent = '图集清单还没生成';
    els.emptyDesc.innerHTML = 'data/gallery.json 尚未生成。push 一次带照片的提交，CI 会自动构建并发布。';
  });