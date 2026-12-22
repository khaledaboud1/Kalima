/* =========================================================
   جلسة المرحلة: بطاقة كلمة واحدة في كل مرة
   تذكّر ← اقلب ← قيّم نفسك (أعد / صعب / جيد / سهل)
   التقييم يحدّد موعد عودة الكلمة، والكلمات القديمة المستحقة
   تظهر مخلوطة مع كلمات المرحلة الجديدة.
   ========================================================= */

const RATE_LABELS = ['أعد', 'صعب', 'جيد', 'سهل'];
const RATE_HINTS = ['لم أتذكر', '', '', ''];

const Lesson = {
  st: null,

  /* ---------- بدء ---------- */
  start(sourceId, stageIndex) {
    const source = Curriculum.getSource(sourceId);
    if (!source) return;
    const stage = Curriculum.stagesOf(source).find(st => st.index === Number(stageIndex));
    if (!stage) return;

    const status = Curriculum.stageStatus(source.id, stage.index);
    if (status === 'done') { toast('هذه المرحلة مكتملة، لا يمكن إعادتها.'); return; }
    if (status === 'tomorrow') { toast('المرحلة التالية تفتح غدًا.'); return; }
    if (status !== 'current') { toast('أكمل المرحلة السابقة أولًا.'); return; }

    const session = Curriculum.stageSession(source, stage.index);
    if (!session.cards.length) { toast('لا توجد كلمات في هذه المرحلة.'); return; }
    this.begin({
      mode: 'stage',
      source,
      stage,
      cards: session.cards,
      newCount: session.newCount,
      reviewCount: session.reviewCount,
    });
  },

  startReview(sourceId) {
    let cards = [];
    let source = null;
    if (sourceId) {
      source = Curriculum.getSource(sourceId);
      if (!source) return;
      cards = Curriculum.dueWords(source, { limit: 30 }).map(x => ({
        word: x.word, key: x.key, isNew: false, sourceId, source, srs: x.srs,
      }));
    } else {
      cards = Curriculum.reviewSession(30);
    }
    if (!cards.length) { toast('لا كلمات مستحقة للمراجعة الآن.'); return; }
    this.begin({ mode: 'review', source, stage: null, cards, newCount: 0, reviewCount: cards.length });
  },

  startStageReview(sourceId, stageIndex) {
    const source = Curriculum.getSource(sourceId);
    if (!source) return;
    const stage = Curriculum.stagesOf(source).find(st => st.index === Number(stageIndex));
    if (!stage || !Curriculum.stageDone(sourceId, stage.index)) return;
    const cards = stage.words.map(word => ({
      word,
      key: Curriculum.srsKey(sourceId, word.en),
      isNew: false,
      sourceId,
      source,
      srs: Curriculum.srsOf(sourceId, word.en),
    }));
    this.begin({ mode: 'stage-review', source, stage, cards, newCount: 0, reviewCount: cards.length });
  },

  begin({ mode, source, stage, cards, newCount, reviewCount }) {
    this.st = {
      mode,
      source,
      stage,
      cards: cards.slice(),
      total: cards.length,
      idx: 0,
      flipped: false,
      answers: 0,
      results: [0, 0, 0, 0],
      newCount,
      reviewCount,
      again: 0,
      startedAt: Date.now(),
      finished: false,
    };
    const el = $('#lesson');
    el.classList.remove('hidden');
    el.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    this.render();
  },

  key() {
    const st = this.st;
    if (!st) return '';
    const card = st.cards[st.idx];
    return card ? card.key : '';
  },

  /* ---------- العرض ---------- */
  headHTML() {
    const st = this.st;
    const pct = Math.round((st.answers / Math.max(1, st.total)) * 100);
    const title = st.mode === 'stage-review'
      ? `مراجعة ${st.stage.title}`
      : st.mode === 'review' ? 'مراجعة الكلمات' : `المرحلة ${st.stage.number}`;
    const sub = st.mode === 'stage-review'
      ? `${st.source.title} · مراجعة اختيارية بلا تغيير لتقدم المرحلة`
      : st.mode === 'review'
        ? 'كلمات مستحقة من مكتبتك'
        : `${st.source.title} · ${st.newCount} جديدة${st.reviewCount ? ` · ${st.reviewCount} مراجعة` : ''}`;
    return `<div class="lesson-head">
      <button class="ls-x" id="lsClose" aria-label="إغلاق">${icon('x')}</button>
      <div class="ls-meta">
        <b>${esc(title)}</b>
        <small>${esc(sub)}</small>
      </div>
      <div class="progress"><div class="progress-fill" id="lsProg" style="width:${pct}%"></div></div>
      <span class="ls-count">${st.answers} / ${st.total}</span>
    </div>`;
  },

  render() {
    const st = this.st;
    if (!st) return;
    const card = st.cards[st.idx];
    if (!card) return this.finish();

    $('#lesson').innerHTML = `
      ${this.headHTML()}
      <div class="lesson-body" id="lsBody">
        <div class="srs-wrap">
          <div class="srs-top">
            <span class="srs-badge ${card.isNew ? 'new' : 'old'}">${card.isNew ? 'كلمة جديدة' : 'مراجعة'}</span>
            <span class="srs-stage">${esc(st.source ? st.source.title : '')}${st.stage ? ' · ' + esc(st.stage.title) : ''}</span>
          </div>
          ${st.flipped ? this.cardBack(card) : this.cardFront(card)}
        </div>
      </div>`;

    this.bindSpeak();
    const close = $('#lsClose');
    if (close) close.addEventListener('click', () => this.close());
    const flip = $('#srsFlip');
    if (flip) flip.addEventListener('click', () => this.flip());
    $$('[data-rate]').forEach(b => b.addEventListener('click', () => this.rate(Number(b.dataset.rate))));
  },

  cardFront(card) {
    const w = card.word;
    return `
      <div class="srs-card">
        <div class="srs-en" dir="ltr">${esc(w.en)}</div>
        <div class="srs-say">${esc(w.say || '')}</div>
        <div class="row center-x" style="gap:6px;margin-top:4px">
          <button class="speak-btn sm" data-say="${esc(w.en)}" aria-label="اسمع الكلمة">${icon('volume')}</button>
          <span class="muted" style="font-size:11.5px;font-weight:700">اسمع النطق</span>
        </div>
        <p class="srs-hint">تذكّر معناها… ثم اقلب البطاقة</p>
      </div>
      <button class="btn btn-lg srs-flip" id="srsFlip">${icon('book')} أظهر المعنى والجمل</button>`;
  },

  cardBack(card) {
    const w = card.word;
    const sentences = (w.sentences && w.sentences.length) ? w.sentences : fallbackSentences(w);
    const forms = (w.forms || []).filter(f => String(f).toLowerCase() !== String(w.en).toLowerCase());
    const hints = [0, 1, 2, 3].map(r => {
      const p = Store.previewRating(card.sourceId, w.en, r);
      return p.label;
    });
    return `
      <div class="srs-card is-back">
        <div class="srs-ar">${esc(w.ar)}</div>
        <div class="srs-en sm" dir="ltr">${esc(w.en)}</div>
        <div class="srs-say">${esc(w.say || '')}${forms.length ? ` · ${esc(forms.join(' · '))}` : ''}</div>
        <div class="srs-sents">
          ${sentences.map(s => `
            <div class="srs-sent">
              <button class="speak-btn xs" data-say="${esc(s.en)}" aria-label="اسمع الجملة">${icon('volume')}</button>
              <div>
                <p dir="ltr">${esc(s.en)}</p>
                <small>${esc(s.ar || '')}</small>
              </div>
            </div>`).join('')}
        </div>
      </div>
      <div class="rate-row">
        ${RATE_LABELS.map((label, r) => `
          <button class="rate-btn r${r}" data-rate="${r}">
            <b>${label}</b>
            <small>${r === 0 ? RATE_HINTS[0] + ' · ' : ''}${esc(hints[r])}</small>
          </button>`).join('')}
      </div>
      <p class="srs-tip">قيّم بصدق. «أعد» يعيد الكلمة في نفس الجلسة.</p>`;
  },

  bindSpeak() {
    $$('[data-say]').forEach(b => {
      b.addEventListener('click', () => speak(b.dataset.say));
    });
  },

  /* ---------- التفاعل ---------- */
  flip() {
    const st = this.st;
    if (!st || st.finished) return;
    st.flipped = true;
    this.render();
    Sfx.tap();
  },

  rate(rating) {
    const st = this.st;
    if (!st || st.finished || !st.flipped) return;
    const card = st.cards[st.idx];
    if (!card) return;

    Store.rateWord(card.sourceId, card.word.en, rating);
    st.results[rating] += 1;

    if (rating === 0) {
      st.again += 1;
      st.cards.push({ ...card, requeued: true });
      st.total = st.cards.length;
    } else {
      st.answers += 1;
    }

    st.idx += 1;
    st.flipped = false;
    Sfx.tap();

    if (st.idx >= st.cards.length) return this.finish();
    this.render();
  },

  /* ---------- النهاية ---------- */
  finish() {
    const st = this.st;
    if (!st || st.finished) return;
    st.finished = true;

    const elapsed = Math.max(1, Math.round((Date.now() - st.startedAt) / 60000));
    let streak = null;
    if (st.mode === 'stage' && st.stage) {
      streak = Store.noteStageDone(st.source.id, st.stage.index, {
        newCount: st.newCount,
        reviewCount: st.reviewCount,
      });
    } else {
      streak = Store.noteReview();
    }

    const source = st.source || (st.cards[0] && Curriculum.getSource(st.cards[0].sourceId));
    const allDone = source ? Curriculum.isSourceDone(source) : false;
    const next = source ? Curriculum.currentStage(source) : null;
    const tomorrow = source ? Curriculum.tomorrowStage(source) : null;
    const due = Curriculum.reviewStats().due;

    Sfx.complete();
    confetti(1500);

    let note = '';
    if (st.mode === 'review' || st.mode === 'stage-review') {
      note = 'الكلمات التي راجعتها عادت إلى ذاكرتك. ستظهر مجددًا في وقتها.';
    } else if (allDone) {
      note = 'أنهيت كل مراحل هذه الصفحة. كلماتها ستعود في المراجعات المستحقة.';
    } else if (tomorrow) {
      note = 'المرحلة التالية تفتح غدًا. لا تستعجل؛ الراحة جزء من الحفظ.';
    } else if (next) {
      note = 'يمكنك فتح المرحلة التالية من صفحة «اليوم».';
    }

    $('#lesson').innerHTML = `
      ${this.headHTML()}
      <div class="lesson-body summary-scroll">
        <div class="summary">
          <div class="summary-seal">${icon('check')}</div>
          <span class="summary-kicker">${st.mode === 'stage' ? 'مرحلة مكتملة' : 'مراجعة مكتملة'}</span>
          <h2>${st.mode === 'stage' ? 'أنهيت مرحلة اليوم' : 'ثبّتّ كلماتك القديمة'}</h2>
          <p class="sub">${note}</p>

          <div class="res-grid" style="margin-top:18px">
            <div class="res-card"><span class="rc-ico">${icon('star')}</span><b>${st.newCount || 0}</b><small>كلمة جديدة</small></div>
            <div class="res-card"><span class="rc-ico">${icon('target')}</span><b>${st.reviewCount || 0}</b><small>كلمة مراجعة</small></div>
            <div class="res-card"><span class="rc-ico">${icon('flame')}</span><b>${Store.displayStreak()}</b><small>سلسلة الأيام</small></div>
            <div class="res-card"><span class="rc-ico">${icon('clock')}</span><b>${elapsed}</b><small>دقيقة تقريبًا</small></div>
          </div>

          ${st.results[0] ? `<p class="srs-tip">أعدت ${st.results[0]} بطاقة في هذه الجلسة. هذا طبيعي في البداية.</p>` : ''}
          ${due ? `<p class="srs-tip">لديك ${due} كلمة مستحقة للمراجعة الآن.</p>` : ''}

          <div class="modal-actions" style="justify-content:center;margin-top:18px">
            ${due ? `<button class="btn btn-ghost" id="lsReview">راجع المستحق</button>` : ''}
            <button class="btn btn-lg" id="lsDone">إلى اليوم</button>
          </div>
        </div>
      </div>`;

    const x = $('#lsClose');
    if (x) x.addEventListener('click', () => this.hideAndRefresh());
    const done = $('#lsDone');
    if (done) done.addEventListener('click', () => this.hideAndRefresh());
    const rev = $('#lsReview');
    if (rev) rev.addEventListener('click', () => {
      const sid = source ? source.id : null;
      this.hide(false);
      this.startReview(sid);
    });
  },

  /* ---------- الإغلاق ---------- */
  close() {
    const st = this.st;
    if (!st) return this.hideAndRefresh();
    if (st.finished) return this.hideAndRefresh();
    if (st.answers === 0 && st.again === 0) return this.hideAndRefresh();

    confirmDialog({
      title: 'تخرج من المرحلة؟',
      text: 'ستُحفظ تقييماتك، لكن المرحلة لن تُسجل مكتملة. ستفتح من جديد في وقتها.',
      ok: 'نعم، اخرج',
      cancel: 'أكمل',
      danger: true,
      onOk: () => this.hideAndRefresh(),
    });
  },

  hide(refresh = true) {
    const el = $('#lesson');
    el.classList.add('hidden');
    el.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    this.st = null;
    if (refresh) App.refresh();
  },

  hideAndRefresh() {
    const st = this.st;
    const finished = !!(st && st.finished);
    this.hide(false);
    App.refresh();
    if (!finished) toast('حُفظت تقييماتك حتى الآن');
  },

  keyboard(e) {
    const st = this.st;
    if (!st) return;
    if (e.key === 'Escape') { this.close(); return; }
    if (e.key === ' ' || e.key === 'Enter') {
      if (!st.flipped) { e.preventDefault(); this.flip(); }
      return;
    }
    if (/^[1-4]$/.test(e.key) && st.flipped) {
      e.preventDefault();
      this.rate(Number(e.key) - 1);
    }
  },
};
