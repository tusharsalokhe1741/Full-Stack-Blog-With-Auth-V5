// Blog Website V5 — Firebase Realtime Database (live for every visitor)
// No Google login: anyone can upload a blog with a profile name and DP.
// Banner images are compressed in the browser and saved in the database,
// so Firebase Storage (paid) is not needed.
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const h = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const initials = name => String(name || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase() || '?';
const slug = s => String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'general';
const fmtDate = ts => ts ? new Date(ts).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '';

/* ---------- Settings (appearance lives in Settings panel) ---------- */
let settings = {
  theme: 'Forest', motion: 'premium', textSize: 'normal', snow: true,
  ...JSON.parse(localStorage.getItem('blog-settings') || '{}')
};
// V4 first open: make Forest soft green + snow the default for everyone
if (!localStorage.getItem('blog-v5')) {
  settings.theme = 'Forest';
  settings.snow = true;
  localStorage.setItem('blog-v5', '1');
  localStorage.setItem('blog-v4', '1');
}
function applySettings() {
  const root = document.documentElement;
  root.dataset.theme = settings.theme;
  root.dataset.motion = settings.motion;
  root.dataset.textsize = settings.textSize;
  localStorage.setItem('blog-settings', JSON.stringify(settings));
  localStorage.setItem('theme', settings.theme);
  $$('[data-theme-option]').forEach(b => {
    const on = b.dataset.themeOption === settings.theme;
    b.classList.toggle('selected', on); b.setAttribute('aria-pressed', String(on));
  });
  $$('[data-motion-option]').forEach(b => b.classList.toggle('selected', b.dataset.motionOption === settings.motion));
  $$('[data-textsize-option]').forEach(b => b.classList.toggle('selected', b.dataset.textsizeOption === settings.textSize));
  root.dataset.snow = settings.snow ? 'on' : 'off';
  const snowBtn = $('#snowToggle');
  if (snowBtn) {
    snowBtn.classList.toggle('on', !!settings.snow);
    snowBtn.setAttribute('aria-checked', String(!!settings.snow));
  }
  updateSnow();
}
function setTheme(t) { settings.theme = t; applySettings(); toast('Appearance: ' + t); }
const motionReduced = () => settings.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;

let timer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(timer); timer = setTimeout(() => t.classList.remove('show'), 2800);
}

/* ---------- Gentle snow: few flakes only, toggle in Settings ---------- */
let snowCanvas = null, snowCtx = null, snowFlakes = [], snowRAF = 0;
function makeFlakes() {
  const count = Math.round(Math.min(36, Math.max(18, innerWidth / 38))); // few, not weird
  snowFlakes = Array.from({ length: count }, () => ({
    x: Math.random() * innerWidth,
    y: Math.random() * innerHeight,
    r: .9 + Math.random() * 2,
    speed: 16 + Math.random() * 26, // px per second, same on 60Hz and 144Hz
    phase: Math.random() * Math.PI * 2,
    opacity: .35 + Math.random() * .5
  }));
}
let snowLast = 0;
function snowLoop(t) {
  if (!snowCtx) return;
  if (t - snowLast < 15) { snowRAF = requestAnimationFrame(snowLoop); return; } // snow ~60fps, UI full 144Hz
  const dt = Math.min(.05, (t - snowLast) / 1000 || .016); // delta time: smooth at any Hz
  snowLast = t;
  snowCtx.clearRect(0, 0, innerWidth, innerHeight);
  snowCtx.fillStyle = '#ffffff';
  for (const f of snowFlakes) {
    f.y += f.speed * dt;
    f.x += Math.sin(t / 1600 + f.phase) * 11 * dt;
    if (f.y > innerHeight + 6) { f.y = -6; f.x = Math.random() * innerWidth; }
    if (f.x > innerWidth + 6) f.x = -6;
    if (f.x < -6) f.x = innerWidth + 6;
    snowCtx.globalAlpha = f.opacity;
    snowCtx.beginPath();
    snowCtx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    snowCtx.fill();
  }
  snowCtx.globalAlpha = 1;
  snowRAF = requestAnimationFrame(snowLoop);
}
function updateSnow() {
  const on = settings.snow && !motionReduced() && !document.hidden;
  if (!on) {
    cancelAnimationFrame(snowRAF); snowRAF = 0;
    if (snowCanvas) snowCanvas.style.display = 'none';
    return;
  }
  if (!snowCanvas) {
    snowCanvas = document.createElement('canvas');
    snowCanvas.id = 'snowCanvas';
    snowCanvas.setAttribute('aria-hidden', 'true');
    document.body.append(snowCanvas);
    snowCtx = snowCanvas.getContext('2d');
  }
  snowCanvas.style.display = 'block';
  if (snowCanvas.width !== innerWidth || snowCanvas.height !== innerHeight) {
    snowCanvas.width = innerWidth;
    snowCanvas.height = innerHeight;
    makeFlakes();
  }
  if (!snowRAF) snowRAF = requestAnimationFrame(snowLoop);
}
addEventListener('resize', () => { if (settings.snow) updateSnow(); }, { passive: true });
document.addEventListener('visibilitychange', updateSnow);

/* ---------- My profile (name + DP, optional phone/email, no login) ---------- */
let deviceId = localStorage.getItem('blog-device-id');
if (!deviceId) { deviceId = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9); localStorage.setItem('blog-device-id', deviceId); }
let profile = { name: '', phone: '', email: '', dp: '', ...JSON.parse(localStorage.getItem('blog-profile') || '{}') };
let pendingDP = null; // null = unchanged, '' = removed, data URL = new DP
let savedIds = JSON.parse(localStorage.getItem('blog-saved') || '[]');
let hiddenStarters = JSON.parse(localStorage.getItem('blog-hidden-starters') || '[]');
let adminUnlocked = sessionStorage.getItem('blog-admin') === '1';
const saveLocal = () => {
  localStorage.setItem('blog-profile', JSON.stringify(profile));
  localStorage.setItem('blog-saved', JSON.stringify(savedIds));
  localStorage.setItem('blog-hidden-starters', JSON.stringify(hiddenStarters));
};

/* ---------- Data: starter blogs + live server blogs ---------- */
const DEFAULT_CATS = [
  { id: 'technology', name: 'Technology' }, { id: 'lifestyle', name: 'Lifestyle' },
  { id: 'fitness', name: 'Fitness' }, { id: 'travel', name: 'Travel' }
];
// More categories in the blog uploading list, with Other at the end
const UPLOAD_CATS = [
  ...DEFAULT_CATS,
  { id: 'food', name: 'Food & Cooking' }, { id: 'education', name: 'Education' },
  { id: 'business', name: 'Business & Money' }, { id: 'health', name: 'Health' },
  { id: 'sports', name: 'Sports' }, { id: 'entertainment', name: 'Entertainment' },
  { id: 'nature', name: 'Nature' }, { id: 'photography', name: 'Photography' },
  { id: 'other', name: 'Other' }
];
const STARTERS = [
  ["Why slow reading still matters", 1, "Skimming helps you find things. Slow reading helps you understand them.\n\n## One page, one pencil\n\nMark a sentence you disagree with and write a line about why. The margin turns reading into a conversation.\n\nTen focused pages can leave more behind than a hundred rushed ones.", "images/reading.jpg"],
  ["Packing a day bag that works", 3, "Carry water, a charger, a light layer and copies of key documents. Those cover most small surprises.\n\n## Check the forecast\n\nAdjust for rain or sun the night before, not at the door.\n\nAfter each trip, remove whatever you never touched.", "images/travel-bag.jpg"],
  ["The quiet value of a weekly review", 1, "Set aside thirty minutes at the end of the week. List what you finished, what stalled and what can be dropped.\n\n## Choose three\n\nPick three outcomes for next week and put time for them on your calendar.\n\nThe list does not need to be beautiful. It needs to be honest.", "images/planner.jpg"],
  ["Writing code your future self can read", 0, "Clear names do more work than clever tricks. A function called totalPrice needs less explanation than one called calc.\n\n## Comment the why\n\nThe code already shows what happens. Use comments to record why you chose that way.\n\nSmall functions are easier to test, and easier to delete when plans change.", "images/code.jpg"],
  ["A calmer desk in one afternoon", 1, "Clear everything off the desk, then return only what you used this week. The rest can live in a drawer.\n\n## Light and height\n\nPlace the screen so the top sits near eye level and put a lamp to the side to reduce glare.\n\nEnd each day with a two minute reset, so tomorrow begins with space.", "images/desk.jpg"],
  ["Strength training without a gym", 2, "Squats, push-ups, lunges and planks train the whole body with no equipment. Begin with a number of repetitions you can finish with good form.\n\n## Progress slowly\n\nWhen a set feels easy, add a few repetitions, slow the lowering phase or choose a harder variation.\n\nRest days are part of the plan. Stop if you feel sharp pain.", "images/fitness.jpg"],
  ["Where to go when you only have two days", 3, "A short trip rewards restraint. Pick one neighbourhood, stay near it and walk as much as you can.\n\n## Leave room\n\nPlan one thing each morning and keep the afternoon open. A market, a library or a long lunch often becomes the part you remember.\n\nPack light enough that you never need to go back to the room.", "images/weekend.jpg"],
  ["The beginner's guide to a home lab", 0, "An old laptop is enough to start learning how servers work. Install a Linux distribution, connect to it over your home network and treat it as a place where mistakes are cheap.\n\n## Start with one service\n\nHost a simple web page first. You will meet files, permissions, ports and logs, which appear in almost every larger project.\n\nWrite down each command you run. Your notes become the manual you wish you had.", "images/home-lab.jpg"],
  ["AI tools that save a small shop an hour a day", 0, "A small shop does not need a robot. It needs the boring work done faster: writing product descriptions, replying to common customer questions, making a poster for an offer, and turning a rough price list into a clean one.\n\n## Start with one job\n\nPick the task you repeat every day and let AI draft it first. You still check the final result, the same way you check a bill before giving it to a customer.\n\nOne hour saved daily is thirty hours a month. Spend it on customers, not typing.", "images/shop-ai.jpg"],
  ["Phone photos that look expensive: light first", 0, "Most good phone photos are not about the phone. They are about light. Stand near a window, turn off the flash, and tap on the brightest part of the scene so the camera does not blow it out.\n\n## Clean the lens, slow down\n\nA shirt wipe on the lens removes the foggy look instantly. Then take three shots: wide, close, and one detail.\n\nEdit less than you think. A little brightness and straight lines beat heavy filters every time.", "images/phone-photo.jpg"],
  ["A morning routine you will actually keep", 1, "A routine that needs ninety free minutes will die in a week. A routine that needs fifteen can survive for years: water, sunlight, two minutes of movement, and writing the one thing that matters today.\n\n## Make it too easy to skip\n\nKeep the notebook where the chai is made. Put walking shoes where you will trip over them.\n\nThe goal is not a perfect morning. It is a morning that starts on purpose.", "images/morning.jpg"],
  ["Save first: a simple weekly money system", 1, "Most people save what is left after spending, and nothing is ever left. Flip the order: the day money arrives, move a small fixed amount to a separate place first, even if it is tiny.\n\n## The weekly ten minutes\n\nOnce a week, look at three numbers only: what came in, what went out, and what you saved. No guilt, just information.\n\nSmall and automatic beats big and occasional, every single time.", "images/money.jpg"],
  ["Walking is training: the 8,000 step plan", 2, "Walking looks too easy to count as exercise, which is exactly why it works. It is gentle on joints, needs no equipment, and most people can do it daily for years.\n\n## Build it into the day\n\nTen minutes after each meal gets you close to half the target without a single workout session. Add one longer walk on the weekend.\n\nTrack the week, not the day. A weekly average forgives one lazy Sunday.", "images/walking.jpg"],
  ["Sleep is the workout you keep skipping", 2, "Muscles do not grow during the workout. They repair after it, mostly while you sleep. Cutting sleep to train more is like buying bricks and never letting the cement dry.\n\n## The one hour rule\n\nDim the lights and put the phone away one hour before bed. Keep the room cool and dark, and wake up at the same time daily.\n\nBetter sleep improves strength, mood, memory and appetite in one move. No supplement does all four.", "images/sleep.jpg"],
  ["One day in an old city: walk, eat, repeat", 3, "Old cities reward slow feet. Start early at the oldest temple or fort, before the crowd and the heat. Then follow the smell of breakfast, because the best food stalls are never on the main road.\n\n## Ask one local question\n\nAsk a shopkeeper where they eat, not where tourists eat. That one answer is worth a hundred reviews.\n\nEnd the day where the city gathers: a lake, a chowk, a ghat. Watch, do not rush.", "images/old-city.jpg"],
  ["Train journeys: pack smart, travel calm", 3, "A good train journey is decided before you board. One bag you can lift yourself, water, a power bank, a light shawl, and snacks that do not need a plate.\n\n## The window seat kit\n\nKeep documents, phone and money in one small pouch on your body, not in the big bag under the seat.\n\nThen put the phone down for one full hour. Fields, rivers and small stations are the original slow cinema.", "images/train.jpg"]
];
const starterPosts = STARTERS.map(([title, c, body, img], i) => ({
  id: 's' + (i + 1), starter: true, starterKey: slug(title), title, body, img,
  category: DEFAULT_CATS[c].id, author: i % 2 ? 'Demo Writer' : 'Editorial Team',
  deviceId: 'starter', createdAt: Date.UTC(2026, 11, 11 + i), date: `${11 + i} Dec 2026`
}));
let serverPosts = [], serverComments = [], serverCats = [], serverProfiles = [];
let serverStatus = 'connecting'; // connecting | online | offline
let cat = 'all', term = '', trail = [], pillAt, artSeq = 0;

const categories = () => {
  const map = new Map(UPLOAD_CATS.map(c => [c.id, c]));
  serverCats.forEach(c => map.set(c.id, c));
  return [...map.values()];
};
// Home tabs: main 4 + any category that actually has blogs (keeps tabs clean)
const tabCategories = all => categories().filter(c =>
  DEFAULT_CATS.some(d => d.id === c.id) || all.some(p => p.category === c.id));
const catName = p => categories().find(c => c.id === p.category)?.name || p.category || 'General';
const postTime = p => Number(p.createdAt) || Date.parse(p.date || '') || 0;
const allPosts = () => { // latest blog always first
  const seeded = new Set(serverPosts.map(p => p.starterKey).filter(Boolean));
  return [...starterPosts.filter(p => !seeded.has(p.starterKey) && !hiddenStarters.includes(p.id)), ...serverPosts]
    .sort((a, b) => postTime(b) - postTime(a));
};
const allComments = () => [...serverComments].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
const postById = id => allPosts().find(p => String(p.id) === String(id));
const commentsFor = id => allComments().filter(c => String(c.postId) === String(id));
const canEdit = p => adminUnlocked || (p.deviceId && p.deviceId === deviceId);
/* DP: live lookup from server profiles, so a changed DP updates
   beside the writer name on every blog and comment, for everyone */
const profileOf = device => serverProfiles.find(u => String(u.id) === String(device));
const dpOf = item => profileOf(item?.deviceId)?.dp || item?.authorDp ||
  (item?.deviceId === deviceId ? profile.dp : '') || '';
const myDP = () => profile.dp || profileOf(deviceId)?.dp || '';
const defaultAvatarSVG = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="35" r="19" fill="#ffffff"/><path d="M13 100c4-25 19-36 37-36s33 11 37 36z" fill="#ffffff"/></svg>';
const avatarHTML = (dp, cls = '') =>
  `<span class="avatar default ${cls}" aria-hidden="true">${defaultAvatarSVG}${dp ? `<img src="${h(dp)}" alt="" loading="lazy" onerror="this.remove()">` : ''}</span>`;
const mins = p => Math.max(1, Math.ceil(String(p.body || '').split(/\s+/).length / 200)) + ' min read';
const matches = (p, q) => !q || (p.title + ' ' + p.body + ' ' + catName(p) + ' ' + p.author).toLowerCase().includes(q.toLowerCase());
const statusHTML = () => `<span class="status-pill ${serverStatus}"><span class="status-dot"></span>${
  serverStatus === 'online' ? 'Live server connected — new blogs appear for everyone'
  : serverStatus === 'offline' ? 'Server not connected — check Firebase Rules (see README)'
  : 'Connecting to server…'}</span>`;

/* ---------- Firebase ---------- */
const firebaseConfig = {
  apiKey: "AIzaSyD8UTNVsCVRo1s6wj4ut4pRFri-K5scUqA",
  authDomain: "full-stack-blog--website.firebaseapp.com",
  databaseURL: "https://full-stack-blog--website-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "full-stack-blog--website",
  storageBucket: "full-stack-blog--website.firebasestorage.app",
  messagingSenderId: "720349543424",
  appId: "1:720349543424:web:1ecbf8dcd24cb5c91a2ce5"
};
let fb = null, profileSynced = false;
function dataChanged() {
  // Do not wipe what the user is typing when live data arrives
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
  if ($('#search').classList.contains('open')) liveSearch();
  if (!typing && !$('#writePanel').classList.contains('open')) render();
  else { const s = $('.status-pill'); if (s) s.outerHTML = statusHTML(); }
}
try {
  if (window.firebase) {
    firebase.initializeApp(firebaseConfig);
    fb = firebase.database();
    const listen = (path, set) => fb.ref(path).on('value',
      snap => { serverStatus = 'online'; set(Object.entries(snap.val() || {}).map(([id, v]) => ({ id, ...v }))); dataChanged(); },
      () => { serverStatus = 'offline'; dataChanged(); });
    listen('posts', v => serverPosts = v);
    listen('comments', v => serverComments = v);
    listen('categories', v => serverCats = v);
    listen('profiles', v => {
      serverProfiles = v;
      const mine = profileOf(deviceId);
      if (mine && !profile.name) {
        profile = { ...profile, name: mine.name || '', phone: mine.phone || '', email: mine.email || '', dp: mine.dp || '' };
        pendingDP = null; saveLocal();
      } else if (mine?.dp && !profile.dp) {
        profile.dp = mine.dp; saveLocal();
      }
      if (profile.name && !profileSynced) { profileSynced = true; saveProfileToServer(); }
    });
  } else serverStatus = 'offline';
} catch (e) { serverStatus = 'offline'; }
const needServer = () => {
  if (fb && serverStatus === 'online') return true;
  toast('Server not connected. Set Firebase Rules first (steps in README).');
  return false;
};
function saveProfileToServer() {
  if (fb && profile.name) fb.ref('profiles/' + deviceId).set({
    name: profile.name, phone: profile.phone || '', email: profile.email || '',
    dp: profile.dp || '', updatedAt: Date.now()
  }).catch(() => {});
}

/* ---------- Cover art (image, or gradient fallback that never collapses) ---------- */
function art(p) {
  const hue = { technology: 225, lifestyle: 18, fitness: 150, travel: 195, food: 28, education: 255, business: 210, health: 160, sports: 95, entertainment: 320, nature: 130, photography: 275, other: 265 }[p.category] ?? 265;
  const imgSrc = p.img || starterPosts.find(s => s.starterKey === p.starterKey)?.img || '';
  if (imgSrc) return `<span class="art" style="background:linear-gradient(135deg,hsl(${hue} 55% 32%),hsl(${hue} 65% 55%))">
    <span class="art-fallback" aria-hidden="true">${h(initials(p.title))}</span>
    <img src="${h(imgSrc)}" alt="${h(p.title)}" loading="lazy" decoding="async" onerror="this.remove()"></span>`;
  const n = [...String(p.id)].reduce((a, c) => a + c.charCodeAt(0), 0) % 4, g = 'g' + (++artSeq);
  const c = (s, l) => `hsl(${hue} ${s}% ${l}%)`;
  return `<span class="art"><svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c(55, 30)}"/><stop offset="1" stop-color="${c(65, 52)}"/></linearGradient></defs>
    <rect width="400" height="250" fill="url(#${g})"/>
    <circle cx="${80 + n * 75}" cy="${90 + n * 15}" r="${70 + n * 8}" fill="${c(75, 68)}" opacity=".85"/>
    <path d="M0 ${190 - n * 12}Q${110 + n * 40} ${90 + n * 20} 230 180T400 ${140 + n * 15}V250H0Z" fill="${c(55, 38)}" opacity=".9"/>
    <path d="M0 230Q200 ${150 + n * 18} 400 225V250H0Z" fill="${c(60, 82)}"/></svg></span>`;
}
const meta = p => `<span class="meta">${avatarHTML(dpOf(p))}
  <span>${h(p.author || 'Guest')} · ${h(p.date || fmtDate(p.createdAt))} · ${mins(p)} · 💬 ${commentsFor(p.id).length}</span></span>`;

function card(p, i, cls = 'card') {
  const saved = savedIds.includes(String(p.id));
  return `<article class="${cls}" style="animation-delay:${Math.min(i, 6) * 38}ms">
    <a href="#post-${h(p.id)}" aria-label="${h(p.title)}">${art(p)}<span class="cat-chip">${h(catName(p))}</span>${cls === 'lead' ? '<span class="latest-chip">● Latest</span>' : ''}</a>
    <button class="save-btn ${saved ? 'saved' : ''}" data-save="${h(p.id)}" aria-label="${saved ? 'Remove from saved' : 'Save story'}">${saved ? '★' : '☆'}</button>
    <span class="pad"><em>${h(catName(p))}</em>
      <h3><a href="#post-${h(p.id)}">${h(p.title)}</a></h3>
      <span class="ex">${h(String(p.body || '').replace(/## /g, '').slice(0, 120))}…</span>${meta(p)}
    </span></article>`;
}
const del = (type, id) => `<button class="link" data-del="${type}" data-id="${h(id)}">Delete</button>`;
const row = p => `<div class="box row"><a href="#post-${h(p.id)}">${h(p.title)}</a><small>by ${h(p.author || 'Guest')}</small><a href="#write-${h(p.id)}">Edit</a>${del('posts', p.id)}</div>`;
const catOptions = sel => [...categories(), ...(sel && !categories().some(c => c.id === sel) ? [{ id: sel, name: sel }] : [])].map(c => `<option value="${h(c.id)}" ${c.id === sel ? 'selected' : ''}>${h(c.name)}</option>`).join('');
const pageTools = () => `<div class="page-tools">
  <a class="btn ghost btn-small" href="#home">⌂ Home</a>
  <button class="btn ghost btn-small" type="button" data-open-search>⌕ Search stories</button>
  <a class="btn ghost btn-small" href="#write">✎ Upload blog</a>
</div>`;
const empty = (icon, title, msg) => `<div class="empty"><span class="empty-icon" aria-hidden="true">${icon}</span>
  <h2>${title}</h2><p>${msg}</p>
  <div class="empty-actions"><a class="btn" href="#home">⌂ Go to Home</a>
  <a class="btn ghost" href="#write">✎ Upload a blog</a>
  <button class="btn ghost" type="button" data-open-search>⌕ Search</button></div></div>`;

/* ---------- Write form (shared by overlay panel and #write page) ---------- */
let pendingBanner = '';
function writeFormHTML(p = {}) {
  pendingBanner = String(p.img || '').startsWith('data:') ? p.img : '';
  return `<form class="stack" data-form="write" data-id="${h(p.id || '')}">
    <label>Your name (your profile)
      <input name="author" value="${h(profile.name || p.author || '')}" maxlength="80" required placeholder="e.g. Tejas" autocomplete="name"></label>
    <label>Blog title
      <input name="title" value="${h(p.title || '')}" maxlength="180" required placeholder="Give it a clear title"></label>
    <label>Category
      <select name="category" id="categorySelect">${catOptions(p.category || 'technology')}</select></label>
    <label id="customCatWrap" ${p.category === 'other' ? '' : 'hidden'}>Your category name
      <input name="customCategory" maxlength="40" placeholder="e.g. Bikes, Farming, Music..."></label>
    <div class="banner-drop">
      <span><b>Banner image</b> <small>(shows on the blog card, like a poster)</small></span>
      <label class="banner-preview ${p.img ? 'has-img' : ''}" id="bannerPreview">
        ${p.img ? `<img src="${h(p.img)}" alt="">` : ''}
        <span class="banner-hint"><b>🖼 Tap to add banner image</b>Photo from your phone or computer · auto-compressed</span>
        <input class="banner-file" id="bannerFile" type="file" accept="image/*">
      </label>
      <small>Or paste an image link instead:</small>
      <input name="img" type="url" value="${h(String(p.img || '').startsWith('http') ? p.img : '')}" placeholder="https://... (leave empty if you added a banner above)">
    </div>
    <label>Your blog<textarea name="body" rows="11" maxlength="20000" required
      placeholder="Write here. Start a line with ## for a heading. Leave a blank line between paragraphs.">${h(p.body || '')}</textarea></label>
    <p class="server-note">${serverStatus === 'online'
      ? '🌍 Publishing saves this blog on the server — every visitor will see it instantly.'
      : '⚠ Server not connected yet. Set the Firebase Rules (steps in README), then publish.'}</p>
    <button class="btn" type="submit">${p.id ? 'Save changes for everyone' : '🌍 Publish blog for everyone'}</button>
  </form>`;
}

/* ---------- Profile form pieces: DP upload + optional phone/email ---------- */
function dpUploadHTML() {
  if (pendingDP === null) pendingDP = profile.dp || '';
  return `<div class="dp-upload">
    <label class="dp-picker" title="Tap to upload DP">
      ${avatarHTML(pendingDP, 'dp-big')}
      <span class="dp-camera" aria-hidden="true">📷</span>
      <input id="dpFile" type="file" accept="image/*" aria-label="Upload profile DP">
    </label>
    <div>
      <b>Profile DP</b>
      <small>Tap the photo to upload. Everyone will see it beside your name on blogs and comments.</small>
      ${pendingDP ? '<button type="button" class="link" data-remove-dp>Remove DP</button>' : ''}
    </div>
  </div>`;
}
const profileFieldsHTML = () => `
  <label>Your name
    <input name="name" value="${h(profile.name)}" maxlength="80" required placeholder="e.g. Tejas" autocomplete="name"></label>
  <label>Phone number <small>(optional, no verification)</small>
    <input name="phone" type="tel" value="${h(profile.phone)}" maxlength="18" placeholder="e.g. 98765 43210" autocomplete="tel"></label>
  <label>Email <small>(optional, no verification)</small>
    <input name="email" type="email" value="${h(profile.email)}" maxlength="120" placeholder="e.g. tejas@gmail.com" autocomplete="email"></label>
  <p class="settings-note">Phone and email are optional. They are not shown on your blogs.</p>`;

/* ---------- Pages ---------- */
const views = {
  home() {
    const all = allPosts();
    let list = all.filter(p => (cat === 'all' || p.category === cat) && matches(p, term));
    let top = '';
    if (!term && cat === 'all') {
      const writers = new Set(all.map(p => p.author)).size;
      top = `<section class="hero">
        <em>Technology · Lifestyle · Fitness · Travel</em>
        <h1>Stories worth your time.</h1>
        <p>Anyone can upload a blog here — no login, just your name. Published blogs are visible to every visitor, live.</p>
        <form class="hero-search" id="heroForm" role="search">
          <span aria-hidden="true">⌕</span>
          <input name="q" type="search" placeholder="Search stories, topics, writers..." aria-label="Search stories">
          <button class="btn" type="submit">Search</button>
        </form>
        <div class="chips"><span>Trending:</span>
          ${['AI tools', 'Home lab', 'Walking', 'Sleep', 'Train', 'Reading'].map(t => `<button type="button" data-term="${t.toLowerCase()}">${t}</button>`).join('')}
        </div>
        <div class="stats">
          <div><b>${all.length}</b><small>Stories</small></div>
          <div><b>${tabCategories(all).length}</b><small>Categories</small></div>
          <div><b>${writers}</b><small>Writers</small></div>
          <div><b>${serverComments.length}</b><small>Comments</small></div>
        </div>
        ${statusHTML()}
      </section>`;
      if (list.length > 4) {
        top += `<section class="front">${card(list[0], 0, 'lead')}<div class="side"><h2>Next latest</h2>${list.slice(1, 4).map((p, i) => card(p, i + 1, 'mini')).join('')}</div></section>`;
        list = list.slice(4);
      }
    }
    const heading = term
      ? `<div class="section-head"><h2>${list.length} result${list.length === 1 ? '' : 's'} for “${h(term)}”</h2>
         <span><button class="link" data-clear>✕ Clear search</button> <a class="btn ghost btn-small" href="#home" data-clear-link>⌂ Home</a></span></div>`
      : `<div class="section-head"><h2>${cat === 'all' ? 'Latest stories' : h(categories().find(c => c.id === cat)?.name || '') + ' stories'}</h2>
         <span><button class="btn ghost btn-small" type="button" data-open-search>⌕ Search</button>
         <a class="btn btn-small" href="#write">✎ Upload blog</a></span></div>`;
    const tabs = `<div class="tabs"><span class="pill"></span>${[{ id: 'all', name: 'All' }, ...tabCategories(all)].map(c =>
      `<button data-cat="${h(c.id)}" class="${c.id === cat ? 'on' : ''}">${h(c.name)}<small>${c.id === 'all' ? all.length : all.filter(p => p.category === c.id).length}</small></button>`).join('')}</div>`;
    const grid = list.length
      ? `<div class="grid">${list.map((p, i) => card(p, i)).join('')}</div>`
      : empty('⌕', 'No stories found', term ? `Nothing matches “${h(term)}” yet. Try a shorter word, or upload the first blog on this topic.` : 'No stories in this category yet. Be the first to upload one.');
    return top + heading + tabs + grid;
  },

  post(id) {
    const p = postById(id);
    if (!p) return pageTools() + empty('🧭', 'Story not found', 'This blog may have been deleted. Head back Home to keep reading.');
    const cs = commentsFor(id), saved = savedIds.includes(String(id));
    const text = String(p.body || '').split(/\n\n+/).map(t => t.startsWith('## ') ? `<h2>${h(t.slice(3))}</h2>` : `<p>${h(t)}</p>`).join('');
    const rel = allPosts().filter(x => String(x.id) !== String(id))
      .sort((a, b) => (b.category === p.category) - (a.category === p.category)).slice(0, 3);
    return `<article class="post-page">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="#home">⌂ Home</a><span>›</span>
        <a href="#home" data-catlink="${h(p.category)}">${h(catName(p))}</a><span>›</span><span>${h(p.title)}</span></nav>
      <em>${h(catName(p))}</em><h1>${h(p.title)}</h1>${meta(p)}${art(p)}
      <div class="body">${text}</div>
      <div class="article-actions">
        <button class="btn" data-save="${h(id)}">${saved ? '★ Remove from saved' : '☆ Save story'}</button>
        ${canEdit(p) ? `<a class="btn ghost" href="#write-${h(id)}">✎ Edit</a>` : ''}
        <a class="btn ghost" href="#home">⌂ Back to Home</a>
        <button class="btn ghost" type="button" data-open-search>⌕ Search more</button>
      </div>
      <div class="author-box">${avatarHTML(dpOf(p))}
        <div><b>${h(p.author || 'Guest')}</b><p>Writer on Blog Website · ${allPosts().filter(x => x.author === p.author).length} stories</p></div></div>
      <h2>Comments <span class="badge">${cs.length}</span></h2>
      ${cs.map(c => `<div class="box">
          <div class="comment-head">${avatarHTML(dpOf(c))}
          <span><b>${h(c.author)}</b><br><small>${h(fmtDate(c.createdAt))}</small></span></div>
          <p>${h(c.body)}</p>
          ${(adminUnlocked || c.deviceId === deviceId) ? del('comments', c.id) : ''}
        </div>`).join('') || '<p><small>No comments yet. Start the conversation — everyone will see it.</small></p>'}
      <form class="comment-form" data-form="comment" data-id="${h(id)}">
        <div class="row">
          <input name="author" value="${h(profile.name)}" maxlength="80" required placeholder="Your name" aria-label="Your name">
        </div>
        <textarea name="body" maxlength="2000" aria-label="Your comment" placeholder="Write a comment..." required></textarea>
        <button class="btn" type="submit">💬 Post comment for everyone</button>
      </form>
    </article>
    <div class="section-head"><h2>Keep reading</h2><a class="btn ghost btn-small" href="#home">⌂ Home</a></div>
    <div class="grid">${rel.map((x, i) => card(x, i)).join('')}</div>`;
  },

  dash() { // Profile page: name-only profile, my stories
    const mine = allPosts().filter(p => p.deviceId === deviceId);
    if (!profile.name) return pageTools() + `<form class="stack box profile-setup" data-form="profile">
      <h1>Create your profile</h1>
      <p><small>No password, no Google login, no verification. Your name and DP will show on your blogs and comments.</small></p>
      ${dpUploadHTML()}
      ${profileFieldsHTML()}
      <button class="btn" type="submit">Create profile</button>
    </form>`;
    return pageTools() + `<div class="profile-head">${avatarHTML(myDP())}<div><h1>Hello, ${h(profile.name)}</h1>
      <small>${h([profile.phone, profile.email].filter(Boolean).join(' · ') || 'Add phone or email below, only if you want')}</small></div></div>
      <div class="stat-grid">
        <div class="stat-card"><b>${mine.length}</b><small>Your blogs</small></div>
        <div class="stat-card"><b>${serverComments.filter(c => mine.some(p => String(p.id) === String(c.postId))).length}</b><small>Comments received</small></div>
        <div class="stat-card"><b>${savedIds.length}</b><small>Saved stories</small></div>
      </div>
      <p><a class="btn" href="#write">✎ Upload a blog</a> <a class="btn ghost" href="#saved">☆ Saved stories</a></p>
      <form class="stack box profile-edit" data-form="profile">
        <h2>Edit profile</h2>
        ${dpUploadHTML()}
        ${profileFieldsHTML()}
        <button class="btn" type="submit">Save profile for everyone</button>
      </form>
      <h2>Your blogs</h2>
      ${mine.map(p => row(p)).join('') || empty('✎', 'No blogs yet', 'Upload your first blog and it will be visible to every visitor.')}`;
  },
  login: () => views.dash(),
  register: () => views.dash(),

  saved() {
    const list = allPosts().filter(p => savedIds.includes(String(p.id)));
    return pageTools() + `<div class="section-head"><h1>Saved stories</h1><span class="badge">${list.length}</span></div>` +
      (list.length ? `<div class="grid">${list.map((p, i) => card(p, i)).join('')}</div>`
                   : empty('☆', 'Nothing saved yet', 'Tap the ☆ on any story and it will wait for you here.'));
  },

  admin() {
    if (!adminUnlocked) return pageTools() + `<form class="stack box lock-box" data-form="admin-login">
      <span class="lock-icon" aria-hidden="true">🔒</span>
      <h1>Admin panel</h1>
      <p><small>Enter the admin password to manage blogs, comments and categories.</small></p>
      <label>Admin password<input name="pass" type="password" required autocomplete="current-password" placeholder="••••••••••"></label>
      <button class="btn" type="submit">Unlock admin panel</button>
    </form>`;
    const posts = allPosts();
    return pageTools() + `<div class="section-head"><h1>🛡 Admin dashboard</h1>
        <button class="btn ghost btn-small" type="button" data-lock-admin>🔒 Lock</button></div>
      ${statusHTML()}
      <div class="stat-grid">
        <div class="stat-card"><b>${posts.length}</b><small>Blogs (${serverPosts.length} on server)</small></div>
        <div class="stat-card"><b>${serverComments.length}</b><small>Comments</small></div>
        <div class="stat-card"><b>${serverProfiles.length}</b><small>Profiles</small></div>
        <div class="stat-card"><b>${tabCategories(all).length}</b><small>Categories</small></div>
      </div>
      <div class="box">
        <h3>Starter blogs on the server</h3>
        <p><small>Uploads the 16 starter blogs with their cover images into Firebase, so their images show for every visitor even without the images folder.</small></p>
        <button class="btn" type="button" data-seed>⬆ Publish starter blogs to server</button>
      </div>
      <h2>Categories</h2>
      <form class="row" data-form="category"><input name="name" aria-label="New category" placeholder="New category name" required><button class="btn">Add category</button></form><br>
      ${categories().map(c => `<div class="box row"><span>${h(c.name)} <small>(${posts.filter(p => p.category === c.id).length} stories)</small></span>
        ${DEFAULT_CATS.some(d => d.id === c.id) ? '<small>default</small>' : del('categories', c.id)}</div>`).join('')}
      <h2>Profiles</h2>
      ${serverProfiles.map(u => `<div class="box row"><span class="profile-admin">${avatarHTML(u.dp)}<span><b>${h(u.name)}</b>${u.phone || u.email ? `<br><small>${h([u.phone, u.email].filter(Boolean).join(' · '))}</small>` : ''}</span></span><small>${h(fmtDate(u.updatedAt))}</small></div>`).join('') || '<p><small>No profiles on the server yet.</small></p>'}
      <h2>All blogs</h2>${posts.map(p => row(p)).join('')}
      <h2>All comments</h2>
      ${allComments().map(c => `<div class="box row"><span><b>${h(c.author)}:</b> ${h(c.body)}</span>${del('comments', c.id)}</div>`).join('') || '<p><small>No comments yet.</small></p>'}`;
  }
};

function profileMenuHTML() {
  const name = profile.name;
  return `<div class="dropdown-head">${avatarHTML(myDP())}
      <div><b>${name ? h(name) : 'Welcome'}</b><small>${name ? 'Your profile is ready' : 'Create a profile with just your name'}</small></div></div>
    <a href="#dash">◉ ${name ? 'My profile' : 'Create profile'}</a>
    <a href="#write">✎ Upload a blog</a>
    <a href="#saved" id="savedLink">☆ Saved stories <span class="badge">${savedIds.length}</span></a>
    <a href="#admin">🛡 Admin panel</a>
    <button type="button" data-open-settings>⚙ Settings</button>
    ${adminUnlocked ? '<button type="button" data-lock-admin>🔒 Lock admin</button>' : ''}`;
}

function render(animate) {
  const raw = location.hash.slice(1);
  let name = raw || 'home', id = '';
  if (raw.startsWith('post-')) { name = 'post'; id = raw.slice(5); }
  if (raw.startsWith('write-')) { name = 'write'; id = raw.slice(6); }
  if (raw === 'write') name = 'write';
  if (!views[name] && name !== 'write') name = 'home';
  const app = $('#app');
  $('#profileBtn').innerHTML = `${avatarHTML(myDP(), 'profile-avatar')}<span id="profileLabel">${profile.name ? h(profile.name.split(' ')[0]) : 'Profile'}</span><span aria-hidden="true">▾</span>`;
  $('#profileMenu').innerHTML = profileMenuHTML();
  $('#bottomProfile').href = '#dash';
  $('#bottomProfile').innerHTML = `${avatarHTML(myDP(), 'bottom-dp')}<small id="bottomProfileLabel">${profile.name ? 'Profile' : 'Join'}</small>`;
  const badge = $('#savedBadge');
  badge.textContent = savedIds.length;
  badge.hidden = !savedIds.length;
  const topBadge = $('#savedCount');
  if (topBadge) { topBadge.textContent = savedIds.length; topBadge.hidden = !savedIds.length; }
  $$('[data-nav]').forEach(a => a.classList.toggle('active',
    a.dataset.nav === name || (a.dataset.nav === 'dash' && ['dash', 'login', 'register', 'admin'].includes(name))));
  app.innerHTML = name === 'write' ? views.home() : views[name](id);
  if (animate) {
    const back = trail.at(-2) === location.hash;
    back ? trail.pop() : trail.push(location.hash);
    app.className = ''; void app.offsetWidth; app.className = back ? 'in back' : 'in'; scrollTo(0, 0);
  }
  if (name === 'write') setTimeout(() => openWrite(null, id), 60);
  const on = $('.tabs .on'), pill = $('.pill');
  if (on && pill) {
    if (pillAt) Object.assign(pill.style, pillAt);
    void pill.offsetWidth;
    pillAt = { transform: `translateX(${on.offsetLeft - 4}px)`, width: on.offsetWidth + 'px' };
    Object.assign(pill.style, pillAt);
  }
}

function fly(from) { // star flies to Saved button, not Profile
  const targets = $$('[data-nav="saved"]');
  const target = targets.find(el => el.getBoundingClientRect().width > 0 &&
    getComputedStyle(el).display !== 'none' && el.offsetParent !== null) || targets[0];
  if (!target || motionReduced()) return;
  const a = from.getBoundingClientRect(), b = target.getBoundingClientRect(), dot = document.createElement('span');
  dot.className = 'badge'; dot.textContent = '★';
  dot.style.cssText = `position:fixed;z-index:60;left:${a.left}px;top:${a.top}px`;
  document.body.append(dot);
  dot.animate?.([{ transform: 'none' }, { transform: `translate(${b.left - a.left}px,${b.top - a.top}px) scale(.4)` }],
    { duration: 620, easing: 'cubic-bezier(.22,1,.36,1)' }).finished.then(() => dot.remove());
}

/* ---------- One morph animation for Search / Profile / Settings / Write ----------
   From the reference video: the tapped pill stretches wide, then the
   frosted-glass panel grows downward, content fades up inside the blur. */
function morphIn(overlay, panel, fromEl, inner = []) {
  overlay.classList.add('open');
  requestAnimationFrame(() => overlay.classList.add('show'));
  if (motionReduced()) return;
  const b = panel.getBoundingClientRect(), a = fromEl?.getBoundingClientRect();
  const dx = a ? (a.left + a.width / 2) - (b.left + b.width / 2) : 0;
  const dy = a ? a.top - b.top : -18;
  const sx = a ? Math.min(1, Math.max(.22, a.width / b.width)) : .55;
  const sy = a ? Math.min(1, Math.max(.09, a.height / b.height)) : .12;
  panel.animate([
    { transform: `translate3d(${dx}px,${dy}px,0) scale(${sx},${sy})`, borderRadius: '99px', opacity: .75 },
    { transform: `translate3d(${dx * .18}px,${dy * .12}px,0) scale(1,${Math.max(sy, .18)})`, borderRadius: '38px', opacity: 1, offset: .42 },
    { transform: 'translate3d(0,0,0) scale(1,1)', borderRadius: '30px', opacity: 1 }
  ], { duration: 520, easing: 'cubic-bezier(.22,1,.36,1)' });
  inner.forEach(([sel, delay]) => {
    const el = typeof sel === 'string' ? panel.querySelector(sel) : sel;
    el?.animate([{ opacity: 0, transform: 'translate3d(0,16px,0)' }, { opacity: 1, transform: 'none' }],
      { duration: 360, delay, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
  });
}
function morphOut(overlay, panel, done) {
  if (!overlay.classList.contains('open')) return;
  overlay.classList.remove('show');
  if (motionReduced()) { overlay.classList.remove('open'); done?.(); return; }
  panel.animate([
    { transform: 'translate3d(0,0,0) scale(1,1)', borderRadius: '30px', opacity: 1 },
    { transform: 'translate3d(0,-14px,0) scale(.72,.14)', borderRadius: '99px', opacity: .7, offset: .72 },
    { transform: 'translate3d(0,-24px,0) scale(.45,.1)', borderRadius: '99px', opacity: 0 }
  ], { duration: 320, easing: 'cubic-bezier(.32,.72,0,1)' })
    .finished.finally(() => { overlay.classList.remove('open'); done?.(); });
}
const stagger = (panel, selector, start = 70) =>
  [...panel.querySelectorAll(selector)].slice(0, 9).map((el, i) => [el, start + i * 34]);

/* Search */
function liveSearch() {
  const q = $('#q').value.trim(), box = $('#liveResults');
  const list = allPosts().filter(p => matches(p, q));
  if (!q) { box.innerHTML = `<p class="live-empty">${allPosts().length} stories to explore. Start typing, or tap a trending topic above.</p>`; return; }
  box.innerHTML = list.length
    ? `<small>${list.length} result${list.length === 1 ? '' : 's'}</small>` + list.slice(0, 6).map(p =>
        `<a class="live-item" href="#post-${h(p.id)}" data-live>${art(p)}<span><b>${h(p.title)}</b><small>${h(catName(p))} · ${h(p.author)} · ${mins(p)}</small></span></a>`).join('')
    : `<div class="live-empty">No stories match “${h(q)}”.<br><button class="link" type="button" data-clear-live>Clear search</button></div>`;
}
function openSearch(fromEl) {
  closeProfile(); closeSettings();
  const s = $('#search'), form = $('#searchForm');
  $('#q').value = term;
  liveSearch();
  morphIn(s, form, fromEl, [['.search-row', 40], ['.search-head', 150], ['.chips', 320], ['#liveResults', 400], ['.search-hint', 480]]);
  if (!motionReduced()) $('.search-icon')?.animate(
    [{ transform: 'translate3d(-12px,0,0) scale(1.3)' }, { transform: 'none' }],
    { duration: 580, delay: 70, easing: 'cubic-bezier(.34,1.3,.64,1)', fill: 'backwards' });
  setTimeout(() => { $('#q').focus(); $('#q').select(); }, motionReduced() ? 60 : 400);
}
const closeSearch = () => morphOut($('#search'), $('#searchForm'));
function runSearch(q) {
  term = q.trim(); cat = 'all'; closeSearch();
  if (location.hash === '#home' || !location.hash) render(); else location.hash = 'home';
}

/* Profile */
function openProfile(fromEl) {
  closeSearch(); closeSettings();
  const panel = $('#profileMenu');
  panel.innerHTML = profileMenuHTML();
  $('#profileBtn').setAttribute('aria-expanded', 'true');
  morphIn($('#profilePanel'), panel, fromEl || $('#profileBtn'), stagger(panel, 'a,button'));
}
function closeProfile() {
  $('#profileBtn').setAttribute('aria-expanded', 'false');
  morphOut($('#profilePanel'), $('#profileMenu'));
}
const toggleProfile = fromEl =>
  $('#profilePanel').classList.contains('open') ? closeProfile() : openProfile(fromEl);

/* Settings */
function openSettings(fromEl) {
  closeProfile(); closeSearch();
  const panel = $('.settings-panel');
  morphIn($('#settings'), panel, fromEl, stagger(panel, '.search-head,h3,.theme-grid,.snow-setting,.segmented,.settings-note', 120));
  setTimeout(() => $('[data-close-settings]')?.focus(), motionReduced() ? 60 : 420);
}
const closeSettings = () => morphOut($('#settings'), $('.settings-panel'));

/* Write / upload blog */
function openWrite(fromEl, editId = '') {
  closeProfile(); closeSearch(); closeSettings();
  const p = editId ? postById(editId) : null;
  if (editId && (!p || !canEdit(p))) { toast('You can edit only your own blogs'); return; }
  $('#writeTitle').textContent = p ? '✎ Edit blog' : '✎ Upload a blog';
  $('#writeBox').innerHTML = writeFormHTML(p || {});
  const panel = $('.write-card');
  morphIn($('#writePanel'), panel, fromEl, stagger(panel, '.search-head,label,.banner-drop,.server-note,.btn', 110));
  setTimeout(() => $('#writeBox input[name="title"]')?.focus(), motionReduced() ? 60 : 430);
}
function closeWrite() {
  morphOut($('#writePanel'), $('.write-card'), () => {
    if (location.hash.startsWith('#write')) history.replaceState(null, '', '#home');
  });
}

/* ---------- Banner image: compress to a small JPEG data URL ---------- */
function imageToDataURL(source) { // File or Blob
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(source), img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const make = (maxW, quality) => {
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/jpeg', quality);
      };
      let out = make(1050, .76);
      if (out.length > 700000) out = make(850, .66);
      if (out.length > 700000) out = make(680, .56);
      resolve(out);
    };
    img.onerror = reject;
    img.src = url;
  });
}
/* DP image: square crop + compress, saved in database like banners */
function dpToDataURL(source) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(source), img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 320;
      canvas.getContext('2d').drawImage(
        img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 320, 320);
      let out = canvas.toDataURL('image/jpeg', .84);
      if (out.length > 180000) out = canvas.toDataURL('image/jpeg', .68);
      resolve(out);
    };
    img.onerror = reject;
    img.src = url;
  });
}
document.addEventListener('change', async e => {
  if (e.target.id === 'categorySelect') {
    const wrap = $('#customCatWrap');
    if (wrap) {
      wrap.hidden = e.target.value !== 'other';
      if (!wrap.hidden) wrap.querySelector('input')?.focus();
    }
    return;
  }
  if (e.target.id === 'dpFile' && e.target.files?.[0]) {
    const file = e.target.files[0];
    if (!file.type.startsWith('image/')) return toast('Please choose an image file');
    toast('Preparing DP…');
    try {
      pendingDP = await dpToDataURL(file);
      const picker = e.target.closest('.dp-picker');
      picker.querySelector('.avatar').outerHTML = avatarHTML(pendingDP, 'dp-big');
      const box = e.target.closest('.dp-upload');
      if (box && !box.querySelector('[data-remove-dp]'))
        box.querySelector('div').insertAdjacentHTML('beforeend',
          '<button type="button" class="link" data-remove-dp>Remove DP</button>');
      toast('DP ready 📷 Now tap Save profile');
    } catch { toast('Could not read that image'); }
    return;
  }
  if (e.target.id !== 'bannerFile' || !e.target.files?.[0]) return;
  const file = e.target.files[0];
  if (!file.type.startsWith('image/')) return toast('Please choose an image file');
  toast('Preparing banner image…');
  try {
    pendingBanner = await imageToDataURL(file);
    const box = $('#bannerPreview');
    box.classList.add('has-img');
    box.querySelector('img')?.remove();
    box.insertAdjacentHTML('afterbegin', `<img src="${pendingBanner}" alt="">`);
    box.querySelector('.banner-hint').innerHTML = '<b>✓ Banner added</b>Tap to change';
    const link = $('#writeBox input[name="img"]'); if (link) link.value = '';
    toast('Banner image ready 🖼');
  } catch { toast('Could not read that image'); }
});

/* ---------- Clicks ---------- */
document.addEventListener('click', e => {
  const writeLink = e.target.closest('a[href^="#write"]');
  if (writeLink) {
    e.preventDefault();
    openWrite(writeLink, writeLink.getAttribute('href').slice(7).replace(/^-/, ''));
    return;
  }
  if (e.target.closest('#profileBtn')) return toggleProfile(e.target.closest('#profileBtn'));
  if (e.target.closest('#settingsBtn') || e.target.closest('[data-open-settings]'))
    return openSettings(e.target.closest('#settingsBtn,[data-open-settings]'));
  if (e.target.closest('[data-close-settings]')) return closeSettings();
  if (e.target.closest('[data-close-write]')) return closeWrite();
  if (e.target.closest('#snowToggle')) {
    settings.snow = !settings.snow;
    applySettings();
    return toast(settings.snow ? 'Snow effect on ❄' : 'Snow effect off');
  }
  if (e.target.closest('[data-remove-dp]')) {
    pendingDP = '';
    const box = e.target.closest('.dp-upload');
    box.querySelector('.avatar').outerHTML = avatarHTML('', 'dp-big');
    e.target.closest('[data-remove-dp]').remove();
    return toast('DP removed. Tap Save profile to confirm');
  }
  const themeOpt = e.target.closest('[data-theme-option]');
  if (themeOpt) return setTheme(themeOpt.dataset.themeOption);
  const motionOpt = e.target.closest('[data-motion-option]');
  if (motionOpt) { settings.motion = motionOpt.dataset.motionOption; applySettings(); return toast(settings.motion === 'premium' ? 'Animation: Premium smooth ✨' : 'Animation: Reduced'); }
  const sizeOpt = e.target.closest('[data-textsize-option]');
  if (sizeOpt) { settings.textSize = sizeOpt.dataset.textsizeOption; applySettings(); return toast('Reading text: ' + settings.textSize); }
  if (e.target.closest('[data-reset-demo]')) {
    if (confirm('Reset your profile name and saved stories in this browser?')) {
      profile = { name: '', phone: '', email: '', dp: '' }; pendingDP = ''; savedIds = []; saveLocal(); closeSettings(); render(); toast('Local data reset');
    }
    return;
  }
  if (e.target.closest('[data-lock-admin]')) {
    adminUnlocked = false; sessionStorage.removeItem('blog-admin');
    closeProfile(); render(); return toast('Admin locked 🔒');
  }
  if (e.target.closest('[data-seed]')) return seedStarters(e.target.closest('[data-seed]'));
  if (e.target.closest('#profilePanel a')) closeProfile();
  const openBtn = e.target.closest('[data-open-search]');
  if (openBtn) return openSearch(openBtn);
  if (e.target.closest('[data-close-search]') || e.target.closest('[data-live]')) return closeSearch();
  const chip = e.target.closest('[data-term]');
  if (chip) return runSearch(chip.dataset.term);
  const catLink = e.target.closest('[data-catlink]');
  if (catLink) { cat = catLink.dataset.catlink; term = ''; if (location.hash === '#home') render(); return; }
  if (e.target.closest('[data-clear-link]')) { term = ''; cat = 'all'; return; }

  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.cat !== undefined && b.closest('.tabs')) { cat = d.cat; render(); }
  if ('clear' in d) { term = ''; cat = 'all'; render(); }
  if ('clearLive' in d) { $('#q').value = ''; liveSearch(); $('#q').focus(); }
  if (b.id === 'clearQ') { $('#q').value = ''; liveSearch(); $('#q').focus(); }
  if (d.save) {
    const id = String(d.save), had = savedIds.includes(id);
    if (!had) fly(b);
    had ? savedIds.splice(savedIds.indexOf(id), 1) : savedIds.push(id);
    saveLocal(); render(); toast(had ? 'Removed from saved' : 'Saved ★');
  }
  if (d.del) confirmDelete(d.del, d.id);
});
$('#no').onclick = () => $('#sheet').close();
[['search', closeSearch], ['settings', closeSettings], ['profilePanel', closeProfile], ['writePanel', closeWrite]]
  .forEach(([id, close]) => $('#' + id).addEventListener('click', e => { if (e.target.id === id) close(); }));
document.addEventListener('input', e => { if (e.target.id === 'q') liveSearch(); });
addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
  if (e.key === 'Escape') { closeSearch(); closeSettings(); closeProfile(); closeWrite(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    $('#search').classList.contains('open') ? closeSearch() : openSearch();
  }
  if (e.key === '/' && !typing) { e.preventDefault(); openSearch(); }
});

/* ---------- Delete (server, so it disappears for everyone) ---------- */
function confirmDelete(type, id) {
  $('#sheet').showModal();
  $('#yes').onclick = async () => {
    $('#sheet').close();
    const p = type === 'posts' ? postById(id) : null;
    if (p?.starter) { // local starter copy: hide here, seed to server to manage for everyone
      hiddenStarters.push(String(id)); saveLocal(); render();
      return toast('Hidden on this device. Publish starters to server to delete for everyone.');
    }
    if (!needServer()) return;
    try {
      await fb.ref(type + '/' + id).remove();
      if (type === 'posts') { // also remove its comments
        const snap = await fb.ref('comments').orderByChild('postId').equalTo(String(id)).once('value');
        await Promise.all(Object.keys(snap.val() || {}).map(k => fb.ref('comments/' + k).remove()));
      }
      toast('Deleted for everyone');
    } catch { toast('Delete failed — check Firebase Rules'); }
  };
}

/* ---------- Admin: publish starter blogs + images to the server ---------- */
async function seedStarters(btn) {
  if (!needServer()) return;
  btn.disabled = true;
  let done = 0, skipped = 0;
  for (const p of starterPosts) {
    const existing = serverPosts.find(x => x.starterKey === p.starterKey);
    if (existing?.img) { skipped++; continue; }
    let img = '';
    try { // turn the local cover file into a data URL stored on the server
      const res = await fetch(p.img);
      if (res.ok) img = await imageToDataURL(await res.blob());
    } catch { /* image folder missing: publish without image, gradient shows */ }
    if (!img) { skipped++; continue; }
    if (existing) await fb.ref('posts/' + existing.id).update({ img });
    else await fb.ref('posts').push({
      title: p.title, body: p.body, category: p.category, author: p.author, img,
      deviceId: 'starter', starterKey: p.starterKey, createdAt: p.createdAt, date: p.date
    });
    btn.textContent = `Publishing… ${++done} done`;
  }
  btn.disabled = false;
  btn.textContent = '⬆ Publish starter blogs to server';
  toast(done ? `${done} starter blogs published with images 🌍` : 'Starter blogs are already on the server');
}

/* ---------- Forms ---------- */
const ADMIN_HASH = '0063fb3ba871b2d0ab96579bf94df5a8568fe6d05af49681a6cf6249cf942699';
async function sha256Hex(text) {
  if (!crypto?.subtle) return null;
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, type = f.dataset.form;
  if (f.id === 'searchForm' || f.id === 'heroForm') return runSearch(new FormData(f).get('q') || '');
  const v = Object.fromEntries([...new FormData(f)].map(([k, x]) => [k, String(x).trim()]));

  if (type === 'admin-login') {
    const hash = await sha256Hex(v.pass);
    const ok = hash ? hash === ADMIN_HASH : btoa(v.pass) === 'SGF6aXFzaTMwMzRC';
    if (!ok) return toast('Wrong admin password');
    adminUnlocked = true; sessionStorage.setItem('blog-admin', '1');
    render(); return toast('Welcome, Admin 🛡');
  }
  if (type === 'profile') {
    if (!v.name) return toast('Write your name');
    profile = {
      ...profile, name: v.name, phone: v.phone || '', email: v.email || '',
      dp: pendingDP === null ? (profile.dp || '') : pendingDP
    };
    pendingDP = profile.dp;
    saveLocal(); saveProfileToServer();
    render();
    return toast(profile.dp ? 'Profile saved. DP visible to everyone 📷' : 'Profile saved: ' + v.name);
  }
  if (type === 'comment') {
    if (!v.author || !v.body) return toast('Write your name and comment');
    if (!needServer()) return;
    profile.name = v.author; saveLocal(); saveProfileToServer();
    try {
      await fb.ref('comments').push({
        postId: String(f.dataset.id), author: v.author, body: v.body,
        authorDp: profile.dp || '', deviceId, createdAt: Date.now()
      });
      f.querySelector('textarea').value = '';
      toast('Comment posted for everyone 💬');
    } catch { toast('Comment failed — check Firebase Rules'); }
    return;
  }
  if (type === 'category') {
    if (!adminUnlocked || !needServer()) return;
    try {
      await fb.ref('categories/' + slug(v.name)).set({ name: v.name });
      toast('Category added for everyone');
    } catch { toast('Could not add category'); }
    return;
  }
  if (type === 'write') {
    if (!v.author || !v.title || !v.body) return toast('Fill name, title and blog');
    if (!needServer()) return;
    profile.name = v.author; saveLocal(); saveProfileToServer();
    const img = pendingBanner || (/^https?:\/\//i.test(v.img) ? v.img : '');
    let category = v.category;
    if (category === 'other' && v.customCategory) {
      category = slug(v.customCategory);
      fb.ref('categories/' + category).set({ name: v.customCategory }).catch(() => {});
    }
    const existing = f.dataset.id ? postById(f.dataset.id) : null;
    const mine = !existing || existing.deviceId === deviceId;
    const data = {
      title: v.title, body: v.body, category, author: v.author, img,
      authorDp: mine ? (profile.dp || '') : (existing.authorDp || dpOf(existing)),
      deviceId: existing?.deviceId || deviceId, date: fmtDate(Date.now())
    };
    const btn = f.querySelector('button[type="submit"]');
    btn.disabled = true; btn.textContent = 'Publishing…';
    try {
      let id = f.dataset.id;
      if (id && !String(id).startsWith('s')) {
        await fb.ref('posts/' + id).update(data);
        toast('Blog updated for everyone ✨');
      } else {
        const ref = await fb.ref('posts').push({ ...data, createdAt: Date.now() });
        id = ref.key;
        toast('Blog published — visible to everyone 🌍');
      }
      pendingBanner = '';
      closeWrite();
      location.hash = 'post-' + id;
    } catch {
      btn.disabled = false; btn.textContent = '🌍 Publish blog for everyone';
      toast('Publish failed — check Firebase Rules');
    }
  }
});

/* ---------- Reading progress + routing ---------- */
const progress = () => $('#progress').style.transform =
  'scaleX(' + (location.hash.startsWith('#post') ? Math.min(1, scrollY / (document.body.scrollHeight - innerHeight || 1)) : 0) + ')';
let progressTicking = false;
addEventListener('scroll', () => {
  if (progressTicking) return;
  progressTicking = true;
  requestAnimationFrame(() => { progress(); progressTicking = false; });
}, { passive: true });
addEventListener('hashchange', () => { progress(); render(true); });

applySettings();
trail = [location.hash];
render(true);
