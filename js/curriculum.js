/* =========================================================
   المنهج المبسّط:
   صفحة ← كل الكلمات ← مراحل يومية (١٠ / ١٥ / ٢٠ كلمة)
   كل مرحلة تخلط كلمات جديدة مع كلمات قديمة مستحقة للمراجعة.
   لا رجوع للمراحل الماضية: المرحلة المكتملة تُقفل.
   ========================================================= */

const STAGE_SIZES = [10, 15, 20];
const STAGE_DEFAULT = 10;
const REVIEW_CAP = 10;          // أقصى كلمات قديمة تخلط في مرحلة واحدة
const SENTENCES_PER_WORD = 5;
const DAY_MS = 86400000;

const Curriculum = {
  /* ---------- المصادر ---------- */
  sources() {
    return Array.isArray(Store.s.sources) ? Store.s.sources : [];
  },

  getSource(id) {
    return this.sources().find(s => s.id === id) || null;
  },

  sourceWords(source) {
    return Array.isArray(source && source.words) ? source.words : [];
  },

  /* ---------- المراحل ---------- */
  stagesOf(source) {
    if (!source) return [];
    const words = this.sourceWords(source);
    const size = STAGE_SIZES.includes(Number(source.stageSize)) ? Number(source.stageSize) : STAGE_DEFAULT;
    return balancedChunks(words, size).map((ws, i) => ({
      id: `${source.id}:s${i}`,
      sourceId: source.id,
      index: i,
      number: i + 1,
      title: `المرحلة ${i + 1}`,
      words: ws,
    }));
  },

  getStage(id) {
    if (!id) return null;
    const str = String(id);
    const src = this.getSource(str.split(':')[0]);
    if (!src) return null;
    const idx = Number(str.split(':')[1].replace('s', ''));
    return this.stagesOf(src).find(st => st.index === idx) || null;
  },

  stageDone(sourceId, index) {
    const box = Store.s.stages && Store.s.stages[sourceId];
    return !!(box && box.done && box.done[index]);
  },

  stageInfo(sourceId, index) {
    const box = Store.s.stages && Store.s.stages[sourceId];
    return (box && box.done && box.done[index]) || null;
  },

  stageUnlock(sourceId, index) {
    if (index === 0) return { open: true, reason: 'first' };
    if (!this.stageDone(sourceId, index - 1)) return { open: false, reason: 'locked' };
    const info = this.stageInfo(sourceId, index - 1);
    if (info && info.day === dayKey()) return { open: false, reason: 'tomorrow' };
    return { open: true, reason: 'ready' };
  },

  stageStatus(sourceId, index) {
    if (this.stageDone(sourceId, index)) return 'done';
    const u = this.stageUnlock(sourceId, index);
    if (u.open) return 'current';
    return u.reason === 'tomorrow' ? 'tomorrow' : 'locked';
  },

  currentStage(source) {
    if (!source) return null;
    for (const st of this.stagesOf(source)) {
      const status = this.stageStatus(source.id, st.index);
      if (status === 'done') continue;
      if (status === 'current') return st;
      return null;
    }
    return null;
  },

  tomorrowStage(source) {
    if (!source) return null;
    for (const st of this.stagesOf(source)) {
      const status = this.stageStatus(source.id, st.index);
      if (status === 'done') continue;
      return status === 'tomorrow' ? st : null;
    }
    return null;
  },

  progress(source) {
    const stages = this.stagesOf(source);
    const done = stages.filter(st => this.stageDone(source.id, st.index)).length;
    return { done, total: stages.length, pct: stages.length ? Math.round((done / stages.length) * 100) : 0 };
  },

  isSourceDone(source) {
    const p = this.progress(source);
    return p.total > 0 && p.done === p.total;
  },

  /* ---------- التكرار المتباعد ---------- */
  srsKey(sourceId, word) {
    return `${sourceId}|${String(word || '').toLowerCase().trim()}`;
  },

  srsOf(sourceId, word) {
    return (Store.s.srs && Store.s.srs[this.srsKey(sourceId, word)]) || null;
  },

  dueWords(source, { exclude, limit = REVIEW_CAP } = {}) {
    const now = Date.now();
    const skip = exclude || new Set();
    const rows = [];
    this.sourceWords(source).forEach(w => {
      const key = this.srsKey(source.id, w.en);
      if (skip.has(key)) return;
      const r = (Store.s.srs && Store.s.srs[key]) || null;
      if (r && r.due && r.due <= now) rows.push({ word: w, srs: r, key });
    });
    rows.sort((a, b) => (a.srs.due || 0) - (b.srs.due || 0));
    return rows.slice(0, limit);
  },

  dueCount(source) {
    const now = Date.now();
    let n = 0;
    this.sourceWords(source).forEach(w => {
      const r = this.srsOf(source.id, w.en);
      if (r && r.due && r.due <= now) n += 1;
    });
    return n;
  },

  /* جلسة المرحلة: الجديد + القديم المستحق، مخلوطين */
  stageSession(source, index) {
    const stage = this.stagesOf(source).find(st => st.index === index) || null;
    if (!stage) return { stage: null, cards: [], newCount: 0, reviewCount: 0 };

    const news = stage.words.map(w => ({
      word: w,
      key: this.srsKey(source.id, w.en),
      isNew: true,
      sourceId: source.id,
    }));

    const exclude = new Set(news.map(c => c.key));
    const cap = Math.min(REVIEW_CAP, Math.max(3, Math.round(stage.words.length / 2)));
    const reviews = this.dueWords(source, { exclude, limit: cap }).map(x => ({
      word: x.word,
      key: x.key,
      isNew: false,
      sourceId: source.id,
      srs: x.srs,
    }));

    /* الخلط: كلمتان جديدتان ثم مراجعة، حتى ينتهي أحدهما */
    const cards = [];
    let ni = 0;
    let ri = 0;
    while (ni < news.length || ri < reviews.length) {
      if (ni < news.length) cards.push(news[ni++]);
      if (ni < news.length) cards.push(news[ni++]);
      if (ri < reviews.length) cards.push(reviews[ri++]);
      if (ni >= news.length) {
        while (ri < reviews.length) cards.push(reviews[ri++]);
      }
    }

    return { stage, cards, newCount: news.length, reviewCount: reviews.length };
  },

  /* جلسة مراجعة عامة: كل الكلمات المستحقة في المكتبة */
  reviewSession(limit = 30) {
    const cards = [];
    this.sources().forEach(src => {
      this.dueWords(src, { limit: 999 }).forEach(x => {
        cards.push({ word: x.word, key: x.key, isNew: false, sourceId: src.id, source: src, srs: x.srs });
      });
    });
    cards.sort((a, b) => (a.srs.due || 0) - (b.srs.due || 0));
    return cards.slice(0, limit);
  },

  reviewStats() {
    const learned = this.learnedWords();
    const now = Date.now();
    let due = 0;
    Object.keys(Store.s.srs || {}).forEach(key => {
      const r = Store.s.srs[key];
      if (r && r.due && r.due <= now) due += 1;
    });
    return { learned: learned.length, total: this.totalWords(), due };
  },

  /* تقدير محلي بسيط يستند إلى الكلمات التي ثبّتها المستخدم داخل التطبيق */
  levelStats() {
    const stats = this.reviewStats();
    const n = stats.learned;
    const bands = [
      { id: 'A1', title: 'مبتدئ', min: 0, next: 300, note: 'أساسيات يومية' },
      { id: 'A2', title: 'أساسي', min: 300, next: 800, note: 'محادثات مألوفة' },
      { id: 'B1', title: 'متوسط', min: 800, next: 1800, note: 'تواصل مستقل' },
      { id: 'B2', title: 'فوق المتوسط', min: 1800, next: 3500, note: 'نقاشات متنوعة' },
      { id: 'C1', title: 'متقدم', min: 3500, next: 7000, note: 'استخدام مرن' },
      { id: 'C2', title: 'إتقان', min: 7000, next: null, note: 'حصيلة واسعة' },
    ];
    let band = bands[0];
    bands.forEach(item => { if (n >= item.min) band = item; });
    const span = band.next ? band.next - band.min : Math.max(1, band.min - (bands[bands.length - 2].min));
    const pct = band.next ? Math.min(100, Math.round(((n - band.min) / span) * 100)) : 100;
    return { ...band, learned: n, total: stats.total, pct };
  },

  hardWords(limit = 12) {
    const rows = [];
    this.sources().forEach(src => this.sourceWords(src).forEach(word => {
      const srs = this.srsOf(src.id, word.en);
      if (srs && srs.lapses > 0) rows.push({ word, source: src, srs });
    }));
    return rows.sort((a, b) => (b.srs.lapses || 0) - (a.srs.lapses || 0)).slice(0, limit);
  },

  /* ---------- إضافة وحذف ---------- */
  addSource(data) {
    const clean = normalizeSource(data);
    if (!clean.words.length) throw new Error('لم نستخرج كلمات من هذا المصدر.');
    clean.id = 'src_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    clean.createdAt = Date.now();
    clean.colorIndex = this.sources().length % SOURCE_COLORS.length;
    if (STAGE_SIZES.includes(Number(data && data.stageSize))) clean.stageSize = Number(data.stageSize);
    delete clean.units;
    Store.s.sources = this.sources().slice();
    Store.s.sources.push(clean);
    Store.commit();
    return clean;
  },

  removeSource(id) {
    Store.s.sources = this.sources().filter(src => src.id !== id);
    if (Store.s.stages) delete Store.s.stages[id];
    Object.keys(Store.s.srs || {}).forEach(k => {
      if (k.indexOf(id + '|') === 0) delete Store.s.srs[k];
    });
    Store.commit();
  },

  /* ---------- المعجم والإحصاء ---------- */
  learnedWords() {
    const out = [];
    const seen = new Set();
    this.sources().forEach(src => {
      this.sourceWords(src).forEach(w => {
        const key = this.srsKey(src.id, w.en);
        const r = (Store.s.srs && Store.s.srs[key]) || null;
        if (!r || !r.learned) return;
        const dedupe = String(w.en).toLowerCase();
        if (seen.has(dedupe)) return;
        seen.add(dedupe);
        out.push({ ...w, sourceId: src.id, sourceTitle: src.title });
      });
    });
    return out;
  },

  totalWords() {
    let n = 0;
    this.sources().forEach(src => { n += this.sourceWords(src).length; });
    return n;
  },

  knownWords(limit = 240) {
    return this.learnedWords().map(w => w.en).slice(0, limit);
  },

  dictionary() {
    return this.sources().map(src => ({
      source: src,
      words: this.sourceWords(src).map(w => {
        const r = this.srsOf(src.id, w.en);
        return { ...w, srs: r, learned: !!(r && r.learned) };
      }),
    }));
  },

  findWord(en, sourceId) {
    const key = String(en || '').toLowerCase();
    for (const src of this.sources()) {
      if (sourceId && src.id !== sourceId) continue;
      const hit = this.sourceWords(src).find(w => String(w.en).toLowerCase() === key);
      if (hit) return { ...hit, sourceId: src.id, sourceTitle: src.title, srs: this.srsOf(src.id, hit.en) };
    }
    return null;
  },
};

/* ---------- أدوات ---------- */
function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/* يقسّم قائمة إلى أجزاء متقاربة لا تتجاوز الحد، بدل ترك جزء صغير في النهاية */
function balancedChunks(arr, max) {
  const list = Array.isArray(arr) ? arr : [];
  if (!list.length) return [];
  const n = Math.ceil(list.length / max);
  const base = Math.floor(list.length / n);
  const extra = list.length % n;
  const out = [];
  let i = 0;
  for (let k = 0; k < n; k++) {
    const size = base + (k < extra ? 1 : 0);
    out.push(list.slice(i, i + size));
    i += size;
  }
  return out;
}

function cleanStr(v) {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
}

function fallbackSentences(w) {
  const en = cleanStr(w && w.en) || 'word';
  return [
    { en: `This word is ${en}.`, ar: `هذه الكلمة هي ${en}.` },
    { en: `I learn the word ${en}.`, ar: `أتعلم كلمة ${en}.` },
    { en: `${en} is a new word.`, ar: `${en} كلمة جديدة.` },
    { en: `I read ${en} today.`, ar: `أقرأ كلمة ${en} اليوم.` },
    { en: `Do you know ${en}?`, ar: `هل تعرف كلمة ${en}؟` },
  ];
}

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formRegex(en, forms) {
  const list = wordForms({ en, forms }).map(escapeRe).sort((a, b) => b.length - a.length);
  if (!list.length) return null;
  return new RegExp('(^|[^A-Za-z])(' + list.join('|') + ')(?=[^A-Za-z]|$)', 'i');
}

function normalizeSentences(raw, en, forms) {
  const list = [];
  const push = (s, a) => {
    const t = cleanStr(s);
    if (!t) return;
    if (list.some(x => x.en.toLowerCase() === t.toLowerCase())) return;
    list.push({ en: t, ar: cleanStr(a) });
  };
  if (Array.isArray(raw.sentences)) raw.sentences.forEach(s => push(s && s.en, s && s.ar));
  if (!list.length && raw.sentence) push(raw.sentence, raw.sentenceAr);

  const all = wordForms({ en, forms: forms || raw.forms });
  const re = formRegex(en, all);
  const good = re ? list.filter(s => re.test(s.en)) : [];
  const picked = good.slice(0, SENTENCES_PER_WORD);
  const fb = fallbackSentences({ en });
  let k = 0;
  while (picked.length < SENTENCES_PER_WORD && k < 20) {
    const f = fb[k % fb.length];
    if (!picked.some(x => x.en.toLowerCase() === f.en.toLowerCase())) picked.push(f);
    k += 1;
  }
  return picked.slice(0, SENTENCES_PER_WORD);
}

function wordForms(w) {
  const out = [];
  const add = f => {
    const v = cleanStr(f);
    if (v && !out.some(x => x.toLowerCase() === v.toLowerCase())) out.push(v);
  };
  add(w && w.en);
  ((w && w.forms) || []).forEach(add);
  return out;
}

/* يحوّل رد Gemini (وحدات) إلى مصدر مسطّح + وحدات للجمل */
function normalizeSource(raw) {
  const src = raw || {};
  const flat = [];
  const units = [];
  const seen = new Map();

  const rawUnits = (Array.isArray(src.words) && src.words.length)
    ? [{ title: src.title, words: src.words }]
    : (Array.isArray(src.units) ? src.units : []);

  rawUnits.forEach((ru, ui) => {
    const list = [];
    (Array.isArray(ru && ru.words) ? ru.words : []).forEach(w => {
      const en = cleanStr(w && w.en);
      if (!en) return;
      const key = en.toLowerCase();
      const existing = seen.get(key);
      if (existing) {
        wordForms(w).forEach(f => {
          if (!existing.forms.some(x => x.toLowerCase() === f.toLowerCase())) existing.forms.push(f);
        });
        return;
      }
      const forms = wordForms(w);
      const word = {
        en,
        ar: cleanStr(w.ar) || '—',
        say: cleanStr(w.say) || cleanStr(w.ar),
        forms,
        sentences: normalizeSentences(w, en, forms),
      };
      seen.set(key, word);
      flat.push(word);
      list.push(word);
    });
    if (list.length) {
      units.push({
        title: cleanStr(ru && ru.title) || (ui === 0 ? cleanStr(src.title) : `المجموعة ${units.length + 1}`),
        words: list,
      });
    }
  });

  const seenQ = new Set();
  const questions = [];
  (Array.isArray(src.questions) ? src.questions : []).forEach(q => {
    const text = cleanStr(q && q.q);
    const options = (Array.isArray(q && q.options) ? q.options : []).map(o => cleanStr(o)).filter(Boolean);
    const answer = Number(q && q.answer);
    if (!text || options.length < 2 || !Number.isInteger(answer) || answer < 0 || answer >= options.length) return;
    if (seenQ.has(text)) return;
    seenQ.add(text);
    questions.push({ q: text, options: options.slice(0, 4), answer });
  });

  return {
    kind: ['image', 'video', 'text'].includes(src.kind) ? src.kind : 'text',
    title: cleanStr(src.title) || 'صفحة من كتاب',
    pageText: String(src.pageText || '').trim(),
    pageTranslation: String(src.pageTranslation || '').trim(),
    sourceUrl: /^https?:\/\//i.test(String(src.sourceUrl || '')) ? String(src.sourceUrl) : '',
    words: flat,
    units,
    questions,
    model: cleanStr(src.model),
    demo: !!src.demo,
    stageSize: STAGE_SIZES.includes(Number(src.stageSize)) ? Number(src.stageSize) : STAGE_DEFAULT,
  };
}
