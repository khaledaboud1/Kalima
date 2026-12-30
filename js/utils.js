/* =========================================================
   أدوات مساعدة + أيقونات + مؤثرات صوتية
   ========================================================= */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function esc(str) {
  return String(str == null ? '' : str).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function sample(arr, n) { return shuffle(arr).slice(0, n); }

function dayKey(d = new Date()) {
  const x = d instanceof Date ? d : new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

function shiftDay(key, delta) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  return dayKey(dt);
}

function daysBetween(a, b) {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((new Date(y2, m2 - 1, d2) - new Date(y1, m1 - 1, d1)) / 86400000);
}

function fmtTime(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

/* صيغ العدد العربية: ١ كلمة، كلمتان، ٣ كلمات، ١١ كلمة */
function arPlural(n, forms) {
  const v = Math.abs(Number(n) || 0);
  if (v === 1) return forms.one;
  if (v === 2) return forms.two;
  if (v >= 3 && v <= 10) return `${v} ${forms.few}`;
  return `${v} ${forms.many}`;
}

function wordLabel(n) {
  return arPlural(n, { one: 'كلمة واحدة', two: 'كلمتان', few: 'كلمات', many: 'كلمة' });
}

function stageLabel(n) {
  return arPlural(n, { one: 'مرحلة واحدة', two: 'مرحلتان', few: 'مراحل', many: 'مرحلة' });
}

function unitLabel(n) {
  return arPlural(n, { one: 'وحدة واحدة', two: 'وحدتان', few: 'وحدات', many: 'وحدة' });
}

function unitLabelAfter(n) {
  const v = Math.abs(Number(n) || 0);
  if (v === 2) return 'وحدتين';
  return unitLabel(n);
}

function circleLabel(n) {
  return arPlural(n, { one: 'دائرة واحدة', two: 'دائرتان', few: 'دوائر', many: 'دائرة' });
}

function pageLabel(n) {
  return arPlural(n, { one: 'صفحة واحدة', two: 'صفحتان', few: 'صفحات', many: 'صفحة' });
}

function dayLabel(n, after) {
  const v = Math.abs(Number(n) || 0);
  if (v === 1) return 'يوم واحد';
  if (v === 2) return after ? 'يومين' : 'يومان';
  if (v >= 3 && v <= 10) return `${v} أيام`;
  return `${v} يومًا`;
}

function hourLabel(n, after) {
  const v = Math.abs(Number(n) || 0);
  if (v === 1) return 'ساعة واحدة';
  if (v === 2) return after ? 'ساعتين' : 'ساعتان';
  if (v >= 3 && v <= 10) return `${v} ساعات`;
  return `${v} ساعة`;
}

/* كلمة وصفية بعد رقم كبير: ٣ ← كلمات، ٢ ← كلمتان */
function countTail(n, forms) {
  const v = Math.abs(Number(n) || 0);
  if (v === 2) return forms.two || forms.one;
  if (v >= 3 && v <= 10) return forms.few || forms.one;
  if (v >= 11) return forms.many || forms.one;
  return forms.one;
}

function streakTitle(n) {
  const v = Math.abs(Number(n) || 0);
  if (!v) return 'لا سلسلة بعد';
  if (v === 1) return 'يوم واحد متتالي';
  if (v === 2) return 'يومان متتاليان';
  return `${dayLabel(v)} متتالية`;
}

function streakTail(n) {
  if (!n) return 'سلسلة';
  return countTail(n, { one: 'يوم متتالٍ', two: 'يومان متتاليان', few: 'أيام متتالية', many: 'يومًا متتالية' });
}

/* ---------------- Lucide icons ---------------- */
const ICON_NAMES = {
  logo: 'book-open', home: 'house', quest: 'flag', league: 'chart-no-axes-column-increasing',
  shop: 'shopping-bag', profile: 'user-round', heart: 'heart', flame: 'flame', gem: 'gem',
  star: 'star', lock: 'lock-keyhole', check: 'check', x: 'x', volume: 'volume-2', bolt: 'zap',
  trophy: 'trophy', book: 'book-open', clock: 'clock-3', target: 'target', medal: 'medal',
  gift: 'gift', snow: 'snowflake', crown: 'crown', shield: 'shield', chest: 'box',
  sparkle: 'sparkles', chevron: 'chevron-right', arrowLeft: 'arrow-left', plus: 'plus',
  edit: 'pencil', inf: 'infinity', image: 'image', video: 'video', text: 'align-left',
  key: 'key-round', trash: 'trash-2', upload: 'upload', wand: 'wand-sparkles', play: 'play',
  heartBroken: 'heart-crack', search: 'search', more: 'ellipsis', external: 'external-link', mic: 'mic',
  bell: 'bell', sliders: 'sliders-horizontal',
};

function icon(name, cls = '') {
  queueIconRender();
  const iconName = ICON_NAMES[name] || 'circle-help';
  return `<i class="icon ${esc(cls)}" data-lucide="${iconName}" aria-hidden="true"></i>`;
}

function renderIcons(root = document) {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons({ attrs: { 'stroke-width': 1.8 } });
    document.querySelectorAll('svg[data-lucide]').forEach(svg => svg.removeAttribute('data-lucide'));
  }
}

let iconRenderQueued = false;
function queueIconRender() {
  if (iconRenderQueued) return;
  iconRenderQueued = true;
  requestAnimationFrame(() => {
    iconRenderQueued = false;
    renderIcons();
  });
}

function ltr(text) { return `<span>&#8206;${text}</span>`; }

/* ---------------- الصوت ---------------- */
const Sfx = {
  ctx: null,
  get enabled() {
    try { return !(typeof Store !== 'undefined' && Store.s && Store.s.snd === false); }
    catch (e) { return true; }
  },
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { this.ctx = new AC(); } catch (e) { this.ctx = null; }
  },
  tone(freq, dur, type = 'sine', gain = 0.05, delay = 0) {
    if (!this.enabled) return;
    this.init();
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  },
  correct() { this.tone(659, 0.11, 'sine', 0.06); this.tone(988, 0.16, 'sine', 0.05, 0.09); },
  wrong() { this.tone(196, 0.16, 'square', 0.035); this.tone(155, 0.22, 'square', 0.035, 0.1); },
  tap() { this.tone(520, 0.05, 'sine', 0.025); },
  complete() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.05, i * 0.1)); },
  heartLoss() { this.tone(330, 0.12, 'sawtooth', 0.03); },
};

function vibrate(ms) {
  if (navigator.vibrate && Store.s && Store.s.haptics !== false) {
    try { navigator.vibrate(ms); } catch (e) {}
  }
}

/* ---------------- النطق ---------------- */
let _voices = [];
function loadVoices() {
  if (!('speechSynthesis' in window)) return;
  _voices = window.speechSynthesis.getVoices() || [];
}
if ('speechSynthesis' in window) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

function speakLocal(text, rate = 0.95) {
  if (window.KalimaAndroid && typeof window.KalimaAndroid.speak === 'function') {
    try { return window.KalimaAndroid.speak(String(text || ''), rate); } catch (e) { return false; }
  }
  if (!('speechSynthesis' in window)) return false;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(String(text || ''));
    u.lang = 'en-US';
    u.rate = rate;
    u.pitch = 1.05;
    if (!_voices.length) loadVoices();
    const v = _voices.find(v => /^en[-_](US|GB|AU)/i.test(v.lang)) || _voices.find(v => /^en/i.test(v.lang));
    if (v) u.voice = v;
    window.speechSynthesis.speak(u);
    return true;
  } catch (e) { return false; }
}

/* ---------------- صوت رفيق ---------------- */
const BUDDY_VOICES = [
  { id: 'calm', label: 'هادئ', desc: 'صوت رفيق الافتراضي المتوازن', rate: 0.96, pitch: 1.0 },
  { id: 'cheer', label: 'مرح', desc: 'أسرع وأكثر حيوية', rate: 1.08, pitch: 1.28 },
  { id: 'deep', label: 'عميق', desc: 'أبطأ وأكثر دفئًا', rate: 0.9, pitch: 0.78 },
  { id: 'quick', label: 'سريع', desc: 'خفيف وسريع الكلام', rate: 1.2, pitch: 1.1 },
];

function buddyVoiceProfile(id) {
  if (id === 'off') return null;
  return BUDDY_VOICES.find(v => v.id === id) || BUDDY_VOICES[0];
}

function buddyVoice() {
  const id = (typeof Store !== 'undefined' && Store.s && Store.s.buddyVoice) || 'calm';
  return buddyVoiceProfile(id);
}

function buddyVoiceLabel(id) {
  const profile = buddyVoiceProfile(id);
  return profile ? `صوت ${profile.label} · ${profile.desc}` : 'بدون صوت · رفيق يكتب كلامه فقط';
}

/* نطق عربي قصير لرفيق عبر TTS الجهاز (أندرويد) أو المتصفح */
function speakBuddy(text, opts = {}) {
  const profile = opts.profile || buddyVoice();
  if (!profile) return false;
  const clean = String(text == null ? '' : text).replace(/\s+/g, ' ').trim().slice(0, 420);
  if (!clean) return false;
  /* لا نتكلم فوق نطق كلمة إنجليزية يُشغَّل الآن */
  if (typeof Fish !== 'undefined' && Fish._audio) return false;

  if (window.KalimaAndroid && typeof window.KalimaAndroid.speakText === 'function') {
    try {
      if (window.KalimaAndroid.speakText(clean, profile.rate, profile.pitch, 'ar')) return true;
    } catch (e) { /* نجرب المتصفح */ }
  }
  if (!('speechSynthesis' in window)) return false;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = 'ar-SA';
    u.rate = clamp(profile.rate, 0.5, 1.8);
    u.pitch = clamp(profile.pitch, 0.5, 2);
    if (!_voices.length) loadVoices();
    const v = _voices.find(v => /^ar([-_]|$)/i.test(v.lang));
    if (v) u.voice = v;
    window.speechSynthesis.speak(u);
    return true;
  } catch (e) { return false; }
}

function stopBuddyVoice() {
  try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) {}
  try { if (window.KalimaAndroid && typeof window.KalimaAndroid.stopSpeaking === 'function') window.KalimaAndroid.stopSpeaking(); } catch (e) {}
}

/* ---------------- توست ---------------- */
let toastTimer = null;
function toast(msg, ms = 2000) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

/* ---------------- كونفيتي ---------------- */
function confetti(duration = 1700) {
  const canvas = $('#confetti');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const W = window.innerWidth, H = window.innerHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const colors = ['#B4522F', '#3E7D5B', '#DFA32B', '#AF2F45', '#6E4B63', '#E8C98A'];
  const n = 110;
  const parts = Array.from({ length: n }, () => ({
    x: W / 2 + (Math.random() - 0.5) * W * 0.7,
    y: H * 0.35 + (Math.random() - 0.5) * 100,
    vx: (Math.random() - 0.5) * 9,
    vy: -Math.random() * 9 - 3,
    size: 5 + Math.random() * 7,
    rot: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    color: colors[(Math.random() * colors.length) | 0],
    shape: Math.random() > 0.5 ? 'r' : 'c',
  }));
  const start = performance.now();
  function frame(t) {
    const elapsed = t - start;
    ctx.clearRect(0, 0, W, H);
    parts.forEach(p => {
      p.vy += 0.28;
      p.vx *= 0.995;
      p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = Math.max(0, 1 - elapsed / duration);
      ctx.fillStyle = p.color;
      if (p.shape === 'r') ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
      else { ctx.beginPath(); ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    });
    if (elapsed < duration) requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, W, H);
  }
  requestAnimationFrame(frame);
}

/* ---------------- مودال ---------------- */
function openModal(html, opts = {}) {
  const wrap = $('#modal');
  wrap.innerHTML = `<div class="modal ${opts.className || ''}" role="dialog" aria-modal="true">${html}</div>`;
  wrap.classList.remove('hidden');
  document.body.classList.add('modal-open');
  if (opts.onMount) opts.onMount(wrap.querySelector('.modal'));
  requestAnimationFrame(() => {
    const first = wrap.querySelector('.btn, .modal-close');
    if (first && opts.focus !== false) first.focus({ preventScroll: true });
  });
}
function closeModal() {
  const wrap = $('#modal');
  wrap.classList.add('hidden');
  wrap.innerHTML = '';
  document.body.classList.remove('modal-open');
}
document.addEventListener('click', e => {
  if (e.target.id === 'modal') closeModal();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!$('#modal').classList.contains('hidden')) closeModal();
  }
});

/* ---------------- نافذة برفيفق ---------------- */
function dialog(html, opts = {}) {
  const face = opts.face || 'thinking';
  const line = opts.line || '';
  const height = opts.height || 124;
  openModal(
    `<div class="dlg-hero"><div class="buddy-host" data-dlg-buddy></div></div>${html}`,
    {
      onMount(m) {
        const host = m.querySelector('[data-dlg-buddy]');
        if (host && typeof Buddy !== 'undefined') {
          Buddy.mount(host, {
            mood: face,
            say: line,
            height,
            name: false,
            compact: true,
            bubbleMax: 265,
            typing: true,
          });
        }
        if (opts.onMount) opts.onMount(m);
      },
    }
  );
}

function confirmDialog(opts = {}) {
  const o = Object.assign({
    face: 'curious',
    line: '',
    title: '',
    text: '',
    ok: 'متابعة',
    cancel: 'إلغاء',
    danger: false,
    onOk: null,
    onCancel: null,
  }, opts);

  dialog(`
    <h3>${o.title}</h3>
    <p>${o.text}</p>
    <div class="modal-actions">
      <button class="btn ${o.danger ? 'btn-red' : ''}" data-act="ok">${o.ok}</button>
      <button class="btn btn-ghost" data-act="no">${o.cancel}</button>
    </div>`, {
    face: o.face,
    line: o.line,
    height: 112,
    onMount(m) {
      m.querySelector('[data-act="ok"]').addEventListener('click', () => {
        closeModal();
        if (o.onOk) o.onOk();
      });
      m.querySelector('[data-act="no"]').addEventListener('click', () => {
        closeModal();
        if (o.onCancel) o.onCancel();
      });
    },
  });
}
