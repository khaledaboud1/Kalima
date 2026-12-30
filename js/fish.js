/* =========================================================
   صوت Fish Audio: نطق بشري للكلمات والجمل الإنجليزية
   - المفتاح يُحفظ في متصفحك فقط داخل Store.s.fish
   - POST {base}/v1/tts  (Authorization: Bearer، model: s2.1-pro-free، JSON)
   - عند غياب المفتاح أو فشل أي طلب: نطق المتصفح المحلي تلقائيًا
   - ذاكرة مؤقتة لملفات الصوت حتى لا يتكرر الطلب لنفس النص
   ========================================================= */

const Fish = {
  defaultBase: 'https://api.fish.audio',
  defaultModel: 's2.1-pro-free',
  defaultVoice: '933563129e564b19a115bedd57b7406a',
  maxCache: 40,
  maxStoredCache: 120,
  timeoutMs: 20000,

  _seq: 0,
  _ctrl: null,
  _audio: null,
  _stopPlay: null,
  _cache: new Map(),
  _dbPromise: null,
  _warned: false,
  lastError: null,

  /* ---------- الإعدادات ---------- */
  settings() {
    if (!Store.s.fish || typeof Store.s.fish !== 'object') Store.s.fish = {};
    const f = Store.s.fish;
    if (typeof f.key !== 'string') f.key = '';
    /* نرحّل أي إعداد قديم s3-pro-free إلى النموذج المختار s2.1-pro-free */
    if (!f.model || f.model === 's3-pro-free') f.model = this.defaultModel;
    if (!f.voice) f.voice = this.defaultVoice;
    if (!f.base) f.base = this.defaultBase;
    return f;
  },

  save({ key, voice, model, base } = {}) {
    const f = this.settings();
    if (typeof key === 'string') f.key = key.trim();
    if (typeof voice === 'string') f.voice = voice.trim() || this.defaultVoice;
    if (typeof model === 'string') f.model = model.trim() || this.defaultModel;
    if (typeof base === 'string') {
      const clean = base.trim().replace(/\/+$/, '');
      f.base = /^https?:\/\//i.test(clean) ? clean : this.defaultBase;
    }
    this._warned = false;
    this.lastError = null;
    this.clearCache();
    Store.commit();
  },

  hasKey() {
    return !!this.settings().key;
  },

  base() {
    return (this.settings().base || this.defaultBase).replace(/\/+$/, '');
  },

  endpoint() {
    return this.base() + '/v1/tts';
  },

  clearCache() {
    try { this._cache.forEach(url => URL.revokeObjectURL(url)); } catch (e) {}
    this._cache.clear();
  },

  cacheKey(text) {
    const f = this.settings();
    return [f.base || this.defaultBase, f.model || this.defaultModel, f.voice || this.defaultVoice, text].join('\u001f');
  },

  openCacheDB() {
    if (this._dbPromise) return this._dbPromise;
    this._dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('IndexedDB unavailable'));
      const request = indexedDB.open('kalima.audio.v1', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio', { keyPath: 'key' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Audio cache unavailable'));
      request.onblocked = () => reject(new Error('Audio cache is blocked'));
    });
    this._dbPromise.catch(() => { this._dbPromise = null; });
    return this._dbPromise;
  },

  async cachedBlob(key) {
    try {
      const db = await this.openCacheDB();
      return await new Promise((resolve, reject) => {
        const req = db.transaction('audio', 'readonly').objectStore('audio').get(key);
        req.onsuccess = () => resolve(req.result && req.result.blob instanceof Blob ? req.result.blob : null);
        req.onerror = () => reject(req.error);
      });
    } catch (e) { return null; }
  },

  async saveCachedBlob(key, blob) {
    try {
      const db = await this.openCacheDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction('audio', 'readwrite');
        tx.objectStore('audio').put({ key, blob, savedAt: Date.now() });
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      const keys = await new Promise((resolve, reject) => {
        const tx = db.transaction('audio', 'readonly');
        const req = tx.objectStore('audio').getAll();
        req.onsuccess = () => resolve((req.result || []).sort((a, b) => a.savedAt - b.savedAt)
          .slice(0, Math.max(0, req.result.length - this.maxStoredCache)).map(row => row.key));
        req.onerror = () => reject(req.error);
      });
      if (keys.length) {
        const tx = db.transaction('audio', 'readwrite');
        const store = tx.objectStore('audio');
        keys.forEach(oldKey => store.delete(oldKey));
      }
    } catch (e) {}
  },

  /* ---------- إيقاف كل شيء ---------- */
  cancel() {
    this._seq += 1;
    if (this._ctrl) {
      try { this._ctrl.abort(); } catch (e) {}
      this._ctrl = null;
    }
    this.stopAudio();
    try { if (window.KalimaAndroid) window.KalimaAndroid.stopSpeaking(); } catch (e) {}
    try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) {}
  },

  stopAudio() {
    const a = this._audio;
    const stop = this._stopPlay;
    this._audio = null;
    this._stopPlay = null;
    if (a) {
      try { a.onended = null; a.onerror = null; a.pause(); } catch (e) {}
      try { a.removeAttribute('src'); a.load(); } catch (e) {}
    }
    if (stop) stop();
  },

  /* ---------- أدوات الخطأ ---------- */
  err(code, message, hint, extra) {
    const e = new Error(message);
    e.code = code;
    e.hint = hint || '';
    if (extra) Object.assign(e, extra);
    return e;
  },

  serverMessage(text) {
    const raw = String(text || '').trim();
    if (!raw) return '';
    try {
      const j = JSON.parse(raw);
      if (j && typeof j.message === 'string') return j.message.slice(0, 220);
      if (j && typeof j.error === 'string') return j.error.slice(0, 220);
    } catch (e) {}
    return raw.slice(0, 180);
  },

  statusHint(status) {
    if (status === 401 || status === 403) return 'المفتاح غير صالح أو لا يملك صلاحية الصوت. انسخ المفتاح من Fish Audio من جديد.';
    if (status === 402) return 'رصيد Fish Audio غير كافٍ لهذا الحساب.';
    if (status === 429) return 'Fish Audio يرفض الطلبات الآن (حدّ الاستخدام). انتظر قليلًا ثم أعد المحاولة.';
    if (status === 400) return 'الطلب غير مقبول. جرّب نصًا أقصر أو تحقق من معرّف الصوت.';
    if (status >= 500) return 'خطأ مؤقت عند Fish Audio. أعد المحاولة بعد لحظات.';
    return 'رد غير متوقع من Fish Audio.';
  },

  /* ---------- إحضار الصوت (مع ذاكرة مؤقتة) ---------- */
  async audioUrl(text) {
    const key = String(text || '').slice(0, 1200);
    const cacheKey = this.cacheKey(key);
    const cached = this._cache.get(cacheKey);
    if (cached) return cached;

    const savedBlob = await this.cachedBlob(cacheKey);
    if (savedBlob) {
      const url = URL.createObjectURL(savedBlob);
      this._cache.set(cacheKey, url);
      return url;
    }

    const f = this.settings();
    if (!f.key) {
      throw this.err('NO_KEY', 'لا يوجد مفتاح Fish Audio محفوظ.', 'أضف المفتاح من الملف ← صوت Fish Audio.');
    }

    const ctrl = new AbortController();
    this._ctrl = ctrl;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try { ctrl.abort(); } catch (e) {}
    }, this.timeoutMs);

    let res;
    try {
      res = await fetch(this.endpoint(), {
        method: 'POST',
        mode: 'cors',
        cache: 'no-store',
        headers: {
          Authorization: 'Bearer ' + f.key,
          'Content-Type': 'application/json',
          model: f.model,
        },
        body: JSON.stringify({
          text: key,
          reference_id: f.voice || this.defaultVoice,
          format: 'mp3',
        }),
        signal: ctrl.signal,
      });
    } catch (raw) {
      if (timedOut) {
        throw this.err('TIMEOUT', 'لم يصل صوت Fish Audio خلال ٢٠ ثانية.', 'الاتصال بطيء أو الخدمة تأخرت. أعد المحاولة أو استخدم النطق المحلي.');
      }
      if (raw && raw.name === 'AbortError') {
        const a = new Error('aborted');
        a.name = 'AbortError';
        throw a;
      }
      throw this.err('NETWORK', 'تعذّر الوصول إلى Fish Audio.', 'تحقق من الإنترنت أو من حجب الشبكة لنطاق api.fish.audio.');
    } finally {
      clearTimeout(timer);
      if (this._ctrl === ctrl) this._ctrl = null;
    }

    if (!res.ok) {
      let detail = '';
      try { detail = await res.text(); } catch (e) {}
      const msg = this.serverMessage(detail);
      throw this.err(
        'HTTP_' + res.status,
        msg || ('رفض Fish Audio الطلب (HTTP ' + res.status + ').'),
        this.statusHint(res.status),
        { status: res.status, detail }
      );
    }

    const type = res.headers.get('content-type') || '';
    if (!/audio|mpeg|octet-stream/i.test(type)) {
      let detail = '';
      try { detail = await res.text(); } catch (e) {}
      throw this.err('PARSE', 'وصل رد غير صوتي من Fish Audio.', 'تحقق من إعدادات الخدمة أو أعد المحاولة.', { detail });
    }

    let blob;
    try { blob = await res.blob(); } catch (e) {
      if (e && e.name === 'AbortError') {
        const a = new Error('aborted');
        a.name = 'AbortError';
        throw a;
      }
      throw this.err('PARSE', 'انقطع تنزيل ملف الصوت.', 'أعد المحاولة.');
    }
    if (!blob || !blob.size) {
      throw this.err('PARSE', 'وصل ملف صوت فارغ من Fish Audio.', 'أعد المحاولة.');
    }

    const url = URL.createObjectURL(blob);
    this._cache.set(cacheKey, url);
    this.saveCachedBlob(cacheKey, blob);
    while (this._cache.size > this.maxCache) {
      const first = this._cache.keys().next().value;
      const old = this._cache.get(first);
      this._cache.delete(first);
      try { URL.revokeObjectURL(old); } catch (e) {}
    }
    return url;
  },

  /* ---------- التشغيل ---------- */
  play(url) {
    return new Promise((resolve, reject) => {
      this.stopAudio();
      const a = new Audio(url);
      this._audio = a;
      let done = false;
      const finish = (ok, err) => {
        if (done) return;
        done = true;
        if (this._audio === a) this._audio = null;
        if (this._stopPlay === cancel) this._stopPlay = null;
        if (ok) resolve(true);
        else reject(err);
      };
      const cancel = () => finish(true);
      this._stopPlay = cancel;
      a.onended = () => finish(true);
      a.onerror = () => finish(false, this.err('PLAY', 'تعذّر تشغيل ملف الصوت.', 'قد يكون الملف تالفًا أو الصوت محجوبًا من المتصفح.'));
      const p = a.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => finish(false, this.err('PLAY', 'لم يسمح المتصفح بتشغيل الصوت.', 'اضغط زر السماع مرة أخرى، أو اسمح بالصوت لهذا الموقع.')));
      }
    });
  },

  warnOnce(e) {
    if (this._warned) return;
    this._warned = true;
    const code = e && e.code;
    const msg = (code === 'NETWORK' || code === 'TIMEOUT')
      ? 'تعذّر صوت Fish Audio — نستخدم النطق المحلي.'
      : (code === 'HTTP_401' || code === 'HTTP_403')
        ? 'مفتاح Fish Audio غير مقبول — نستخدم النطق المحلي.'
        : 'تعذّر صوت Fish Audio — نستخدم النطق المحلي.';
    toast(msg, 2800);
  },

  /* ---------- النطق: Fish أولًا ثم المحلي ---------- */
  async speak(text) {
    const clean = String(text == null ? '' : text).trim();
    if (!clean) return false;

    this.cancel();
    const seq = this._seq;

    if (this.hasKey()) {
      try {
        const url = await this.audioUrl(clean);
        if (seq !== this._seq) return false;
        await this.play(url);
        return true;
      } catch (e) {
        if (e && e.name === 'AbortError') return false;
        if (seq !== this._seq) return false;
        this.lastError = e;
        this.warnOnce(e);
      }
    }

    if (seq !== this._seq) return false;
    const ok = speakLocal(clean);
    if (!ok) {
      toast(this.hasKey()
        ? 'تعذّر تشغيل الصوت. تحقق من مفتاح Fish Audio في الملف.'
        : 'لا يوجد صوت متاح. أضف مفتاح Fish Audio من الملف.', 2800);
    }
    return ok;
  },

  /* ---------- اختبار من الإعدادات ---------- */
  async test() {
    const started = Date.now();
    this.cancel();
    try {
      const url = await this.audioUrl('Hello! This is your English voice from Fish Audio.');
      const ms = Date.now() - started;
      let played = false;
      try { await this.play(url); played = true; } catch (e) { played = false; }
      return { ok: true, ms, played, model: this.settings().model };
    } catch (e) {
      e.ms = Date.now() - started;
      throw e;
    }
  },
};

/* النطق الموحّد في كل التطبيق */
function speak(text, rate) {
  return Fish.speak(text, rate);
}
