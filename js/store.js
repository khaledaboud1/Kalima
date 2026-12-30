/* =========================================================
   الحالة والتخزين: المكتبة، المراحل اليومية، التكرار المتباعد
   ========================================================= */

const KEY = 'kalima.v1';
/* أقصى فاصل بين مراجعتين: سنة واحدة، حتى لا تتضخم المواعيد مع مرور الوقت */
const MAX_INTERVAL = 365;

const DEFAULT_STATE = {
  name: 'متعلّم',
  streak: 0,
  lastDay: null,
  sources: [],
  stages: {},   // { [sourceId]: { done: { [stageIndex]: {at, day, newCount, reviewCount} }, lastDay } }
  srs: {},      // { [sourceId|word]: {due, interval, ease, reps, lapses, learned, seen, last} }
  ai: { key: '', model: 'gemini-3.5-flash-lite', base: 'https://generativelanguage.googleapis.com' },
  fish: {
    key: '',
    model: 's2.1-pro-free',
    voice: '933563129e564b19a115bedd57b7406a',
    base: 'https://api.fish.audio',
  },
  snd: true,
  buddyVoice: 'calm',  // صوت رفيق: off / calm / cheer / deep / quick
  reminders: true,     // التذكير اليومي على أندرويد
  devApi: false,       // تُفتح إعدادات API فقط بعد كتابة api في نهاية الاسم
  activity: {},
  usage: { lastUseAt: 0, lastUseDay: null, remaining: false },
  onboarded: false,
};

const Store = {
  s: { ...DEFAULT_STATE },
  listeners: [],

  on(fn) { this.listeners.push(fn); },
  emit() { this.listeners.forEach(fn => { try { fn(); } catch (e) { console.warn(e); } }); },

  init() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { saved = null; }

    /* نأخذ الحقول المعروفة فقط، ونتجاهل بقايا النسخة القديمة */
    const keep = {};
    if (saved && typeof saved === 'object') {
      Object.keys(DEFAULT_STATE).forEach(k => {
        if (saved[k] !== undefined) keep[k] = saved[k];
      });
    }
    this.s = { ...DEFAULT_STATE, ...keep };

    this.s.sources = (Array.isArray(this.s.sources) ? this.s.sources : []).map(src => {
      if (Array.isArray(src.words) && src.words.length && src.stageSize) return src;
      const n = normalizeSource(src);
      delete n.units;
      return {
        ...n,
        id: src.id || 'src_' + Date.now().toString(36),
        colorIndex: src.colorIndex,
        createdAt: src.createdAt || Date.now(),
        stageSize: src.stageSize || STAGE_DEFAULT,
      };
    });

    this.s.ai = { ...DEFAULT_STATE.ai, ...(this.s.ai || {}) };
    if (!this.s.ai.model || /^gemini-(1([.\-]|$)|pro$)/i.test(this.s.ai.model)) {
      this.s.ai.model = DEFAULT_STATE.ai.model;
    }
    this.s.fish = { ...DEFAULT_STATE.fish, ...(this.s.fish || {}) };
    /* نرحّل النموذج المحفوظ القديم s3-pro-free إلى النموذج المختار s2.1-pro-free */
    if (!this.s.fish.model || this.s.fish.model === 's3-pro-free') this.s.fish.model = DEFAULT_STATE.fish.model;
    if (!this.s.fish.voice) this.s.fish.voice = DEFAULT_STATE.fish.voice;
    if (!this.s.fish.base) this.s.fish.base = DEFAULT_STATE.fish.base;
    if (typeof this.s.buddyVoice !== 'string' || !BUDDY_VOICES.some(v => v.id === this.s.buddyVoice)) {
      this.s.buddyVoice = DEFAULT_STATE.buddyVoice;
    }
    this.s.reminders = this.s.reminders !== false;
    this.s.devApi = !!this.s.devApi;
    this.s.stages = (this.s.stages && typeof this.s.stages === 'object') ? this.s.stages : {};
    this.s.srs = (this.s.srs && typeof this.s.srs === 'object') ? this.s.srs : {};
    this.s.activity = (this.s.activity && typeof this.s.activity === 'object') ? this.s.activity : {};
    this.s.usage = { ...DEFAULT_STATE.usage, ...(this.s.usage || {}) };

    /* تنظيف أي مفاتيح قديمة لمصادر محذوفة، وتهذيب أي فاصل ضخم محفوظ سابقًا */
    const ids = new Set(this.s.sources.map(src => src.id));
    Object.keys(this.s.stages).forEach(id => { if (!ids.has(id)) delete this.s.stages[id]; });
    Object.keys(this.s.srs).forEach(k => {
      if (!ids.has(k.split('|')[0])) { delete this.s.srs[k]; return; }
      const r = this.s.srs[k];
      if (!r || typeof r !== 'object') { delete this.s.srs[k]; return; }
      const interval = Math.max(0, Number(r.interval) || 0);
      if (interval > MAX_INTERVAL) {
        r.interval = MAX_INTERVAL;
        const last = Number(r.last) || Date.now();
        const maxDue = last + MAX_INTERVAL * DAY_MS;
        if (Number(r.due) > maxDue) r.due = maxDue;
      }
    });

    this.save();
  },

  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch (e) {}
  },

  commit() { this.save(); this.emit(); },

  sources() {
    return Array.isArray(this.s.sources) ? this.s.sources : [];
  },

  /* ---------- السلسلة ---------- */
  touchStreak() {
    const s = this.s;
    const today = dayKey();
    const info = { changed: false, before: s.streak, after: s.streak };
    if (s.lastDay === today) return info;
    let next = s.streak;
    if (!s.lastDay) next = 1;
    else {
      const gap = daysBetween(s.lastDay, today);
      if (gap === 1) next += 1;
      else if (gap > 1) next = 1;
    }
    info.before = s.streak;
    s.streak = next;
    s.lastDay = today;
    s.activity = s.activity || {};
    s.activity[today] = true;
    info.after = next;
    info.changed = true;
    return info;
  },

  displayStreak() {
    const s = this.s;
    if (!s.lastDay) return 0;
    return daysBetween(s.lastDay, dayKey()) <= 1 ? s.streak : 0;
  },

  /* ---------- إكمال مرحلة ---------- */
  noteStageDone(sourceId, index, { newCount = 0, reviewCount = 0 } = {}) {
    const s = this.s;
    s.stages[sourceId] = s.stages[sourceId] || { done: {}, lastDay: null };
    const box = s.stages[sourceId];
    box.done[index] = {
      at: Date.now(),
      day: dayKey(),
      newCount,
      reviewCount,
    };
    box.lastDay = dayKey();
    const streak = this.touchStreak();
    this.commit();
    return streak;
  },

  noteReview() {
    const streak = this.touchStreak();
    this.commit();
    return streak;
  },

  /* تسجيل فتح التطبيق حتى يعمل التذكير اليومي من أندرويد */
  noteUsage(remaining) {
    const today = dayKey();
    const value = !!remaining;
    this.s.usage = { ...(this.s.usage || {}), lastUseAt: Date.now(), lastUseDay: today, remaining: value };
    this.save();
    if (window.KalimaAndroid && typeof window.KalimaAndroid.noteLearningState === 'function') {
      try { window.KalimaAndroid.noteLearningState(value, today); } catch (e) {}
    }
  },

  activityDays() {
    return new Set(Object.keys(this.s.activity || {}).filter(k => this.s.activity[k]));
  },

  /* ---------- جدولة الكلمة ---------- */
  rateWord(sourceId, word, rating) {
    const key = Curriculum.srsKey(sourceId, word);
    const prev = this.s.srs[key] || null;
    const now = Date.now();
    const next = scheduleWord(prev, rating, now);
    this.s.srs[key] = {
      ...next,
      learned: !!((prev && prev.learned) || rating > 0),
      seen: ((prev && prev.seen) || 0) + 1,
      last: now,
      sourceId,
      en: String(word || ''),
    };
    this.save();
    return this.s.srs[key];
  },

  previewRating(sourceId, word, rating) {
    const prev = this.s.srs[Curriculum.srsKey(sourceId, word)] || null;
    return scheduleWord(prev, rating, Date.now());
  },

  wordState(sourceId, word) {
    return this.s.srs[Curriculum.srsKey(sourceId, word)] || null;
  },

  /* ---------- التصفير ---------- */
  resetProgress() {
    const keep = {
      name: this.s.name,
      sources: this.sources().map(src => JSON.parse(JSON.stringify(src))),
      ai: { ...(this.s.ai || DEFAULT_STATE.ai) },
      fish: { ...(this.s.fish || DEFAULT_STATE.fish) },
      snd: this.s.snd,
      buddyVoice: this.s.buddyVoice,
      reminders: this.s.reminders,
      devApi: this.s.devApi,
      activity: {},
      usage: { lastUseAt: 0, lastUseDay: null, remaining: false },
      onboarded: true,
    };
    this.s = { ...DEFAULT_STATE, ...keep, stages: {}, srs: {} };
    this.commit();
  },

  resetAll() {
    try { localStorage.removeItem(KEY); } catch (e) {}
    this.s = { ...DEFAULT_STATE, sources: [], stages: {}, srs: {}, activity: {}, usage: { ...DEFAULT_STATE.usage } };
    this.commit();
  },
};

/* ---------- خوارزمية بسيطة شبيهة بأنكي ---------- */
function scheduleWord(prev, rating, now) {
  const p = prev || {};
  const at = Number(now) || Date.now();
  let ease = clamp(Number(p.ease) || 2.5, 1.3, 3.0);
  let interval = clamp(Number(p.interval) || 0, 0, MAX_INTERVAL);
  let reps = Math.max(0, Number(p.reps) || 0);
  let lapses = Math.max(0, Number(p.lapses) || 0);

  if (rating === 0) {
    ease = Math.max(1.3, ease - 0.2);
    lapses += 1;
    interval = 0;
    return {
      ease, interval, reps, lapses,
      due: at + 10 * 60 * 1000,
      label: 'بعد 10 دقائق',
      lastRating: rating,
    };
  }

  const prevDue = Number(p.due) || 0;
  const prevLast = Number(p.last) || 0;
  const early = reps > 0 && prevDue > 0 && at < prevDue;

  if (reps === 0) {
    interval = rating === 1 ? 1 : rating === 2 ? 2 : 4;
    if (rating === 3) ease = Math.min(3.0, ease + 0.15);
  } else {
    const factor = rating === 1 ? 1.2 : rating === 2 ? ease : ease * 1.3;
    let proposed = Math.round(interval * factor);
    if (early) {
      /* مراجعة مبكرة: لا نقفز بالفاصل إلى موعد بعيد.
         «سهل» يضيف فقط الأيام التي مرّت منذ آخر مراجعة (١٠ أيام + ٣ أيام = ١٣ يومًا)،
         وبقية التقييمات لا تتجاوز الموعد القديم مؤجلًا بمقدار ما مرّ من وقت. */
      const elapsed = prevLast > 0 ? Math.max(0, Math.round((at - prevLast) / DAY_MS)) : 0;
      const ceiling = Math.min(MAX_INTERVAL, interval + elapsed);
      proposed = rating === 3 ? ceiling : Math.min(proposed, ceiling);
    }
    interval = clamp(proposed, 1, MAX_INTERVAL);
    if (rating === 1) ease = Math.max(1.3, ease - 0.15);
    if (rating === 3) ease = Math.min(3.0, ease + 0.15);
  }

  return {
    ease, interval, reps: reps + 1, lapses,
    due: at + interval * DAY_MS,
    label: intervalLabel(interval),
    lastRating: rating,
  };
}

function intervalLabel(days) {
  const n = Math.round(days);
  if (n <= 1) return 'بعد يوم';
  if (n === 2) return 'بعد يومين';
  if (n <= 10) return `بعد ${n} أيام`;
  return `بعد ${n} يومًا`;
}
