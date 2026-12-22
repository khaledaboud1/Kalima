/* =========================================================
   عميل الذكاء الاصطناعي: Google Gemini
   المرحلة ١: استخراج النص وكل الكلمات + وحدات + أسئلة فهم
   المرحلة ٢: ٥ جمل شديدة البساطة لكل كلمة من الكلمات المعروفة
   ========================================================= */

/* أكثر الكلمات شيوعًا: تُستخدم في الجمل وفي فحص بساطة الجمل */
const BASIC_WORDS = [
  'i', 'you', 'he', 'she', 'it', 'we', 'they', 'me', 'us', 'them',
  'my', 'your', 'his', 'her', 'its', 'our', 'their', 'the', 'a', 'an',
  'this', 'that', 'these', 'those', 'there', 'here', 'is', 'am', 'are',
  'was', 'were', 'be', 'been', 'have', 'has', 'had', 'do', 'does', 'did',
  'can', 'will', 'would', 'should', 'not', 'no', 'yes', 'and', 'or', 'but',
  'so', 'if', 'then', 'than', 'to', 'of', 'in', 'on', 'at', 'for', 'from',
  'with', 'by', 'about', 'into', 'near', 'next', 'very', 'too', 'also',
  'only', 'just', 'now', 'today', 'day', 'time', 'one', 'two', 'three',
  'first', 'last', 'good', 'new', 'old', 'small', 'big', 'happy', 'sad',
  'hot', 'cold', 'warm', 'go', 'goes', 'come', 'comes', 'see', 'sees',
  'like', 'likes', 'want', 'wants', 'need', 'needs', 'make', 'makes',
  'read', 'reads', 'write', 'writes', 'learn', 'learns', 'know', 'knows',
  'think', 'thinks', 'walk', 'walks', 'sit', 'sits', 'watch', 'watches',
  'water', 'book', 'word', 'page', 'house', 'home', 'place', 'thing',
  'friend', 'people', 'boy', 'girl', 'man', 'woman',
  "it's", "don't", "doesn't", "isn't", "can't", "i'm", "you're",
];

/* يتحقق أن الكلمة المستهدفة أو إحدى صيغها موجودة ككلمة كاملة. */
function sentenceHasWord(sentence, target, forms) {
  const candidates = wordForms({ en: target, forms: forms || [] })
    .map(escapeRe)
    .sort((a, b) => b.length - a.length);
  if (!candidates.length) return false;
  const re = new RegExp('(^|[^A-Za-z])(?:' + candidates.join('|') + ')(?=[^A-Za-z]|$)', 'i');
  return re.test(String(sentence || ''));
}

const AI = {
  defaultModel: 'gemini-3.5-flash-lite',
  defaultBase: 'https://generativelanguage.googleapis.com',
  modelHints: ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.5-pro'],
  /* نماذج بديلة تُجرَّب تلقائيًا عند ازدحام النموذج (503) */
  fallbackModels: ['gemini-3.5-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'],
  _ctrl: null,
  _startedAt: 0,
  _switchedFrom: null,

  settings() {
    if (!Store.s.ai || typeof Store.s.ai !== 'object') {
      Store.s.ai = { key: '', model: this.defaultModel, base: this.defaultBase };
    }
    if (!Store.s.ai.model) Store.s.ai.model = this.defaultModel;
    if (!Store.s.ai.base) Store.s.ai.base = this.defaultBase;
    return Store.s.ai;
  },

  save({ key, model, base }) {
    const ai = this.settings();
    if (typeof key === 'string') ai.key = key.trim();
    if (typeof model === 'string' && model.trim()) ai.model = model.trim();
    if (typeof base === 'string') {
      const clean = base.trim().replace(/\/+$/, '');
      ai.base = /^https?:\/\//i.test(clean) ? clean : this.defaultBase;
    }
    Store.commit();
  },

  hasKey() {
    return !!this.settings().key;
  },

  base() {
    return (this.settings().base || this.defaultBase).replace(/\/+$/, '');
  },

  endpoint(model) {
    return this.base() + '/v1beta/models/' +
      encodeURIComponent(model) + ':generateContent?key=' +
      encodeURIComponent(this.settings().key);
  },

  modelsUrl() {
    return this.base() + '/v1beta/models?key=' + encodeURIComponent(this.settings().key);
  },

  cancel() {
    if (this._ctrl) {
      try { this._ctrl.abort(); } catch (e) {}
    }
  },

  newError(code, message, extra) {
    const err = new Error(message);
    err.code = code;
    Object.assign(err, extra || {});
    return err;
  },

  /* ---------- تبديل النموذج عند الازدحام ---------- */
  modelChain(requested) {
    const first = requested || this.settings().model || this.defaultModel;
    const out = [];
    [first].concat(this.fallbackModels).forEach(m => {
      const name = String(m || '').trim();
      if (name && out.indexOf(name) === -1) out.push(name);
    });
    return out;
  },

  isCapacityError(e) {
    if (!e) return false;
    if (e.code === 'HTTP_503' || e.code === 'HTTP_429') return true;
    const text = String(e.detail || '') + ' ' + String(e.message || '');
    return e.status != null &&
      (e.status === 503 || e.status === 429) &&
      /high demand|overload|unavailable|resource.?exhaust|try again later|quota/i.test(text);
  },

  /* ينفّذ المهمة على النموذج المطلوب، وينتقل لنموذج بديل عند 503/429 أو اسم نموذج غير موجود */
  async withModelFallback(task, opts = {}) {
    const chain = this.modelChain(opts.model);
    let lastErr = null;
    for (let i = 0; i < chain.length; i++) {
      const model = chain[i];
      try {
        const value = await task(model, i);
        return { value, model, switchedFrom: i > 0 ? chain[0] : null };
      } catch (e) {
        lastErr = e;
        if (e.code === 'CANCELLED' || e.code === 'NO_KEY' || e.code === 'OFFLINE' || e.code === 'REGION_BLOCK') throw e;
        const capacity = this.isCapacityError(e);
        const missing = e.code === 'HTTP_404' || e.status === 404;
        if (!capacity && !missing) throw e;
        if (i === chain.length - 1) {
          if (capacity) {
            e.tried = chain.join(', ');
            e.hint = 'كل النماذج المجرّبة مزدحمة الآن. انتظر دقيقة ثم أعد المحاولة — الطلب لم يُحفظ.';
          }
          throw e;
        }
        if (opts.onSwitch) opts.onSwitch(model, chain[i + 1], e);
        await this.wait(capacity ? 900 : 150);
      }
    }
    throw lastErr || this.newError('UNKNOWN', 'فشل الطلب.');
  },

  /* ---------- التحليل الكامل (مرحلتان) ---------- */
  async analyze(opts, onProgress) {
    const ai = this.settings();
    const progress = typeof onProgress === 'function' ? onProgress : function () {};
    if (!ai.key) {
      throw this.newError('NO_KEY', 'أضف مفتاح Google AI أولًا، أو جرّب الصفحة النموذجية.');
    }

    this._ctrl = new AbortController();
    this._startedAt = Date.now();
    this._switchedFrom = null;
    progress({ stage: 'read', pct: 4, text: 'نتصل بخادم Google ونقرأ الصفحة…' });

    const parts = [];
    if (opts.image) {
      parts.push({ inlineData: { mimeType: opts.image.mime, data: opts.image.base64 } });
    } else if (opts.url) {
      parts.push({ fileData: { fileUri: opts.url } });
    } else if (opts.text) {
      parts.push({ text: 'SOURCE TEXT:\n' + opts.text });
    }
    parts.push({ text: this.extractPrompt(opts) });

    let first;
    let usedModel = ai.model;
    try {
      const stage1 = await this.withModelFallback(model => this.request(model, {
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.25,
          maxOutputTokens: 16384,
          responseMimeType: 'application/json',
          responseSchema: this.extractSchema(),
        },
      }, { label: 'قراءة الصفحة', timeout: 120000, retries: 1 }), {
        model: ai.model,
        onSwitch: (from, to, err) => {
          progress({
            stage: 'read',
            pct: 8,
            text: `النموذج ${from} مزدحم الآن (${err.status || err.code}) — نجرّب ${to}…`,
          });
        },
      });
      first = stage1.value;
      usedModel = stage1.model;
      if (stage1.switchedFrom) this._switchedFrom = stage1.switchedFrom;
    } catch (e) {
      if (e.code === 'CANCELLED') throw e;
      throw this.enrich(e, ai.model, Date.now() - this._startedAt);
    }

    progress({ stage: 'extract', pct: 38, text: 'استخرجنا النص وكل الكلمات… نرتّب الوحدات' });

    const src = normalizeSource({ ...first, kind: opts.kind || 'text' });
    src.sourceUrl = opts.url || '';
    if (!src.units.length) {
      throw this.newError('EMPTY_WORDS', 'لم نجد كلمات صالحة في هذا المصدر. جرّب صفحة أوضح أو نصًا أطول.');
    }
    src.model = usedModel;
    src.modelFallback = this._switchedFrom ? { requested: ai.model, used: usedModel } : null;

    const known = (Array.isArray(opts.known) ? opts.known : Curriculum.knownWords())
      .map(x => String(x || '').trim())
      .filter(Boolean);
    src.sentenceWarnings = 0;
    src.unitWarnings = [];

    for (let i = 0; i < src.units.length; i++) {
      const unit = src.units[i];
      progress({
        stage: 'sentences',
        index: i,
        total: src.units.length,
        pct: 40 + Math.round((i / src.units.length) * 55),
        text: `نكتب ٥ جمل لكل كلمة · وحدة ${i + 1} من ${src.units.length}`,
      });
      try {
        const stage2 = await this.withModelFallback(model => this.request(model, {
          contents: [{
            role: 'user',
            parts: [{ text: this.sentencesPrompt(unit, known) }],
          }],
          generationConfig: {
            temperature: 0.55,
            maxOutputTokens: 8192,
            responseMimeType: 'application/json',
            responseSchema: this.sentencesSchema(),
          },
        }, { label: 'جمل الوحدة ' + (i + 1), timeout: 90000, retries: 1 }), {
          model: usedModel,
          onSwitch: (from, to) => progress({
            stage: 'sentences',
            index: i,
            total: src.units.length,
            pct: 40 + Math.round((i / src.units.length) * 55),
            text: `النموذج مزدحم — نكتب جمل الوحدة ${i + 1} بـ${to}…`,
          }),
        });
        this.applySentences(unit, stage2.value, known);
      } catch (e) {
        if (e.code === 'CANCELLED' || e.code === 'REGION_BLOCK' || e.code === 'HTTP_401' || e.code === 'NO_KEY' || e.code === 'OFFLINE') {
          throw this.enrich(e, usedModel, Date.now() - this._startedAt);
        }
        /* لو فشلت وحدة واحدة نكمل بالجمل الاحتياطية المحلية */
        src.sentenceWarnings += 1;
        src.unitWarnings.push({
          unit: unit.title,
          code: e.code || 'ERROR',
          message: e.message || '',
        });
      }
      known.push(...unit.words.map(w => w.en));
      progress({
        stage: 'sentences',
        index: i + 1,
        total: src.units.length,
        pct: 40 + Math.round(((i + 1) / src.units.length) * 55),
        text: `نكتب ٥ جمل لكل كلمة · وحدة ${i + 1} من ${src.units.length}`,
      });
    }

    progress({ stage: 'done', pct: 100, text: 'نجهّز المعاينة…' });
    src.elapsedMs = Date.now() - this._startedAt;
    this._ctrl = null;
    return src;
  },

  enrich(err, model, ms) {
    if (err.model == null) err.model = model;
    if (err.ms == null) err.ms = ms;
    if (err.base == null) err.base = this.base();
    return err;
  },

  async request(model, body, opts = {}) {
    const timeout = opts.timeout || 120000;
    const label = opts.label || 'الطلب';
    const retries = opts.retries == null ? 1 : opts.retries;
    let lastErr = null;

    for (let attempt = 0; attempt <= retries; attempt++) {
      const started = Date.now();
      const ctrl = new AbortController();
      let timedOut = false;
      const onCancel = () => { try { ctrl.abort(); } catch (e) {} };
      if (this._ctrl) this._ctrl.signal.addEventListener('abort', onCancel, { once: true });
      const timer = setTimeout(() => { timedOut = true; try { ctrl.abort(); } catch (e) {} }, timeout);

      let res;
      try {
        res = await fetch(this.endpoint(model), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        });
      } catch (e) {
        if (this._ctrl && this._ctrl.signal.aborted) {
          throw this.newError('CANCELLED', 'أوقفت التحليل.');
        }
        if (timedOut) {
          lastErr = this.newError(
            'TIMEOUT',
            `تجاوزنا ${Math.round(timeout / 1000)} ثانية في «${label}» دون رد من Google. الاتصال بطيء أو الـVPN يقطع الطلب.`,
            { ms: Date.now() - started, model, label }
          );
        } else {
          lastErr = this.newError(
            'NETWORK',
            'تعذّر الوصول إلى خادم Google. قد يكون الإنترنت أو الـVPN يحجب generativelanguage.googleapis.com.',
            { ms: Date.now() - started, model, label, detail: String(e && e.message || e) }
          );
          if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            lastErr = this.newError('OFFLINE', 'الجهاز غير متصل بالإنترنت.', { model, label });
          }
        }
        clearTimeout(timer);
        if (this._ctrl) this._ctrl.signal.removeEventListener('abort', onCancel);
        const noRetry = lastErr.code === 'CANCELLED' || lastErr.code === 'TIMEOUT' || lastErr.code === 'OFFLINE';
        if (attempt < retries && !noRetry) {
          await this.wait(900 * (attempt + 1));
          continue;
        }
        throw lastErr;
      }
      clearTimeout(timer);
      if (this._ctrl) this._ctrl.signal.removeEventListener('abort', onCancel);

      const raw = await res.text().catch(() => '');
      let json = null;
      try { json = raw ? JSON.parse(raw) : null; } catch (e) {}

      if (!res.ok) {
        lastErr = this.httpError(res.status, json, {
          model, label, ms: Date.now() - started, raw,
        });
        /* 429/5xx نستحق محاولة أخرى */
        if (attempt < retries && (res.status === 429 || res.status >= 500)) {
          await this.wait(1200 * (attempt + 1));
          continue;
        }
        throw lastErr;
      }

      const cand = (json && json.candidates || [])[0];
      const text = ((cand && cand.content && cand.content.parts) || [])
        .map(p => p.text || '').join('').trim();

      if (!text) {
        const blocked = json && json.promptFeedback && json.promptFeedback.blockReason;
        const finish = cand && cand.finishReason;
        throw this.newError(
          blocked ? 'BLOCKED' : 'EMPTY',
          blocked
            ? 'رفض النموذج هذا المحتوى (' + blocked + '). جرّب صورة أوضح أو نصًا مباشرًا.'
            : finish === 'MAX_TOKENS'
              ? 'قطع النموذج الرد لأنه طويل جدًا. جرّب صفحة أقصر أو نصًا أقل.'
              : 'لم يصل رد من النموذج. أعد المحاولة.',
          { model, ms: Date.now() - started, label, finish, detail: raw.slice(0, 400) }
        );
      }

      try {
        if (opts.plain) return { text, ms: Date.now() - started, model };
        return JSON.parse(text);
      } catch (e) {
        throw this.newError(
          'PARSE',
          'وصل رد غير مكتمل من النموذج. أعد المحاولة، أو قلّل حجم الصفحة.',
          { model, ms: Date.now() - started, label, detail: text.slice(0, 300) }
        );
      }
    }
    throw lastErr || this.newError('UNKNOWN', 'فشل الطلب لسبب غير معروف.');
  },

  wait(ms) {
    return new Promise(r => setTimeout(r, ms));
  },

  httpError(status, payload, meta = {}) {
    const error = (payload && payload.error) || {};
    const detail = String(error.message || '');
    const info = (error.details || []).find(d => d && d.reason) || {};
    const reason = String(info.reason || error.status || '');
    const service = info.metadata && info.metadata.service;
    const retryAfter = meta.retryAfter || null;
    const base = { status, reason, detail, model: meta.model, ms: meta.ms, label: meta.label, service };

    /* حجب جغرافي صريح: Google ترفض موقع الشبكة الحالي */
    if (/user location is not supported|location is not supported for the api use/i.test(detail)) {
      const clean = detail.replace(/[.،]+$/, '');
      return this.newError(
        'REGION_BLOCK',
        'Google لا تسمح باستخدام Gemini من موقع شبكتك الحالي (' + (clean || 'User location is not supported') + '). المفتاح سليم، لكن الموقع غير مدعوم — سوريا مثلًا.',
        { ...base, hint: 'شغّل VPN بدولة مدعومة (ألمانيا، هولندا، أمريكا) بنفق كامل لا Split Tunneling، ثم أعد المحاولة. أو ضع رابط خدمة بديل من «إعدادات الشبكة».' }
      );
    }

    if (status === 403 && (reason === 'ACCESS_DENIED' || /permission denied on the service/i.test(detail))) {
      if (!this.hasKey()) {
        return this.newError('NO_KEY', 'أضف مفتاح Google AI أولًا. الطلب بلا مفتاح يرد عليه Google بـ403 Permission denied.', base);
      }
      const clean = detail.replace(/[.،]+$/, '');
      return this.newError(
        'REGION_BLOCK',
        'Google ترفض خدمة Gemini من اتصالك الحالي (' + (clean || 'Permission denied on the service') + '). هذا حجب على مستوى الخدمة وليس مفتاحك.',
        { ...base, hint: 'غيّر سيرفر الـVPN إلى دولة مدعومة (ألمانيا، هولندا، أمريكا)، وتأكد أن نطاق generativelanguage.googleapis.com يمر عبر النفق — لا تعتمد على Split Tunneling. أو استخدم رابط خدمة بديل من الإعدادات.' }
      );
    }
    if (status === 401 || (status === 400 && /api key not valid|api_key_invalid/i.test(detail))) {
      return this.newError('HTTP_401', 'المفتاح غير صالح. أعد نسخه من Google AI Studio وتأكد أنه مفتاح Gemini API.', base);
    }
    if (status === 403) {
      return this.newError('HTTP_403', 'المفتاح لا يملك صلاحية لهذا النموذج أو الخدمة.' + (detail ? ' (' + detail + ')' : ''), {
        ...base,
        hint: 'تأكد أن Generative Language API مفعّل في مشروع Google Cloud، وأن المفتاح من نفس المشروع.',
      });
    }
    if (status === 404) {
      return this.newError('HTTP_404', 'اسم النموذج «' + (meta.model || '') + '» غير موجود في حسابك.', {
        ...base,
        hint: 'افتح الإعدادات واضغط «اختبار الاتصال» لاختيار نموذج متاح، أو اكتب اسمًا مثل gemini-2.5-flash.',
      });
    }
    if (status === 429) {
      return this.newError('HTTP_429', 'خدمة Gemini ترفض الطلبات الآن (429).' + (detail ? ' ' + detail : ''), {
        ...base, retryAfter,
        hint: 'التطبيق يجرّب نموذجًا بديلًا تلقائيًا. إن تكرر، انتظر دقيقة وتحقق من حصتك في Google AI Studio.',
      });
    }
    if (status === 413) {
      return this.newError('HTTP_413', 'الملف كبير جدًا على الخادم. صوّر الصفحة بدقة أقل أو اضغطها.', base);
    }
    if (status === 503) {
      return this.newError('HTTP_503', 'خدمة Gemini مزدحمة الآن (503): ' + (detail || 'UNAVAILABLE'), {
        ...base,
        hint: 'هذا ازدحام مؤقت عند Google. التطبيق يجرّب نموذجًا بديلًا تلقائيًا، وإن فشلت كلها فانتظر دقيقة وأعد المحاولة.',
      });
    }
    if (status >= 500) {
      return this.newError('HTTP_' + status, 'خطأ مؤقت عند Google (' + status + '). أعد المحاولة بعد لحظات.', {
        ...base, hint: 'إذا تكرر، تحقق من حالة خدمات Google أو جرّب نموذجًا آخر.',
      });
    }
    return this.newError('HTTP_' + status, 'فشل الطلب (' + status + ')' + (detail ? ': ' + detail : '.'), {
      ...base,
      hint: 'راجع التفاصيل التقنية أدناه، أو أعد المحاولة بنموذج آخر.',
    });
  },

  /* ---------- تطبيق جمل المرحلة الثانية ---------- */
  applySentences(unit, payload, known) {
    const byKey = new Map();
    ((payload && payload.items) || []).forEach(it => {
      const key = String((it && it.en) || '').trim().toLowerCase();
      if (!key) return;
      byKey.set(key, Array.isArray(it.sentences) ? it.sentences : []);
    });

    const allowed = new Set(BASIC_WORDS);
    known.forEach(k => String(k || '').toLowerCase().split(/\s+/).forEach(x => x && allowed.add(x)));
    unit.words.forEach(w => wordForms(w).forEach(f => allowed.add(f.toLowerCase())));

    unit.words.forEach(w => {
      const raw = byKey.get(String(w.en).toLowerCase()) || [];
      const valid = [];
      raw.forEach(s => {
        const en = String((s && s.en) || '').replace(/\s+/g, ' ').trim();
        const ar = String((s && s.ar) || '').replace(/\s+/g, ' ').trim();
        if (!en || !ar) return;
        if (!sentenceHasWord(en, w.en, w.forms)) return;
        if (!this.isSimple(en, allowed)) return;
        if (valid.some(x => x.en.toLowerCase() === en.toLowerCase())) return;
        valid.push({ en, ar });
      });
      if (valid.length >= 1) {
        w.sentences = normalizeSentences({ sentences: valid }, w.en, w.forms);
      }
    });
  },

  isSimple(text, allowed) {
    if (/[\u0600-\u06FF]/.test(text)) return false;
    const words = text.replace(/[^A-Za-z'’\-\s]/g, ' ').split(/\s+/).filter(Boolean);
    if (words.length < 2 || words.length > 9) return false;
    let unknown = 0;
    const seen = new Set();
    words.forEach(raw => {
      const w = raw.toLowerCase().replace(/’/g, "'");
      if (seen.has(w)) return;
      seen.add(w);
      if (/^\d+$/.test(w)) return;
      if (allowed.has(w)) return;
      if (allowed.has(w.replace(/('s|s|ed|ing|er|est)$/, ''))) return;
      unknown += 1;
    });
    return unknown <= 3;
  },

  /* ---------- التحقق من المفتاح والشبكة ---------- */
  async probeModels(timeout) {
    if (!this.hasKey()) {
      throw this.newError('NO_KEY', 'أضف مفتاح Google AI أولًا ثم اختبر الاتصال.', {
        label: 'فحص خدمة Gemini',
        hint: 'بدون مفتاح يرد خادم Google بـ403 «Permission denied on the service» وهذا ليس حجب منطقة.',
      });
    }
    const started = Date.now();
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; try { ctrl.abort(); } catch (e) {} }, timeout || 20000);
    try {
      const res = await fetch(this.modelsUrl(), { signal: ctrl.signal });
      const raw = await res.text().catch(() => '');
      let json = null;
      try { json = raw ? JSON.parse(raw) : null; } catch (e) {}
      const ms = Date.now() - started;
      if (!res.ok) throw this.httpError(res.status, json, {
        model: this.settings().model, ms, label: 'فحص خدمة Gemini', raw,
      });
      const models = (json && json.models || [])
        .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map(m => String(m.name || '').replace(/^models\//, ''))
        .filter(Boolean);
      return { ok: true, status: res.status, ms, models };
    } catch (e) {
      if (e && e.code) {
        if (e.ms == null) e.ms = Date.now() - started;
        throw e;
      }
      if (timedOut) {
        throw this.newError('TIMEOUT', 'لم تستجب خدمة Gemini خلال ' + Math.round((timeout || 20000) / 1000) + ' ثانية.', {
          label: 'فحص خدمة Gemini', ms: Date.now() - started,
          hint: 'جرّب سيرفر VPN آخر، أو تحقق من اتصال الإنترنت.',
        });
      }
      throw this.newError('NETWORK', 'تعذّر الوصول إلى خدمة Gemini. الإنترنت أو الـVPN يمنع الطلب.', {
        label: 'فحص خدمة Gemini', ms: Date.now() - started, detail: String(e && e.message || e),
        hint: 'تأكد أن generativelanguage.googleapis.com يمر عبر الـVPN.',
      });
    } finally {
      clearTimeout(timer);
    }
  },

  async listModels() {
    const r = await this.probeModels(20000);
    return r.models;
  },

  async ping(model) {
    const m = model || this.settings().model;
    const payload = {
      contents: [{ role: 'user', parts: [{ text: 'Reply with exactly: ok' }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 8 },
    };
    const r = await this.withModelFallback(name => this.request(name, payload, {
      timeout: 30000, retries: 0, label: 'اختبار النموذج', plain: true,
    }), { model: m });
    return { ...r.value, model: r.model, requested: m, switched: !!r.switchedFrom };
  },

  async testConnection(model) {
    const m = model || this.settings().model;
    const out = { model: m, requested: m, base: this.base(), probe: null, ping: null, error: null };
    try {
      out.probe = await this.probeModels(20000);
    } catch (e) {
      out.error = e;
      return out;
    }
    try {
      const ping = await this.ping(m);
      out.ping = ping;
      out.model = ping.model;
      out.switched = ping.switched;
    } catch (e) {
      out.error = e;
    }
    return out;
  },

  /* ---------- النموذج التجريبي ---------- */
  demo() {
    return normalizeSource(JSON.parse(JSON.stringify(DEMO_SOURCE)));
  },

  /* ---------- مخطط المرحلة الأولى ---------- */
  extractSchema() {
    return {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        pageText: { type: 'STRING' },
        pageTranslation: { type: 'STRING' },
        units: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              words: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    en: { type: 'STRING' },
                    ar: { type: 'STRING' },
                    say: { type: 'STRING' },
                    forms: { type: 'ARRAY', items: { type: 'STRING' } },
                  },
                  required: ['en', 'ar', 'say', 'forms'],
                },
              },
            },
            required: ['title', 'words'],
          },
        },
        questions: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              q: { type: 'STRING' },
              options: { type: 'ARRAY', items: { type: 'STRING' } },
              answer: { type: 'INTEGER' },
            },
            required: ['q', 'options', 'answer'],
          },
        },
      },
      required: ['title', 'pageText', 'pageTranslation', 'units', 'questions'],
    };
  },

  extractPrompt(opts) {
    const kind = opts.kind === 'video'
      ? 'a YouTube video (use the full spoken English, not a summary)'
      : opts.kind === 'image'
        ? 'a photograph of a book page'
        : 'an English text';
    const note = opts.note ? `\nLearner note: ${opts.note}\n` : '';
    return `You are preparing a complete reading lesson for an Arabic-speaking absolute beginner.

SOURCE: ${kind}. Title hint: "${opts.title || ''}".${note}

TASK 1 — pageText:
Transcribe the complete English text exactly as it appears, in the original order. For an image, include every printed line on the page. For a video, give the core spoken passage (roughly 8 to 20 sentences), not a summary. Keep the original wording, spelling and punctuation.

TASK 2 — pageTranslation:
Write a complete, natural Arabic translation of pageText. Clean and grammatical Arabic. No emojis.

TASK 3 — units:
Teach EVERY distinct word that appears in pageText. Do not skip a single word, including short function words like "the", "a", "and", "is", "to". The learner must be able to read the page without meeting an unknown word.
- Lemmatize each word to its dictionary form: "plants" → "plant", "carried" → "carry", "better" → "good", "was" → "be".
- One entry per lemma. If the same lemma appears in several forms, list it once.
- "en": the lemma in lowercase (capitalize proper nouns).
- "ar": precise Arabic meaning in the context of this page.
- "say": an Arabic-letter pronunciation guide, e.g. "غاردن".
- "forms": every form of this word that actually appears in pageText, plus common inflections (maximum 5), e.g. ["plant", "plants", "planted"].
- Group the words in order of first appearance into units of 3 to 6 words (AT MOST 6). Every word must appear in exactly one unit. Keep each unit's words related to one small scene or idea when possible.
- Give each unit a short Arabic title that describes its theme, e.g. "صباح في الحديقة".

TASK 4 — questions:
Write 5 to 8 comprehension questions in Arabic about pageText. Each has exactly 3 short Arabic options and "answer" as the zero-based index of the correct option. Test understanding, not spelling.

IMPORTANT:
- pageText must contain every word you list. Never list a word that is absent from pageText.
- The units together must cover pageText without omissions.
- No emojis anywhere.
Return only the JSON object matching the schema.`;
  },

  /* ---------- مخطط المرحلة الثانية ---------- */
  sentencesSchema() {
    return {
      type: 'OBJECT',
      properties: {
        items: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              en: { type: 'STRING' },
              sentences: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    en: { type: 'STRING' },
                    ar: { type: 'STRING' },
                  },
                  required: ['en', 'ar'],
                },
              },
            },
            required: ['en', 'sentences'],
          },
        },
      },
      required: ['items'],
    };
  },

  sentencesPrompt(unit, known) {
    const targets = unit.words.map(w => `${w.en} (${w.ar})`).join(', ');
    const knownList = known.length
      ? known.slice(0, 200).join(', ')
      : 'NONE YET. Use only the basic words listed below and the words of this unit.';
    return `You write micro-sentences for an Arabic-speaking absolute beginner in English.

UNIT: ${unit.title}
TARGET WORDS (each needs its own 5 sentences): ${targets}
WORDS THE LEARNER ALREADY SAVED: ${knownList}
BASIC WORDS YOU MAY ALWAYS USE: ${BASIC_WORDS.join(', ')}

For EVERY target word, write EXACTLY 5 different English sentences.

Rules — follow all of them strictly:
1. Each sentence is 3 to 6 words long. Never more than 7 words.
2. The target word (or one of its forms) appears exactly once in each sentence.
3. Use only three kinds of words: (a) the target word, (b) words from this unit, (c) the learner's saved words, (d) the basic words listed above. Do not introduce any other difficult vocabulary.
4. Make every sentence extremely simple and natural. A beginner must understand it without a dictionary.
5. Vary the pattern across the 5 sentences: a statement, a negative, a question, a command, and a sentence with "I" or "The".
6. Give a short, simple Arabic translation for each sentence. Arabic must be clean, no emojis.
7. Keep "en" exactly as the target word given to you, and keep the target words in the same order.

Examples of the right level:
- "The garden is small."
- "I see two birds."
- "Do you like tea?"
- "She does not walk."

Return only the JSON object matching the schema.`;
  },
};
