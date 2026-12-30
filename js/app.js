/* =========================================================
   التطبيق: اليوم، المكتبة، الاستيراد، الملف
   ========================================================= */

const NAV = [
  { id: 'learn', label: 'اليوم', short: 'اليوم', ico: 'home' },
  { id: 'live', label: 'المحادثة', short: 'المحادثة', ico: 'mic' },
  { id: 'library', label: 'المكتبة', short: 'المكتبة', ico: 'book' },
  { id: 'profile', label: 'الملف', short: 'الملف', ico: 'profile' },
];

const LIVE_LEVELS = [
  { id: 'A1', label: 'مبتدئ — كلمات وجمل قصيرة' },
  { id: 'A2', label: 'أساسي — محادثات يومية مألوفة' },
  { id: 'B1', label: 'متوسط — تواصل مستقل' },
  { id: 'B2', label: 'فوق المتوسط — نقاشات متنوعة' },
  { id: 'C1', label: 'متقدم — استخدام مرن' },
  { id: 'C2', label: 'إتقان — حصيلة واسعة' },
];
const LIVE_GOALS = [
  { id: 'today', label: 'كلمات اليوم' },
  { id: 'hard', label: 'مراجعة الكلمات الصعبة' },
  { id: 'free', label: 'محادثة حرة' },
];

const AV_COLORS = ['#B4522F', '#3E7D5B', '#6E4B63', '#A8740F', '#AF2F45', '#2B5C43'];
const KIND_LABEL = { image: 'صفحة مصوّرة', video: 'فيديو يوتيوب', text: 'نص' };

const App = {
  tab: 'learn',
  hero: null,
  viewBuddy: null,
  pending: null,
  libQuery: '',
  liveActive: false,
  liveBuddy: null,
  liveConnectPromise: null,

  init() {
    Store.init();
    if (window.KalimaAndroid && typeof window.KalimaAndroid.applyReminders === 'function') {
      try { window.KalimaAndroid.applyReminders(!!Store.s.reminders); } catch (e) {}
    }
    this.renderShell();
    this.go(location.hash.replace('#', '') || 'learn');
    Store.on(() => this.renderTop());
    setInterval(() => this.renderTop(), 60000);
    const noteUsage = () => {
      const stats = Curriculum.reviewStats();
      Store.noteUsage(stats.total > stats.learned || stats.due > 0);
    };
    setTimeout(noteUsage, 0);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) noteUsage(); });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') this.closeSourceMenus(true);
      Lesson.keyboard(e);
    });
    if (!Store.s.onboarded) {
      setTimeout(() => {
        if (Store.s.onboarded) return;
        if (!$('#modal').classList.contains('hidden')) return;
        this.onboarding();
      }, 500);
    }
  },

  /* ---------------- الهيكل ---------------- */
  renderShell() {
    $('#sidebar').innerHTML = `
      <div class="brand">
        <span class="brand-seal">${icon('logo')}</span>
        <span class="brand-txt"><b>كلمة</b><small>رفيقك في الإنجليزية</small></span>
      </div>
      <div class="side-nav-label">التنقّل</div>
      <div id="sideNav" class="side-nav" aria-label="أقسام التطبيق"></div>
      <div class="sidebar-spacer"></div>
      <div class="side-buddy-wrap">
        <div class="side-buddy" id="sideBuddy"></div>
        <div class="side-buddy-name">رفيق</div>
      </div>
      <div class="side-stats" id="sideStats"></div>`;

    $('#bottomnav').innerHTML = NAV.map(n =>
      `<button class="bn-item" data-tab="${n.id}">${icon(n.ico)}<span>${n.short}</span></button>`).join('');

    this.sideBuddy = Buddy.mount($('#sideBuddy'), {
      mood: 'idle',
      height: 138,
      compact: true,
      bubble: false,
      name: false,
      shape: 'cloud',
      color: '#DFA32B',
      acc: 'beret',
      interactive: true,
    });

    document.addEventListener('click', e => {
      const toggle = e.target.closest('[data-menu-toggle]');
      if (toggle) {
        const menu = toggle.closest('.source-menu');
        const open = !menu.classList.contains('open');
        this.closeSourceMenus();
        menu.classList.toggle('open', open);
        toggle.setAttribute('aria-expanded', String(open));
        return;
      }
      const sourceMenu = e.target.closest('.source-menu');
      if (sourceMenu) {
        const read = e.target.closest('[data-read]');
        const del = e.target.closest('[data-del]');
        if (e.target.closest('.source-menu-item')) this.closeSourceMenus();
        if (read) this.readPage(read.dataset.read);
        if (del) this.deleteSource(del.dataset.del);
      } else {
        this.closeSourceMenus();
      }
      const b = e.target.closest('[data-tab]');
      if (b) { this.go(b.dataset.tab); Sfx.tap(); }
    });
    this.bindSwipe();
    this.renderTop();
  },

  /* التنقل بين الأقسام بالسحب الأفقي (RTL: السحب لليسار = التالي، ولليمين = السابق) */
  bindSwipe() {
    const view = $('#view');
    if (!view) return;
    let start = null;
    const ignoreStart = target => {
      if (!target || !target.closest) return true;
      if (target.closest('input, textarea, select, [contenteditable="true"], [data-noswipe], .srs-card, .rate-row, .stage-strip, .imp-tabs, .voice-list')) return true;
      for (let el = target; el && el !== view; el = el.parentElement) {
        if (el.scrollWidth - el.clientWidth > 8) {
          const ox = getComputedStyle(el).overflowX;
          if (ox === 'auto' || ox === 'scroll') return true;
        }
      }
      return false;
    };
    view.addEventListener('touchstart', e => {
      start = null;
      if (e.touches.length !== 1) return;
      if (document.body.classList.contains('modal-open')) return;
      const modal = $('#modal');
      if (modal && !modal.classList.contains('hidden')) return;
      if (ignoreStart(e.target)) return;
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY, at: Date.now() };
    }, { passive: true });
    view.addEventListener('touchcancel', () => { start = null; }, { passive: true });
    view.addEventListener('touchend', e => {
      if (!start) return;
      const s = start;
      start = null;
      const t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      if (Date.now() - s.at > 800) return;
      if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
      if (this.tab === 'live' && this.liveActive) return;
      try { if (window.getSelection && String(window.getSelection()).length) return; } catch (err) {}
      const i = NAV.findIndex(n => n.id === this.tab);
      if (i < 0) return;
      /* في اتجاه RTL: الصفحة التالية تقع إلى اليسار، فالسحب لليسار = التالي */
      const dir = dx < 0 ? 1 : -1;
      const next = NAV[i + dir];
      if (!next) return;
      this.swipeDir = dir;
      this.go(next.id);
      Sfx.tap();
    }, { passive: true });
  },

  closeSourceMenus(restoreFocus = false) {
    $$('.source-menu.open').forEach(menu => {
      menu.classList.remove('open');
      const toggle = menu.querySelector('[data-menu-toggle]');
      toggle.setAttribute('aria-expanded', 'false');
      if (restoreFocus) toggle.focus();
    });
  },

  renderTop() {
    const s = Store.s;
    const streak = Store.displayStreak();
    const stats = Curriculum.reviewStats();
    const learned = stats.learned;

    const nav = NAV.map(n => `
      <button class="nav-item ${this.tab === n.id ? 'active' : ''}" data-tab="${n.id}">
        ${icon(n.ico)}<span>${n.label}</span>
        ${n.id === 'learn' && stats.due ? `<span class="badge">${stats.due > 99 ? '99+' : stats.due}</span>` : ''}
      </button>`).join('');
    const sideNav = $('#sideNav');
    if (sideNav) sideNav.innerHTML = nav;

    $$('#bottomnav .bn-item').forEach(b => b.classList.toggle('active', b.dataset.tab === this.tab));

    const tb = $('#topbar');
    if (tb) tb.innerHTML = `
      <div class="tb-brand">${icon('logo')}<span>كلمة</span></div>
      <div class="tb-page">${(NAV.find(n => n.id === this.tab) || NAV[0]).label}</div>
      <div class="tb-items">
        <button class="stat-chip flame" id="tbStreak" title="افتح تقويم الحماسة">${icon('flame')}<b>${streak}</b><small>${streakTail(streak)}</small></button>
        <button class="stat-chip due" id="tbDue" title="افتح الكلمات التي حان موعد مراجعتها">${icon('clock')}<b>${stats.due}</b><small>مراجعة</small></button>
      </div>`;
    const ts = $('#tbStreak');
    if (ts) ts.addEventListener('click', () => this.streakModal());
    const bd = $('#tbDue');
    if (bd) bd.addEventListener('click', () => {
      if (stats.due) Lesson.startReview();
      else toast('لا كلمات مستحقة الآن');
    });

    const statsHost = $('#sideStats');
    if (statsHost) statsHost.innerHTML = `
      <button class="stat-chip flame wide" id="sideStreak">${icon('flame')}<b>${streak}</b><small>${streakTail(streak)}</small></button>
      <div class="stat-chip gem wide">${icon('book')}<b dir="ltr">${learned} / ${stats.total}</b><small>كلمة تعلمتها</small></div>
      <div class="stat-chip due wide">${icon('clock')}<b>${stats.due}</b><small>للمراجعة</small></div>`;
    const ss = $('#sideStreak');
    if (ss) ss.addEventListener('click', () => this.streakModal());
  },

  go(tab) {
    if (!NAV.some(n => n.id === tab)) tab = 'learn';
    const previous = this.tab;
    this.tab = tab;
    try { history.replaceState(null, '', '#' + tab); } catch (e) {}
    if (previous === 'live' && tab !== 'live') this.leaveLive();
    if (tab === 'live' && previous === 'live' && this.liveActive) {
      this.renderTop();
      return;
    }
    this.renderTop();
    if (this.hero) { this.hero.destroy(); this.hero = null; }
    if (this.viewBuddy) { this.viewBuddy.destroy(); this.viewBuddy = null; }
    const v = $('#view');
    const slide = this.swipeDir || 0;
    this.swipeDir = 0;
    v.classList.remove('swipe-in-next', 'swipe-in-prev');
    if (slide) {
      void v.offsetWidth;
      v.classList.add(slide > 0 ? 'swipe-in-next' : 'swipe-in-prev');
      setTimeout(() => v.classList.remove('swipe-in-next', 'swipe-in-prev'), 300);
    }
    v.scrollTop = 0;
    window.scrollTo({ top: 0 });
    if (tab === 'library') this.viewLibrary(v);
    else if (tab === 'profile') this.viewProfile(v);
    else if (tab === 'live') this.viewLive(v);
    else this.viewLearn(v);
  },

  refresh() {
    this.renderTop();
    if (this.tab === 'live' && this.liveActive) return;
    this.go(this.tab);
  },

  /* ---------------- اليوم ---------------- */
  viewLearn(v) {
    const sources = Curriculum.sources();
    const stats = Curriculum.reviewStats();
    const streak = Store.displayStreak();
    const currents = sources
      .map(src => ({ src, stage: Curriculum.currentStage(src) }))
      .filter(x => x.stage);
    const tomorrows = sources
      .map(src => ({ src, stage: Curriculum.tomorrowStage(src) }))
      .filter(x => x.stage);
    const allDone = sources.length > 0 && currents.length === 0 && tomorrows.length === 0;

    const line = !sources.length
      ? 'صوّر صفحة من كتابك أو ألصق نصًا. سأستخرج كل كلمة، ثم نقسمها مراحل يومية من عشر كلمات، ونخلط الجديد مع القديم.'
      : currents.length
        ? `مرحلة اليوم جاهزة: كلمات جديدة مع كلمات قديمة مستحقة. اقرأ، اقلب البطاقة، وقيّم نفسك بصدق.`
        : tomorrows.length
          ? 'أكملت مرحلة اليوم. المرحلة التالية تفتح غدًا، والراحة جزء من الحفظ.'
          : 'أكملت كل مراحل صفحاتك. أضف صفحة جديدة، أو راجع الكلمات المستحقة.';

    v.innerHTML = `
      <section class="hero-panel">
        <div class="hero-copy">
          <span class="hero-kicker">${sources.length ? `مكتبتك · ${pageLabel(sources.length)} · ${wordLabel(stats.total)}` : 'ابدأ من صفحتك'}</span>
          <h1 class="hero-title">${sources.length
            ? (currents.length ? 'مرحلة اليوم<br>كلمات وجمل' : allDone ? 'أنهيت كل المراحل' : 'مرحلة اليوم تمّت')
            : 'صوّر صفحة…<br>ونعلّمك قراءتها'}</h1>
          <p class="hero-sub">${sources.length
            ? line
            : 'أضف صورة صفحة أو رابط يوتيوب أو نصًا. يستخرج Gemini كل كلمة بلا استثناء، ويكتب لكل كلمة خمس جمل بسيطة، ثم نقسمها مراحل يومية.'}</p>
          <div class="hero-cta">
            ${sources.length
              ? (currents.length
                ? `<button class="btn btn-lg" data-stage="${currents[0].src.id}:${currents[0].stage.index}">${icon('play')} ابدأ ${esc(currents[0].stage.title)}</button>`
                : `<button class="btn btn-lg" data-act="import">${icon('plus')} أضف صفحة جديدة</button>`)
              : `<button class="btn btn-lg" data-act="import">${icon('plus')} أضف صفحة أو فيديو</button>`}
            <button class="btn btn-ghost" data-act="${sources.length ? 'import' : 'demo'}">${sources.length ? 'صفحة جديدة' : 'جرّب صفحة نموذجية'}</button>
          </div>
          <div class="hero-badges">
            <span class="hero-badge">كل كلمة في الصفحة</span>
            <span class="hero-badge">مراحل من ١٠ كلمات</span>
            <span class="hero-badge">مراجعة تلقائية</span>
          </div>
        </div>
        <div class="hero-buddy" id="heroBuddy"></div>
      </section>

      <div class="stat-row">
        <div class="stat-card">
          <span class="sc-ico flame">${icon('flame')}</span>
          <div class="sc-body">
            <b>${dayLabel(streak)}</b>
            <small>${streak ? 'حافظ على السلسلة' : 'ابدأ سلسلتك اليوم'}</small>
          </div>
        </div>
        <div class="stat-card">
          <span class="sc-ico gem">${icon('book')}</span>
          <div class="sc-body">
            <b dir="ltr">${stats.learned} / ${stats.total}</b>
            <small>كلمة تعلمتها</small>
          </div>
        </div>
        <div class="stat-card">
          <span class="sc-ico brand">${icon('clock')}</span>
          <div class="sc-body">
            <b>${stats.due}</b>
            <small>${stats.due ? 'كلمة مستحقة للمراجعة' : 'لا مراجعات مستحقة'}</small>
          </div>
        </div>
       </div>
       <section class="practice-strip">
         <div class="level-mark">${icon('target')}</div>
         <div class="spacer"><b>مستواك التقديري: <span dir="ltr">${Curriculum.levelStats().id}</span> · ${Curriculum.levelStats().title}</b><small>${wordLabel(Curriculum.levelStats().learned)} ثبّتّها داخل التطبيق · ${Curriculum.levelStats().note}</small></div>
         <button class="btn btn-blue btn-sm" data-tab="live">${icon('mic')} محادثة إنجليزية</button>
       </section>`;

    this.hero = Buddy.mount($('#heroBuddy'), {
      mood: sources.length && currents.length ? 'explaining' : sources.length ? 'happy' : 'curious',
      say: line,
      height: 226,
      bubbleMax: 244,
      name: false,
      shape: 'cloud',
      color: '#DFA32B',
      acc: allDone ? 'gradcap' : 'beret',
      interactive: true,
      typing: true,
    });

    if (!sources.length) {
      v.insertAdjacentHTML('beforeend', `
        <div class="empty-steps">
          <div class="es-card">
            <span class="es-no">01</span>
            <span class="es-ico">${icon('image')}</span>
            <b>صوّر أو ألصق</b>
            <small>صفحة كتاب واضحة، أو رابط يوتيوب، أو نص إنجليزي جاهز.</small>
          </div>
          <div class="es-card">
            <span class="es-no">02</span>
            <span class="es-ico">${icon('wand')}</span>
            <b>كل الكلمات بلا استثناء</b>
            <small>Gemini يردّ الكلمات إلى أصلها، ويكتب لكل كلمة خمس جمل بسيطة، ويرتّبها بترتيب ظهورها.</small>
          </div>
          <div class="es-card">
            <span class="es-no">03</span>
            <span class="es-ico">${icon('book')}</span>
            <b>مرحلة كل يوم</b>
            <small>مراحل من ١٠ كلمات (أو ١٥ / ٢٠). كل مرحلة تخلط الجديد مع القديم المستحق، وتقيّم نفسك بعد كل بطاقة.</small>
          </div>
        </div>
        ${Store.s.devApi ? `
        <div class="ai-strip">
          <span class="ai-ico">${icon('key')}</span>
          <div class="spacer">
            <b>مفتاح Google AI</b>
            <small class="muted block">${AI.hasKey() ? 'محفوظ في متصفحك · النموذج ' + esc(AI.settings().model) : 'غير مضاف بعد. يمكنك التجربة بالصفحة النموذجية أولًا.'}</small>
          </div>
          <button class="btn btn-ghost btn-sm" data-act="settings">الإعدادات</button>
        </div>` : ''}`);
      $$('[data-act="import"]', v).forEach(b => b.addEventListener('click', () => this.openImport()));
      $$('[data-act="demo"]', v).forEach(b => b.addEventListener('click', () => this.demoPreview()));
      $$('[data-act="settings"]', v).forEach(b => b.addEventListener('click', () => this.aiSettings()));
      return;
    }

    v.insertAdjacentHTML('beforeend', `
      <div class="lib-bar">
        <span class="section-title" style="margin:0">صفحاتك</span>
        <span class="spacer"></span>
        <button class="btn btn-sm" data-act="import">${icon('plus')} صفحة جديدة</button>
      </div>
      <div class="day-list">
        ${sources.map(src => this.dayCard(src)).join('')}
      </div>
      ${stats.due ? `
        <div class="due-card">
          <span class="due-seal">${icon('clock')}</span>
          <div class="spacer">
            <b>${wordLabel(stats.due)} مستحقة للمراجعة</b>
            <small class="muted block">موعدها حان. راجعها الآن أو ستظهر داخل مراحل اليوم القادمة.</small>
          </div>
          <button class="btn btn-ghost btn-sm" data-review="">راجع الآن</button>
        </div>` : ''}`);

    $$('[data-act="import"]', v).forEach(b => b.addEventListener('click', () => this.openImport()));
    $$('[data-act="demo"]', v).forEach(b => b.addEventListener('click', () => this.demoPreview()));
    $$('[data-act="settings"]', v).forEach(b => b.addEventListener('click', () => this.aiSettings()));
    $$('[data-stage]').forEach(b => b.addEventListener('click', () => this.openStage(b.dataset.stage)));
    $$('[data-stage-review]').forEach(b => b.addEventListener('click', () => {
      const [sourceId, stageIndex] = b.dataset.stageReview.split(':');
      Lesson.startStageReview(sourceId, stageIndex);
    }));
    $$('[data-review]').forEach(b => b.addEventListener('click', () => Lesson.startReview(b.dataset.review || null)));
  },

  dayCard(src) {
    const stages = Curriculum.stagesOf(src);
    const prog = Curriculum.progress(src);
    const current = Curriculum.currentStage(src);
    const tomorrow = Curriculum.tomorrowStage(src);
    const palette = sourceColor(Number.isInteger(src.colorIndex) ? src.colorIndex : 0);

    let action = '';
    if (current) {
      const session = Curriculum.stageSession(src, current.index);
      action = `
        <div class="day-actions">
          <button class="btn btn-lg" data-stage="${src.id}:${current.index}">${icon('play')} ابدأ ${esc(current.title)}</button>
          <span class="day-note">${wordLabel(current.words.length)} جديدة${session.reviewCount ? ` + ${wordLabel(session.reviewCount)} مراجعة` : ''}</span>
        </div>`;
    } else if (tomorrow) {
      action = `
        <div class="day-actions">
          <button class="btn" disabled>${icon('clock')} المرحلة ${tomorrow.number} تفتح غدًا</button>
          <span class="day-note">أكملت مرحلة اليوم</span>
        </div>`;
    } else if (stages.length) {
      const due = Curriculum.dueCount(src);
      action = `
        <div class="day-actions">
          <span class="day-note">أكملت كل مراحل هذه الصفحة.</span>
          ${due ? `<button class="btn btn-ghost btn-sm" data-review="${src.id}">راجع ${wordLabel(due)} مستحقة</button>` : ''}
        </div>`;
    }

    return `
      <section class="day-card" style="--unit:${palette.color};--unit-dark:${palette.shadow}">
        <header class="day-head">
          <span class="day-seal">${icon('book')}</span>
          <div class="day-info">
            <h2>${esc(src.title)}</h2>
            <p>${wordLabel(Curriculum.sourceWords(src).length)} · ${stageLabel(stages.length)} · ${prog.done} / ${prog.total} مكتملة</p>
            <div class="bar src-bar"><i style="width:${prog.pct}%;background:${palette.color}"></i></div>
          </div>
          <div class="source-menu">
            <button class="btn-ico source-menu-toggle" type="button" data-menu-toggle aria-label="خيارات الصفحة ${esc(src.title)}" aria-expanded="false" aria-controls="source-options-${esc(src.id)}">${icon('more')}</button>
            <div class="source-menu-pop" id="source-options-${esc(src.id)}">
              ${src.sourceUrl ? `<a class="source-menu-item" href="${esc(src.sourceUrl)}" target="_blank" rel="noopener noreferrer">${icon('external')} المصدر الأصلي</a>` : `<button class="source-menu-item" data-read="${src.id}">${icon('book')} محتوى الصفحة</button>`}
              <button class="source-menu-item danger" data-del="${src.id}">${icon('trash')} حذف الصفحة</button>
            </div>
          </div>
        </header>
        ${this.stageStrip(src)}
        ${action}
      </section>`;
  },

  stageStrip(src) {
    const stages = Curriculum.stagesOf(src);
    if (!stages.length) return '';
    return `<div class="stage-strip">
      ${stages.map(st => {
        const status = Curriculum.stageStatus(src.id, st.index);
        const ico = status === 'done' ? 'check'
          : status === 'current' ? 'play'
          : status === 'tomorrow' ? 'clock'
          : 'lock';
        const label = status === 'done' ? 'تم'
          : status === 'tomorrow' ? 'غدًا'
          : status === 'locked' ? 'مقفلة'
          : 'الآن';
        return `<button class="stage-chip ${status}" ${status === 'current' ? `data-stage="${src.id}:${st.index}"` : status === 'done' ? `data-stage-review="${src.id}:${st.index}"` : 'disabled'} title="${esc(status === 'done' ? `راجع ${st.title}` : st.title)}" aria-label="${esc(status === 'done' ? `مراجعة ${st.title}` : `${st.title}، ${label}`)}">
          <span class="sc-no">${st.number}</span>
          <span class="sc-txt">${status === 'done' ? 'مراجعة' : label}</span>
          <span class="sc-ico">${icon(ico)}</span>
        </button>`;
      }).join('')}
    </div>`;
  },

  openStage(id) {
    const parts = String(id).split(':');
    const sourceId = parts[0];
    const index = Number(parts[1]);
    Lesson.start(sourceId, index);
  },

  /* ---------------- المكتبة ---------------- */
  viewLibrary(v) {
    v.innerHTML = `
      <div class="page-head">
        <div>
          <span class="hero-kicker">كل كلماتك في مكان واحد</span>
          <h1 class="page-title">المكتبة</h1>
          <p class="muted page-sub">صفحاتك، كلماتها، معانيها وجملها. اضغط أي كلمة لتراها كاملة.</p>
        </div>
        <button class="btn" data-act="import">${icon('plus')} صفحة جديدة</button>
      </div>

      <div class="lib-tools">
        <input class="type-box lib-search" id="libSearch" placeholder="ابحث بالعربية أو الإنجليزية…" value="${esc(this.libQuery)}">
        <span class="pill" id="libCount"></span>
      </div>

      <div id="libList"></div>`;

    $('#libSearch').addEventListener('input', e => {
      this.libQuery = e.target.value.trim();
      this.renderLibList();
    });
    $$('[data-act="import"]', v).forEach(b => b.addEventListener('click', () => this.openImport()));

    const list = $('#libList');
    list.addEventListener('click', e => {
      const w = e.target.closest('[data-word]');
      if (w) {
        const [sid, en] = w.dataset.word.split('|');
        this.openWord(sid, en);
        return;
      }
      const stage = e.target.closest('[data-stage]');
      if (stage) { this.openStage(stage.dataset.stage); return; }
    });

    this.renderLibList();
  },

  renderLibList() {
    const host = $('#libList');
    if (!host) return;
    const q = this.libQuery.toLowerCase();
    const dict = Curriculum.dictionary();
    let shown = 0;

    const html = dict.map(entry => {
      const src = entry.source;
      const words = entry.words.filter(w => {
        if (!q) return true;
        return String(w.en).toLowerCase().includes(q) || String(w.ar).toLowerCase().includes(q);
      });
      if (!words.length) return '';
      shown += words.length;
      const prog = Curriculum.progress(src);
      const palette = sourceColor(Number.isInteger(src.colorIndex) ? src.colorIndex : 0);
      return `
        <section class="lib-src" style="--unit:${palette.color};--unit-dark:${palette.shadow}">
          <header class="lib-src-head">
            <span class="day-seal">${icon('book')}</span>
            <div class="day-info">
              <h2>${esc(src.title)}</h2>
              <p>${wordLabel(entry.words.length)} · ${stageLabel(Curriculum.stagesOf(src).length)} · ${prog.done} / ${prog.total} مكتملة</p>
            </div>
             <div class="source-menu">
               <button class="btn-ico source-menu-toggle" type="button" data-menu-toggle aria-label="خيارات الصفحة ${esc(src.title)}" aria-expanded="false" aria-controls="source-options-${esc(src.id)}">${icon('more')}</button>
               <div class="source-menu-pop" id="source-options-${esc(src.id)}">
                 ${src.sourceUrl ? `<a class="source-menu-item" href="${esc(src.sourceUrl)}" target="_blank" rel="noopener noreferrer">${icon('external')} المصدر الأصلي</a>` : `<button class="source-menu-item" data-read="${src.id}">${icon('book')} محتوى الصفحة</button>`}
                 <button class="source-menu-item danger" data-del="${src.id}">${icon('trash')} حذف الصفحة</button>
               </div>
             </div>
          </header>
          <div class="word-grid">
            ${words.map(w => `
              <button class="word-chip ${w.learned ? 'learned' : ''}" data-word="${src.id}|${esc(w.en)}">
                <b dir="ltr">${esc(w.en)}</b>
                <small>${esc(w.ar)}</small>
                ${w.learned ? `<span class="wc-dot" aria-label="تعلمتها">${icon('check')}</span>` : ''}
              </button>`).join('')}
          </div>
        </section>`;
    }).join('');

    const count = $('#libCount');
    if (count) count.textContent = q ? `${shown} نتيجة` : wordLabel(Curriculum.totalWords());

    host.innerHTML = html || `
      <div class="empty-box">
        <span class="empty-ico">${icon('search')}</span>
        <b>${this.libQuery ? 'لا كلمة تطابق بحثك' : 'مكتبتك فارغة'}</b>
        <small>${this.libQuery ? 'جرّب كلمة أخرى بالعربية أو الإنجليزية.' : 'أضف صفحة من كتابك لتظهر كلماتها هنا.'}</small>
        <button class="btn btn-sm" data-act="import">${icon('plus')} أضف صفحة</button>
      </div>`;

    host.querySelectorAll('[data-act="import"]').forEach(b => b.addEventListener('click', () => this.openImport()));
  },

  openWord(sourceId, en) {
    const w = Curriculum.findWord(en, sourceId);
    if (!w) return;
    const r = w.srs;
    const sentences = (w.sentences && w.sentences.length) ? w.sentences : fallbackSentences(w);
    const forms = (w.forms || []).filter(f => String(f).toLowerCase() !== String(w.en).toLowerCase());
    const status = !r ? 'لم تظهر في مرحلة بعد'
      : r.learned ? 'تعلمتها'
      : 'قيد التعلم';
    const when = r && r.due
      ? (r.due <= Date.now() ? 'مستحقة الآن للمراجعة' : intervalLabel(Math.round((r.due - Date.now()) / DAY_MS)))
      : '';

    openModal(`
      <div class="word-modal">
        <div class="wm-head">
          <div>
            <h3 dir="ltr">${esc(w.en)}</h3>
            <p class="wm-ar">${esc(w.ar)}</p>
            <p class="wm-say">${esc(w.say || '')}${forms.length ? ` · ${esc(forms.join(' · '))}` : ''}</p>
          </div>
          <button class="speak-btn" data-say="${esc(w.en)}" aria-label="اسمع الكلمة">${icon('volume')}</button>
        </div>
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
        <p class="field-note">${esc(w.sourceTitle || '')} · ${status}${when ? ' · ' + esc(when) : ''}</p>
        <div class="modal-actions"><button class="btn" data-close>إغلاق</button></div>
      </div>`, {
      className: 'modal-wide',
      onMount(m) {
        m.querySelectorAll('[data-say]').forEach(b => b.addEventListener('click', () => speak(b.dataset.say)));
        m.querySelector('[data-close]').addEventListener('click', closeModal);
      },
    });
  },

  readPage(sourceId) {
    const src = Curriculum.getSource(sourceId);
    if (!src) return;
    openModal(`
      <div class="read-modal">
        <div class="imp-head">
          <span class="imp-seal">${icon('book')}</span>
          <div>
            <h3>${esc(src.title)}</h3>
            <p>${wordLabel(Curriculum.sourceWords(src).length)} · ${KIND_LABEL[src.kind] || 'نص'}</p>
          </div>
        </div>
        ${src.pageText ? `<div class="read-text"><p dir="ltr">${esc(src.pageText)}</p>${src.pageTranslation ? `<p class="read-ar">${esc(src.pageTranslation)}</p>` : ''}</div>` : ''}
        <div class="read-dict">
          ${Curriculum.sourceWords(src).map(w => `
            <button class="word-chip" data-word="${src.id}|${esc(w.en)}">
              <b dir="ltr">${esc(w.en)}</b><small>${esc(w.ar)}</small>
            </button>`).join('')}
        </div>
        <div class="modal-actions"><button class="btn" data-close>إغلاق</button></div>
      </div>`, {
      className: 'modal-wide',
      onMount: m => {
        m.querySelector('[data-close]').addEventListener('click', closeModal);
        m.querySelectorAll('.read-dict [data-word]').forEach(b => b.addEventListener('click', () => {
          const parts = b.dataset.word.split('|');
          this.openWord(parts[0], parts.slice(1).join('|'));
        }));
      },
    });
  },

  deleteSource(id) {
    const src = Curriculum.getSource(id);
    if (!src) return;
    confirmDialog({
      title: 'حذف الصفحة؟',
      text: `ستُحذف «${src.title}» وكل كلماتها وتقدمها. لا يمكن التراجع.`,
      ok: 'نعم، احذف',
      cancel: 'إلغاء',
      danger: true,
      face: 'gotcha',
      onOk: () => {
        Curriculum.removeSource(id);
        this.refresh();
        toast('حُذفت الصفحة');
      },
    });
  },

  /* ---------------- الملف ---------------- */
  viewProfile(v) {
    const s = Store.s;
    const stats = Curriculum.reviewStats();
    const level = Curriculum.levelStats();
    const sources = Curriculum.sources();
    const totalStages = sources.reduce((n, src) => n + Curriculum.stagesOf(src).length, 0);
    const doneStages = sources.reduce((n, src) => n + Curriculum.progress(src).done, 0);
    const dev = !!s.devApi;
    let notifBlocked = false;
    if (window.KalimaAndroid && typeof window.KalimaAndroid.hasNotificationPermission === 'function') {
      try { notifBlocked = !!s.reminders && !window.KalimaAndroid.hasNotificationPermission(); } catch (e) { notifBlocked = false; }
    }

    v.innerHTML = `
      <div class="profile-head">
        <div class="avatar big initials" style="--av:${avColor(s.name)}">${esc(initial(s.name))}</div>
        <div class="spacer">
          <h2>${esc(s.name)}</h2>
          <p class="muted">تعلّم الإنجليزية · ${wordLabel(stats.learned)} تعلمتها</p>
        </div>
        <button class="btn-ico" id="editName" aria-label="تعديل">${icon('edit')}</button>
      </div>

      <div class="stats-grid">
        <div class="stat-box"><span class="sb-ico flame">${icon('flame')}</span>
          <div><b>${Store.displayStreak()}</b><small>${streakTail(Store.displayStreak())}</small></div></div>
        <div class="stat-box"><span class="sb-ico teal">${icon('book')}</span>
          <div><b>${stats.learned}</b><small>${countTail(stats.learned, { one: 'كلمة تعلمتها', two: 'كلمتان تعلمتهما', few: 'كلمات تعلمتها' })}</small></div></div>
        <div class="stat-box"><span class="sb-ico brand">${icon('star')}</span>
          <div><b>${doneStages}</b><small>${countTail(doneStages, { one: 'مرحلة مكتملة', two: 'مرحلتان مكتملتان', few: 'مراحل مكتملة' })} من ${totalStages}</small></div></div>
        <div class="stat-box"><span class="sb-ico gold">${icon('clock')}</span>
          <div><b>${stats.due}</b><small>${countTail(stats.due, { one: 'كلمة مستحقة', two: 'كلمتان مستحقتان', few: 'كلمات مستحقة' })}</small></div></div>
      </div>

      <div class="profile-settings">
        <section class="settings-group" aria-labelledby="settings-library">
          <header class="settings-group-head"><h2 id="settings-library">المكتبة</h2><p>صفحاتك وكلماتك المحفوظة</p></header>
          <div class="card list-card">
            <div class="row pad">
              <span class="mini-ico">${icon('book')}</span>
              <div class="spacer"><b>الصفحات المحفوظة</b><small class="muted block">${pageLabel(sources.length)} · ${wordLabel(stats.total)} · ${stageLabel(totalStages)}</small></div>
              <button class="btn btn-ghost btn-sm" data-tab="library">افتح</button>
            </div>
          </div>
        </section>

        <section class="settings-group" aria-labelledby="settings-audio">
          <header class="settings-group-head"><h2 id="settings-audio">الصوت والنطق</h2><p>المؤثرات وصوت رفيق ونطق الكلمات والجمل</p></header>
          <div class="card list-card">
            <div class="row pad">
              <span class="mini-ico">${icon('volume')}</span>
              <div class="spacer"><b>الأصوات والمؤثرات</b><small class="muted block">أصوات الأزرار وإكمال المراحل</small></div>
              <button class="btn ${s.snd ? '' : 'btn-ghost'} btn-sm" id="toggleSnd" aria-label="الأصوات والمؤثرات" aria-pressed="${!!s.snd}">${s.snd ? 'مفعّلة' : 'مطفأة'}</button>
            </div>
            <div class="divider"></div>
            <div class="row pad">
              <span class="mini-ico gold">${icon('sparkle')}</span>
              <div class="spacer"><b>صوت رفيق</b><small class="muted block" id="buddyVoiceSummary">${esc(buddyVoiceLabel(s.buddyVoice))}</small></div>
              <button class="btn btn-ghost btn-sm" id="buddyVoiceBtn">اختيار</button>
            </div>
            ${dev ? `<div class="divider"></div>
            <div class="row pad">
              <span class="mini-ico green">${icon('volume')}</span>
              <div class="spacer"><b>صوت Fish Audio</b><small class="muted block">${Fish.hasKey() ? 'المفتاح محفوظ · نطق بشري للكلمات والجمل' : 'نطق الجهاز مفعّل · أضف مفتاح Fish لصوت بشري'}</small></div>
              <button class="btn btn-ghost btn-sm" id="fishBtn">إعدادات</button>
            </div>` : ''}
          </div>
        </section>

        <section class="settings-group" aria-labelledby="settings-level">
          <header class="settings-group-head"><h2 id="settings-level">مستوى الإنجليزية والمحادثة</h2><p>تقدير محلي يساعد في ضبط صعوبة المحادثة</p></header>
          <div class="card list-card">
            <div class="row pad">
              <span class="mini-ico gold">${icon('target')}</span>
              <div class="spacer"><b><span dir="ltr">${level.id}</span> · ${level.title}</b><small class="muted block">${wordLabel(level.learned)} مثبتة · ${level.note}</small></div>
              <button class="btn btn-ghost btn-sm" data-tab="live">${icon('mic')} ابدأ</button>
            </div>
            <div class="level-progress"><i style="width:${level.pct}%"></i></div>
          </div>
        </section>

        <section class="settings-group" aria-labelledby="settings-reminders">
          <header class="settings-group-head"><h2 id="settings-reminders">التذكير اليومي</h2><p>إشعار واحد في اليوم إن بقيت كلمات بانتظارك</p></header>
          <div class="card list-card">
            <div class="row pad">
              <span class="mini-ico">${icon('bell')}</span>
              <div class="spacer"><b>إشعارات «كلمة»</b><small class="muted block">${notifBlocked ? 'التنبيهات غير مسموحة من إعدادات الهاتف · اسمح بها ليصلك التذكير' : (s.reminders ? 'تصلك رسالة عند الظهر إذا لم تفتح التطبيق وبقيت كلمات' : 'التذكير اليومي متوقف')}</small></div>
              <button class="btn ${s.reminders ? '' : 'btn-ghost'} btn-sm" id="toggleReminders" aria-label="التذكير اليومي" aria-pressed="${!!s.reminders}">${s.reminders ? 'مفعّل' : 'مطفأ'}</button>
            </div>
          </div>
        </section>

        ${dev ? `
        <section class="settings-group" aria-labelledby="settings-ai">
          <header class="settings-group-head"><h2 id="settings-ai">الذكاء الاصطناعي</h2><p>قراءة الصفحات واستخراج الكلمات وكتابة الجمل</p></header>
          <div class="card list-card">
            <div class="row pad">
              <span class="mini-ico gold">${icon('key')}</span>
              <div class="spacer"><b>Google AI</b><small class="muted block">${AI.hasKey() ? 'المفتاح محفوظ · ' + esc(AI.settings().model) : 'أضف مفتاحك لتفعيل تحليل الصفحات'}</small></div>
              <button class="btn btn-ghost btn-sm" data-act="settings">إعدادات</button>
            </div>
          </div>
        </section>` : ''}

        <div class="settings-adv">
          <button class="btn btn-ghost settings-adv-btn" id="advToggle" type="button" aria-expanded="false" aria-controls="advPanel">
            ${icon('sliders')}<span>الخيارات المتقدمة</span><span class="adv-chev">${icon('chevron')}</span>
          </button>
          <div class="settings-adv-panel hidden" id="advPanel">
            <section class="settings-group settings-group-data" aria-labelledby="settings-data">
              <header class="settings-group-head"><h2 id="settings-data">إدارة البيانات</h2><p>إعادة ضبط التعلّم أو حذف محتوى المكتبة</p></header>
              <div class="card list-card">
                <div class="row pad">
                  <span class="mini-ico red">${icon('x')}</span>
                  <div class="spacer"><b>إعادة ضبط التقدم</b><small class="muted block">تحتفظ بصفحاتك وإعداداتك، وتُصفَّر المراحل والمراجعة والسلسلة</small></div>
                  <button class="btn btn-ghost btn-sm" id="resetBtn">تصفير</button>
                </div>
                <div class="divider"></div>
                <div class="row pad">
                  <span class="mini-ico red">${icon('trash')}</span>
                  <div class="spacer"><b>مسح المكتبة</b><small class="muted block">حذف كل الصفحات وكل الكلمات</small></div>
                  <button class="btn btn-ghost btn-sm" id="clearLib">مسح</button>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
      <p class="center muted" style="font-size:12px;font-weight:700;margin-top:18px">كلمة · نسخة مبسّطة · جميع الرسوم أصلية</p>`;

    $('#editName').addEventListener('click', () => this.editName());
    $('#toggleSnd').addEventListener('click', () => {
      Store.s.snd = !Store.s.snd;
      Store.commit();
      this.refresh();
    });
    const voiceBtn = $('#buddyVoiceBtn');
    if (voiceBtn) voiceBtn.addEventListener('click', () => this.buddyVoiceSettings());
    const fishBtn = $('#fishBtn');
    if (fishBtn) fishBtn.addEventListener('click', () => this.fishSettings());
    const remBtn = $('#toggleReminders');
    if (remBtn) remBtn.addEventListener('click', () => this.toggleReminders());
    const advToggle = $('#advToggle');
    const advPanel = $('#advPanel');
    if (advToggle && advPanel) advToggle.addEventListener('click', () => {
      const open = advPanel.classList.contains('hidden');
      advPanel.classList.toggle('hidden', !open);
      advToggle.setAttribute('aria-expanded', String(open));
      advToggle.classList.toggle('is-open', open);
      Sfx.tap();
    });
    $('#resetBtn').addEventListener('click', () => {
      confirmDialog({
        title: 'إعادة ضبط التقدم؟',
        text: 'ستُصفَّر المراحل والمراجعات والسلسلة، وتبقى صفحاتك وإعداداتك.',
        ok: 'نعم، صفّر التقدم',
        cancel: 'إلغاء',
        danger: true,
        onOk: () => {
          Store.resetProgress();
          this.refresh();
          toast('تمت إعادة ضبط التقدم');
        },
      });
    });
    $('#clearLib').addEventListener('click', () => {
      confirmDialog({
        title: 'مسح المكتبة كلها؟',
        text: 'ستُحذف كل الصفحات وكل الكلمات والتقدم. لا رجعة بعد هذا.',
        ok: 'نعم، امسح المكتبة',
        cancel: 'إلغاء',
        danger: true,
        onOk: () => {
          Store.resetAll();
          this.refresh();
          toast('مُسحت المكتبة');
        },
      });
    });
    $$('[data-act="settings"]', v).forEach(b => b.addEventListener('click', () => this.aiSettings()));
  },

  toggleReminders() {
    const next = !Store.s.reminders;
    Store.s.reminders = next;
    Store.commit();
    if (window.KalimaAndroid && typeof window.KalimaAndroid.setReminders === 'function') {
      try { window.KalimaAndroid.setReminders(next); } catch (e) {}
    }
    this.refresh();
    toast(next ? 'فُعّل التذكير اليومي' : 'أُوقف التذكير اليومي');
  },

  buddyVoiceSettings() {
    const current = Store.s.buddyVoice || 'calm';
    const sample = 'أهلاً! أنا رفيقك. هيا نحفظ كلمات جديدة معًا.';
    const rows = [{ id: 'off', label: 'بدون صوت', desc: 'رفيق يكتب كلامه ولا ينطقه' }].concat(BUDDY_VOICES.map(v => ({ id: v.id, label: v.label, desc: v.desc })));
    openModal(`
      <div class="imp settings">
        <div class="imp-head">
          <span class="imp-seal">${icon('sparkle')}</span>
          <div>
            <h3>صوت رفيق</h3>
            <p>اختر نبرة صوت رفيق. اضغط أي خيار لتجربته، وسيُستخدم حيثما تكلّم رفيق داخل التطبيق.</p>
          </div>
        </div>
        <div class="voice-list" role="radiogroup" aria-label="صوت رفيق">
          ${rows.map(r => `
            <button type="button" class="voice-opt ${r.id === current ? 'on' : ''}" data-voice="${r.id}" role="radio" aria-checked="${r.id === current ? 'true' : 'false'}">
              <span class="vo-ico">${icon(r.id === 'off' ? 'x' : 'volume')}</span>
              <span><b>${esc(r.label)}</b><small>${esc(r.desc)}</small></span>
              <span class="vo-check">${r.id === current ? icon('check') : ''}</span>
            </button>`).join('')}
        </div>
        <div class="imp-actions">
          <button class="btn btn-ghost" id="voiceClose">إغلاق</button>
        </div>
        <p class="field-note center">النطق يستخدم محرّك الصوت العربي في جهازك. إن لم يكن متاحًا يبقى اختيارك محفوظًا دون صوت.</p>
      </div>`, {
      className: 'modal-wide',
      focus: false,
      onMount: m => {
        m.querySelectorAll('[data-voice]').forEach(btn => btn.addEventListener('click', () => {
          const id = btn.dataset.voice;
          Store.s.buddyVoice = id;
          Store.commit();
          m.querySelectorAll('[data-voice]').forEach(b => {
            const on = b.dataset.voice === id;
            b.classList.toggle('on', on);
            b.setAttribute('aria-checked', String(on));
            b.querySelector('.vo-check').innerHTML = on ? icon('check') : '';
          });
          renderIcons(m);
          const summary = $('#buddyVoiceSummary');
          if (summary) summary.textContent = buddyVoiceLabel(id);
          if (id === 'off') {
            stopBuddyVoice();
          } else {
            stopBuddyVoice();
            speakBuddy(sample, { profile: buddyVoiceProfile(id) });
          }
        }));
        m.querySelector('#voiceClose').addEventListener('click', closeModal);
      },
    });
  },

  /* يفهم الاسم المكتوب: إذا انتهى بـ api يُفتح قسم المطوّر ويُزال من الاسم المعروض */
  applyNameInput(raw) {
    const value = String(raw == null ? '' : raw).trim().replace(/\s+/g, ' ');
    if (!value) return false;
    const m = value.match(/^(.*?)[\s_\-]*api$/i);
    if (m) {
      Store.s.devApi = true;
      const clean = m[1].trim();
      if (clean) Store.s.name = clean;
      return true;
    }
    Store.s.name = value;
    return false;
  },

  editName() {
    dialog(`
      <h3>اسمك</h3>
      <p>سيظهر في الملف الشخصي.</p>
      <input class="type-box" id="nameInput" value="${esc(Store.s.name)}" maxlength="32" style="margin-top:14px;text-align:center">
      <div class="modal-actions"><button class="btn" data-act="save">حفظ</button></div>`, {
      face: 'skeptic',
      line: 'اكتب اسمك كما تحب أن أراك به.',
      height: 104,
      onMount(m) {
        const input = m.querySelector('#nameInput');
        const save = () => {
          const unlocked = App.applyNameInput(input.value);
          Store.commit();
          closeModal();
          App.refresh();
          if (unlocked) toast('ظهرت الإعدادات المتقدمة');
        };
        m.querySelector('[data-act="save"]').addEventListener('click', save);
        input.addEventListener('keydown', e => { if (e.key === 'Enter') save(); });
      },
    });
  },

  streakModal() {
    const s = Store.s;
    const days = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];
    const today = dayKey();
    const month = new Date(today + 'T12:00:00');
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const activeDays = Store.activityDays();
    const cells = days.map(d => `<span class="calendar-weekday">${d}</span>`);
    for (let i = 0; i < first.getDay(); i++) cells.push('<span class="calendar-empty"></span>');
    for (let i = 1; i <= count; i++) {
      const d = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
      const active = activeDays.has(d);
      cells.push(`<span class="calendar-day ${active ? 'on' : ''} ${d === today ? 'today' : ''}"><b>${i}</b>${active ? icon('check') : ''}</span>`);
    }
    dialog(`
      <h3>${streakTitle(Store.displayStreak())}</h3>
      <p>${Store.displayStreak() ? 'كل يوم تكمل فيه مرحلة تزيد السلسلة. لا تكسرها.' : 'أكمل مرحلة اليوم لتبدأ سلسلتك.'}</p>
      <div class="calendar-title">${month.toLocaleDateString('ar', { month: 'long', year: 'numeric' })}</div>
      <div class="calendar-grid">${cells.join('')}</div>
      <div class="modal-actions"><button class="btn btn-ghost" data-act="close">إغلاق</button></div>`, {
      face: 'thinking',
      line: 'السلسلة ليست عقابًا. هي مجرد أثر لأيامك الجيدة.',
      height: 108,
      onMount(m) {
        m.querySelector('[data-act="close"]').addEventListener('click', closeModal);
      },
    });
  },

  /* ---------------- المحادثة الصوتية ---------------- */
  viewLive(v) {
    this.liveActive = false;
    if (this.liveBuddy) { try { this.liveBuddy.destroy(); } catch (e) {} this.liveBuddy = null; }
    const level = Curriculum.levelStats();
    const hasKey = AI.hasKey();
    const dev = !!Store.s.devApi;
    v.innerHTML = `
      <section class="live-hero">
        <span class="hero-kicker">Gemini Live 1 · صوت مباشر</span>
        <h1 class="hero-title">تحدّث الإنجليزية<br>بصوتك</h1>
        <p class="hero-sub">اختر مستواك وهدف الجلسة. سأستمع إليك وأردّ بصوت إنجليزي مناسب، وأصحّح لك بهدوء. المحادثة نفسها بالإنجليزية فقط، وكل الإعدادات هنا بالعربية.</p>
      </section>
      <section class="card live-session live-setup-card" id="livePanel">
        <div class="imp-head">
          <span class="imp-seal">${icon('mic')}</span>
          <div><h3>إعداد المحادثة</h3><p>اختر المستوى والهدف، ثم اضغط «ابدأ المحادثة».</p></div>
        </div>
        <div class="live-field">
          <label class="field-label" for="liveLevel">مستواك في الإنجليزية</label>
          <select class="type-box live-select" id="liveLevel">
            ${LIVE_LEVELS.map(x => `<option value="${x.id}" ${x.id === level.id ? 'selected' : ''}>${x.id} · ${esc(x.label)}</option>`).join('')}
          </select>
        </div>
        <div class="live-field">
          <label class="field-label" for="liveGoal">هدف الجلسة</label>
          <select class="type-box live-select" id="liveGoal">
            ${LIVE_GOALS.map(x => `<option value="${x.id}">${esc(x.label)}</option>`).join('')}
          </select>
        </div>
        <div class="live-field">
          <label class="field-label" for="liveContext">موضوع تريد التحدث عنه (اختياري)</label>
          <textarea class="type-box live-context" id="liveContext" rows="2" placeholder="مثال: طلب قهوة، السفر، العمل، أو يومي"></textarea>
        </div>
        <p class="field-note">${hasKey ? 'المفتاح جاهز. سيُطلب السماح بالميكروفون عند أول حديث، والمحادثة بالإنجليزية فقط.' : (dev ? 'أضف مفتاح Google AI أولًا من الإعدادات لتعمل المحادثة الصوتية.' : 'المحادثة الصوتية تحتاج تفعيل خدمة Google AI على هذا الجهاز.')}</p>
        <div class="live-setup-actions">
          <button class="btn btn-lg" id="liveStart">${icon('mic')} ابدأ المحادثة</button>
          ${hasKey || !dev ? '' : `<button class="btn btn-ghost" data-act="settings">${icon('key')} إضافة المفتاح</button>`}
        </div>
      </section>`;
    v.querySelector('#liveStart').addEventListener('click', () => this.startLiveFromSetup());
    const settingsBtn = v.querySelector('[data-act="settings"]');
    if (settingsBtn) settingsBtn.addEventListener('click', () => this.aiSettings());
  },

  startLiveFromSetup() {
    if (!AI.hasKey()) {
      toast('أضف مفتاح Google AI من الإعدادات أولًا');
      return;
    }
    const levelEl = $('#liveLevel');
    const goalEl = $('#liveGoal');
    const contextEl = $('#liveContext');
    if (!levelEl || !goalEl) return;
    const goal = goalEl.value;
    let words = [];
    if (goal === 'hard') words = Curriculum.hardWords(10).map(x => x.word.en);
    if (goal === 'today') {
      Curriculum.sources().forEach(src => {
        const stage = Curriculum.currentStage(src);
        if (stage) words.push(...stage.words.map(w => w.en));
      });
    }
    const levelMeta = LIVE_LEVELS.find(x => x.id === levelEl.value) || LIVE_LEVELS[0];
    const goalMeta = LIVE_GOALS.find(x => x.id === goal) || LIVE_GOALS[0];
    this.startLiveSession({
      level: levelMeta.id,
      levelLabel: levelMeta.label,
      goal: goal === 'today' ? "today's words" : goal === 'hard' ? 'difficult words' : 'free conversation',
      goalTitle: goalMeta.label,
      context: contextEl ? contextEl.value.trim() : '',
      words: words.slice(0, 12),
    });
  },

  startLiveSession(options) {
    const panel = $('#livePanel');
    if (!panel) return;
    this.leaveLive();
    this.liveActive = true;
    panel.innerHTML = `
      <div class="live-head">
        <span class="imp-seal">${icon('mic')}</span>
        <div class="spacer"><h3>المحادثة الصوتية</h3><p id="liveStatus" role="status">جارٍ تجهيز الجلسة…</p></div>
        <button class="btn btn-ghost btn-sm" id="liveEnd">${icon('x')} إنهاء</button>
      </div>
      <div class="live-buddy" id="liveBuddy"></div>
      <div class="live-transcript" id="liveTranscript" aria-live="polite">
        <p class="live-empty">ستظهر عبارات المحادثة هنا أثناء حديثك.</p>
      </div>
      <div class="live-actions">
        <button class="btn btn-lg" id="liveMic">${icon('mic')} ابدأ التحدث</button>
        <button class="btn btn-ghost" id="liveGreet">${icon('sparkle')} اطلب من المعلّم أن يبدأ</button>
      </div>
      <p class="field-note center">المحادثة بالإنجليزية فقط · ${esc(options.level)} ${esc(options.levelLabel)} · ${esc(options.goalTitle)}</p>`;

    const statusEl = panel.querySelector('#liveStatus');
    const transcript = panel.querySelector('#liveTranscript');
    const mic = panel.querySelector('#liveMic');
    const greet = panel.querySelector('#liveGreet');
    const end = panel.querySelector('#liveEnd');

    const setStatus = text => { if (statusEl && statusEl.isConnected) statusEl.textContent = text; };
    let userLine = null;
    let modelLine = null;
    const addDelta = (who, text) => {
      if (!text || !transcript || !transcript.isConnected) return;
      const empty = transcript.querySelector('.live-empty');
      if (empty) empty.remove();
      let line = who === 'model' ? modelLine : userLine;
      if (!line || !line.isConnected) {
        const p = document.createElement('p');
        p.className = `live-line ${who}`;
        const label = document.createElement('b');
        label.textContent = who === 'model' ? 'المعلّم' : 'أنت';
        const body = document.createElement('span');
        body.dir = 'ltr';
        p.appendChild(label);
        p.appendChild(body);
        transcript.appendChild(p);
        line = p;
        if (who === 'model') modelLine = p;
        else userLine = p;
      }
      line.querySelector('span').textContent += text;
      transcript.scrollTop = transcript.scrollHeight;
    };
    const resetTurn = () => { userLine = null; modelLine = null; };
    let hadError = false;
    const syncMic = (on, silent) => {
      if (!mic || !mic.isConnected) return;
      mic.classList.toggle('btn-red', on);
      mic.innerHTML = `${icon('mic')} ${on ? 'أوقف التحدث' : 'ابدأ التحدث'}`;
      if (silent) return;
      if (on) setStatus('أستمع إليك… تحدث بالإنجليزية.');
      else if (LiveChat.isConnected()) setStatus('الميكروفون متوقف. اضغط «ابدأ التحدث» للمتابعة.');
      else setStatus('المحادثة متوقفة. اضغط «ابدأ التحدث» لإعادة الاتصال.');
    };

    const handlers = {
      open: () => { hadError = false; resetTurn(); setStatus('متصل. اضغط «ابدأ التحدث» ثم تحدث بالإنجليزية.'); },
      mic: on => syncMic(on),
      userText: text => addDelta('user', text),
      modelText: text => addDelta('model', text),
      turnComplete: resetTurn,
      goAway: () => setStatus('ستنتهي الجلسة بعد قليل. يمكنك إعادة الاتصال عند انتهائها.'),
      error: err => { hadError = true; setStatus((err && err.message) || 'تعذّر الاتصال بـ Gemini Live.'); },
      close: () => { if (this.liveActive && !hadError) setStatus('انتهت جلسة المحادثة. اضغط «ابدأ التحدث» لإعادة الاتصال.'); },
    };

    this.liveConnect = () => {
      if (LiveChat.isConnected()) return Promise.resolve();
      if (!this.liveConnectPromise) {
        this.liveConnectPromise = LiveChat.connect(options, handlers)
          .finally(() => { this.liveConnectPromise = null; });
      }
      return this.liveConnectPromise;
    };

    mic.addEventListener('click', async () => {
      if (LiveChat.isMicOn()) { LiveChat.stopMic(); return; }
      mic.disabled = true;
      try {
        if (!LiveChat.isConnected()) setStatus('جارٍ الاتصال بـ Gemini Live…');
        await this.liveConnect();
        setStatus('جارٍ تشغيل الميكروفون…');
        await LiveChat.startMic();
      } catch (err) {
        setStatus((err && err.message) || 'تعذّر بدء المحادثة. حاول مرة أخرى.');
      } finally {
        mic.disabled = false;
        syncMic(LiveChat.isMicOn(), true);
      }
    });

    greet.addEventListener('click', async () => {
      greet.disabled = true;
      try {
        if (!LiveChat.isConnected()) {
          setStatus('جارٍ الاتصال بـ Gemini Live…');
          await this.liveConnect();
        }
        if (LiveChat.sendText('Please greet me in English and ask one simple question suitable for my level.')) {
          setStatus('أرسلت طلب البدء. استمع إلى رد المعلّم.');
        } else {
          setStatus('لم يكتمل الاتصال بعد. حاول مرة أخرى.');
        }
      } catch (err) {
        setStatus((err && err.message) || 'تعذّر إرسال الرسالة.');
      } finally { greet.disabled = false; }
    });

    end.addEventListener('click', () => {
      this.leaveLive();
      if (this.tab === 'live') this.viewLive($('#view'));
    });

    this.liveBuddy = Buddy.mount(panel.querySelector('#liveBuddy'), {
      mood: 'curious',
      height: 116,
      bubble: false,
      still: true,
      name: false,
      interactive: false,
    });

    setStatus('جارٍ الاتصال بـ Gemini Live…');
    this.liveConnect().catch(err => {
      if (this.liveActive) setStatus((err && err.message) || 'تعذّر الاتصال بـ Gemini Live. اضغط «ابدأ التحدث» للمحاولة مجددًا.');
    });
  },

  leaveLive() {
    this.liveActive = false;
    this.liveConnectPromise = null;
    this.liveConnect = null;
    LiveChat.close();
    if (this.liveBuddy) { try { this.liveBuddy.destroy(); } catch (e) {} this.liveBuddy = null; }
  },

  /* ---------------- الاستيراد ---------------- */
  openImport() {
    this.pending = null;
    openModal(`
      <div class="imp">
        <div class="imp-head">
          <span class="imp-seal">${icon('wand')}</span>
          <div>
            <h3>صفحة جديدة</h3>
            <p>صورة صفحة، أو رابط يوتيوب، أو نص جاهز. سأستخرج كل الكلمات وأقسمها مراحل يومية.</p>
          </div>
        </div>

        <div class="imp-tabs" id="impTabs">
          <button class="imp-tab active" data-kind="image">${icon('image')} صورة صفحة</button>
          <button class="imp-tab" data-kind="video">${icon('video')} رابط يوتيوب</button>
          <button class="imp-tab" data-kind="text">${icon('text')} نص</button>
        </div>

        <div class="imp-pane" data-pane="image">
          <label class="drop" id="impDrop">
            <input type="file" accept="image/*" id="impFile" hidden>
            <span class="drop-ico">${icon('image')}</span>
            <b>اختر صورة الصفحة</b>
            <small>صوّر الصفحة كاملة وبإضاءة جيدة. JPG أو PNG.</small>
            <img id="impPreview" class="hidden" alt="معاينة الصفحة">
          </label>
        </div>

        <div class="imp-pane hidden" data-pane="video">
          <label class="field-label">رابط الفيديو</label>
          <input class="type-box ltr" id="impUrl" placeholder="https://www.youtube.com/watch?v=..." dir="ltr" autocomplete="off">
          <p class="field-note">يعمل مع يوتيوب. الفيديو يجب أن يكون عامًا وغير محمي.</p>
        </div>

        <div class="imp-pane hidden" data-pane="text">
          <label class="field-label">النص الإنجليزي</label>
          <textarea class="type-box imp-textarea" id="impText" placeholder="ألصق هنا فقرة إنجليزية من كتاب أو مقال…" dir="ltr"></textarea>
        </div>

        ${Store.s.devApi ? `
        <details class="imp-ai">
          <summary>${icon('key')} مفتاح Google AI والنموذج</summary>
          <div class="imp-ai-body">
            <label class="field-label">المفتاح</label>
            <input class="type-box ltr" id="impKey" type="password" placeholder="AIza..." dir="ltr" autocomplete="off" value="${esc(AI.settings().key)}">
            <label class="field-label">النموذج</label>
            <input class="type-box ltr" id="impModel" list="impModels" dir="ltr" value="${esc(AI.settings().model)}">
            <datalist id="impModels">${AI.modelHints.map(m => `<option value="${m}"></option>`).join('')}</datalist>
            <details class="set-adv">
              <summary>إعدادات متقدمة</summary>
              <label class="field-label">رابط خدمة بديل (Proxy)</label>
              <input class="type-box ltr" id="impBase" dir="ltr" placeholder="${AI.defaultBase}" value="${esc(AI.base())}">
              <p class="field-note">اتركه افتراضيًا. استخدمه فقط إذا كانت خدمة Gemini محجوبة من شبكتك.</p>
            </details>
            <p class="field-note">يُحفظ المفتاح في متصفحك فقط، ويُرسل مباشرة إلى Google. لا يمر عبر أي خادم آخر.</p>
          </div>
        </details>` : ''}

        <div class="imp-error hidden" id="impErr"></div>
        <div class="imp-progress hidden" id="impProg">
          <div class="imp-prog-top">
            <span class="spinner"></span>
            <div class="imp-prog-copy">
              <b id="impProgTxt">نتصل بخادم Google…</b>
              <small class="muted block" id="impCount">نفحص الاتصال أولًا</small>
            </div>
            <span class="imp-pct" id="impPct">0%</span>
          </div>
          <div class="bar imp-bar"><i id="impBar"></i></div>
          <div class="imp-prog-foot">
            <span class="imp-elapsed" id="impElapsed">0 ث</span>
            <button class="btn btn-ghost btn-sm" id="impCancel">${icon('x')} إلغاء</button>
          </div>
        </div>

        <div class="imp-actions" id="impActions">
          <button class="btn" id="impGo">${icon('wand')} حلّل الصفحة</button>
          <button class="btn btn-ghost" id="impDemo">جرّب صفحة نموذجية</button>
        </div>

        <div class="imp-preview hidden" id="impPrev"></div>
      </div>`, {
      className: 'modal-wide',
      focus: false,
      onMount: m => this.bindImport(m),
    });
  },

  bindImport(m) {
    let kind = 'image';
    let image = null;
    let tick = null;
    let pct = 0;
    let startedAt = 0;
    let cancelled = false;

    const err = m.querySelector('#impErr');
    const prog = m.querySelector('#impProg');
    const actions = m.querySelector('#impActions');
    const prev = m.querySelector('#impPrev');
    const bar = m.querySelector('#impBar');
    const pctEl = m.querySelector('#impPct');
    const elapsedEl = m.querySelector('#impElapsed');
    const progTxt = m.querySelector('#impProgTxt');
    const progCount = m.querySelector('#impCount');

    const clearError = () => err.classList.add('hidden');

    const paint = () => {
      const p = clamp(Math.round(pct), 0, 100);
      if (bar) bar.style.width = p + '%';
      if (pctEl) pctEl.textContent = p + '%';
      if (elapsedEl && startedAt) elapsedEl.textContent = Math.round((Date.now() - startedAt) / 1000) + ' ث';
    };

    const showError = (e, fallback) => {
      const info = typeof e === 'string' ? { message: e } : (e || {});
      const netCodes = ['REGION_BLOCK', 'NETWORK', 'TIMEOUT', 'HTTP_401', 'HTTP_403', 'HTTP_404'];
      err.innerHTML = errorCard(info, fallback, { settingsBtn: netCodes.indexOf(info.code) !== -1 });
      err.classList.remove('hidden');
      const copy = err.querySelector('[data-copy]');
      if (copy) copy.addEventListener('click', () => copyDiag(info));
      const retry = err.querySelector('[data-retry]');
      if (retry) retry.addEventListener('click', () => m.querySelector('#impGo').click());
      const set = err.querySelector('[data-settings]');
      if (set) set.addEventListener('click', () => {
        const ai = m.querySelector('.imp-ai');
        if (ai) ai.open = true;
        const base = m.querySelector('#impBase');
        if (base) {
          const adv = base.closest('details');
          if (adv) adv.open = true;
          base.focus();
        }
      });
    };

    const startProgress = () => {
      cancelled = false;
      startedAt = Date.now();
      pct = 2;
      prog.classList.remove('hidden');
      actions.classList.add('hidden');
      if (progTxt) progTxt.textContent = 'نتصل بخادم Google…';
      if (progCount) progCount.textContent = 'قد يستغرق التحليل من ٣٠ إلى ٩٠ ثانية';
      paint();
      tick = setInterval(() => {
        if (pct < 34) { pct = Math.min(34, pct + 1); paint(); }
        else paint();
        const secs = Math.round((Date.now() - startedAt) / 1000);
        if (pct < 36 && secs > 25 && progTxt) {
          progTxt.textContent = 'الصورة كبيرة أو الاتصال بطيء… ما زلنا ننتظر رد Google';
        }
      }, 900);
    };

    const stopProgress = () => {
      clearInterval(tick);
      tick = null;
      prog.classList.add('hidden');
    };

    const goBtn = m.querySelector('#impGo');
    const goLabel = k => (k === 'video' ? 'حلّل الفيديو' : k === 'text' ? 'حلّل النص' : 'حلّل الصفحة');
    m.querySelectorAll('#impTabs .imp-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        kind = tab.dataset.kind;
        m.querySelectorAll('#impTabs .imp-tab').forEach(t => t.classList.toggle('active', t === tab));
        m.querySelectorAll('.imp-pane').forEach(p => p.classList.toggle('hidden', p.dataset.pane !== kind));
        if (goBtn) goBtn.innerHTML = `${icon('wand')} ${goLabel(kind)}`;
        clearError();
      });
    });

    const fileInput = m.querySelector('#impFile');
    const preview = m.querySelector('#impPreview');
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      clearError();
      try {
        image = await prepareImage(file);
        preview.src = image.dataUrl;
        preview.classList.remove('hidden');
        m.querySelector('#impDrop').classList.add('has-image');
      } catch (e) {
        showError({ message: 'تعذّرت قراءة الصورة. جرّب صورة أخرى (JPG أو PNG وأقل من ١٨ ميجابايت).', code: 'IMAGE' });
      }
    });

    m.querySelector('#impDemo').addEventListener('click', () => this.demoPreview());

    m.querySelector('#impCancel').addEventListener('click', () => {
      cancelled = true;
      AI.cancel();
      stopProgress();
      actions.classList.remove('hidden');
      showError({ message: 'أوقفت التحليل. لم يُحفظ شيء.', code: 'CANCELLED' });
    });

    m.querySelector('#impGo').addEventListener('click', async () => {
      clearError();
      prev.classList.add('hidden');
      const keyEl = m.querySelector('#impKey');
      const modelEl = m.querySelector('#impModel');
      const baseEl = m.querySelector('#impBase');
      const key = keyEl ? keyEl.value.trim() : AI.settings().key;
      const patch = { key };
      if (modelEl) patch.model = modelEl.value.trim();
      if (baseEl) patch.base = baseEl.value;
      AI.save(patch);

      if (!key) {
        const aiBox = m.querySelector('.imp-ai');
        if (aiBox) {
          showError({ message: 'أضف مفتاح Google AI أولًا من قسم «مفتاح Google AI».', code: 'NO_KEY' });
          aiBox.open = true;
        } else {
          showError({ message: 'خدمة تحليل الصفحات غير مفعّلة على هذا الجهاز.', code: 'NO_KEY', hint: 'تحتاج خدمة الذكاء الاصطناعي لإتمام التحليل.' });
        }
        return;
      }

      const opts = { kind };
      if (kind === 'image') {
        if (!image) return showError({ message: 'اختر صورة الصفحة أولًا.', code: 'NO_IMAGE' });
        opts.image = image;
      } else if (kind === 'video') {
        const url = m.querySelector('#impUrl').value.trim();
        if (!/^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(url)) {
          return showError({ message: 'ألصق رابط يوتيوب صحيحًا.', code: 'BAD_URL' });
        }
        opts.url = url;
      } else {
        const text = m.querySelector('#impText').value.trim();
        if (!text) return showError({ message: 'ألصق نصًا إنجليزيًا أولًا، حتى لو كان قصيرًا.', code: 'EMPTY_TEXT' });
        opts.text = text;
      }

      startProgress();

      try {
        const data = await AI.analyze(opts, info => {
          if (!info) return;
          if (info.pct != null) pct = Math.max(pct, info.pct);
          if (progTxt && info.text) progTxt.textContent = info.text;
          if (progCount) {
            progCount.textContent = info.total
              ? `مجموعة ${info.index + 1} من ${info.total} · ${info.total - info.index - 1} متبقية`
              : 'قد يستغرق التحليل من ٣٠ إلى ٩٠ ثانية';
          }
          paint();
        });
        stopProgress();
        this.pending = data;
        this.renderPreview(data, prev);
      } catch (e) {
        stopProgress();
        if (cancelled || e.code === 'CANCELLED') return;
        actions.classList.remove('hidden');
        showError(e, 'تعذّر التحليل. أعد المحاولة.');
        console.warn('[kalima/ai]', e.code, e.status, e.reason, e.detail, e);
        if (e.code === 'NO_KEY' || e.code === 'HTTP_401' || e.code === 'HTTP_403' || e.code === 'REGION_BLOCK') {
          const aiBox = m.querySelector('.imp-ai');
          if (aiBox) aiBox.open = true;
        }
      }
    });
  },

  demoPreview() {
    const data = AI.demo();
    this.openImport();
    this.pending = data;
    const prev = $('#impPrev');
    if (prev) this.renderPreview(data, prev);
    const actions = $('#impActions');
    if (actions) actions.classList.add('hidden');
  },

  renderPreview(data, host) {
    host.classList.remove('hidden');
    const words = Array.isArray(data.words) && data.words.length
      ? data.words
      : (Array.isArray(data.units) ? data.units.reduce((acc, u) => acc.concat(u.words || []), []) : []);
    const size = STAGE_SIZES.includes(Number(data.stageSize)) ? Number(data.stageSize) : STAGE_DEFAULT;
    const stages = balancedChunks(words, size);

    host.innerHTML = `
      <div class="prev-head">
        <span class="prev-badge">${data.demo ? 'صفحة نموذجية' : 'تم التحليل'}</span>
        <input class="type-box prev-title" id="prevTitle" value="${esc(data.title)}" maxlength="60" aria-label="عنوان الصفحة">
      </div>
      <p class="prev-meta">${wordLabel(words.length)} · ${stageLabel(stages.length)} · ٥ جمل لكل كلمة · ${KIND_LABEL[data.kind] || 'نص'}</p>
      ${data.modelFallback ? `<p class="imp-info">النموذج «${esc(data.modelFallback.requested)}» كان مزدحمًا، فأكملنا التحليل بالنموذج «${esc(data.modelFallback.used)}».</p>` : ''}

      <div class="prev-size">
        <span class="ps-label">كلمات كل مرحلة</span>
        ${STAGE_SIZES.map(n => `<button class="size-btn ${n === size ? 'on' : ''}" data-size="${n}">${n}</button>`).join('')}
        <span class="ps-note" id="prevStageNote">${stageLabel(stages.length)}</span>
      </div>

      <div class="prev-units">
        ${stages.map((group, gi) => `
          <section class="prev-unit">
            <header class="pu-head">
              <span class="pu-no">${String(gi + 1).padStart(2, '0')}</span>
              <div class="spacer">
                <b>المرحلة ${gi + 1}</b>
                <small class="muted">${wordLabel(group.length)} · تفتح في يومها</small>
              </div>
              <span class="pill">${gi === 0 ? 'تبدأ اليوم' : 'لاحقًا'}</span>
            </header>
            <div class="pu-words">
              ${group.map(w => `
                <div class="pw-row">
                  <span class="pw-en" dir="ltr">${esc(w.en)}</span>
                  <span class="pw-ar">${esc(w.ar)}</span>
                  <span class="pw-count">${(w.sentences || []).length} جمل</span>
                  <span class="pw-ex" dir="ltr">${esc((w.sentences && w.sentences[0] && w.sentences[0].en) || '')}</span>
                </div>`).join('')}
            </div>
          </section>`).join('')}
      </div>

      ${data.pageText ? `<details class="prev-page"><summary>نص الصفحة</summary>
        <p dir="ltr">${esc(data.pageText)}</p>
        <p class="muted">${esc(data.pageTranslation || '')}</p>
      </details>` : ''}
      ${data.sentenceWarnings ? `<div class="imp-warn">
        <b>تنبيه:</b> تعذّر توليد جمل Gemini لـ${esc(data.sentenceWarnings)} مجموعة، فاستخدمنا جملًا احتياطية محلية.
        ${(data.unitWarnings || []).length ? `<details><summary>سبب التعذّر</summary><ul>${data.unitWarnings.map(w => `<li><b>${esc(w.unit || 'مجموعة')}</b>${w.code ? ` · ${esc(w.code)}` : ''}${w.message ? ` — ${esc(w.message)}` : ''}</li>`).join('')}</ul></details>` : ''}
      </div>` : ''}
      <div class="imp-actions">
        <button class="btn" id="impSave">${icon('plus')} أضف إلى مكتبتي</button>
        <button class="btn btn-ghost" id="impRetry">تحليل صفحة أخرى</button>
      </div>
      <p class="field-note center">كل مرحلة تخلط الكلمات الجديدة مع الكلمات القديمة المستحقة. المرحلة المكتملة لا تُعاد، والمراجعة تأتي وحدها.</p>`;

    host.querySelectorAll('[data-size]').forEach(b => b.addEventListener('click', () => {
      const title = host.querySelector('#prevTitle').value.trim();
      if (title) data.title = title;
      data.stageSize = Number(b.dataset.size);
      this.renderPreview(data, host);
    }));

    host.querySelector('#impSave').addEventListener('click', () => {
      const title = host.querySelector('#prevTitle').value.trim();
      if (title) data.title = title;
      data.stageSize = size;
      try {
        const src = Curriculum.addSource(data);
        this.pending = null;
        closeModal();
        toast(`أضفنا «${src.title}»: ${wordLabel(words.length)} · ${stageLabel(stages.length)}`);
        Sfx.complete();
        this.go('learn');
      } catch (e) {
        toast(e.message || 'تعذّرت الإضافة');
      }
    });

    host.querySelector('#impRetry').addEventListener('click', () => this.openImport());
  },

  fishSettings() {
    const f = Fish.settings();
    openModal(`
      <div class="imp settings">
        <div class="imp-head">
          <span class="imp-seal">${icon('volume')}</span>
          <div>
            <h3>صوت Fish Audio</h3>
            <p>نطق بشري للكلمات والجمل. عند غياب المفتاح أو فشل الطلب، يعود التطبيق تلقائيًا إلى نطق المتصفح المحلي.</p>
          </div>
        </div>
        <label class="field-label">المفتاح</label>
        <input class="type-box ltr" id="fishKey" type="password" placeholder="sk-fish-..." dir="ltr" autocomplete="off" value="${esc(f.key)}">
        <label class="field-label">معرّف الصوت (reference_id)</label>
        <input class="type-box ltr" id="fishVoice" dir="ltr" placeholder="${Fish.defaultVoice}" value="${esc(f.voice)}">
        <p class="field-note">اتركه على الافتراضي، أو ضع معرّف صوت من Fish Audio.</p>
        <details class="set-adv">
          <summary>إعدادات متقدمة</summary>
          <label class="field-label">النموذج</label>
          <input class="type-box ltr" id="fishModel" dir="ltr" placeholder="${Fish.defaultModel}" value="${esc(f.model)}">
          <label class="field-label">رابط الخدمة</label>
          <input class="type-box ltr" id="fishBase" dir="ltr" placeholder="${Fish.defaultBase}" value="${esc(f.base)}">
          <p class="field-note">اتركه افتراضيًا. غيّره فقط إذا كنت تمر عبر بروكسي.</p>
        </details>
        <div class="diag hidden" id="fishDiag"></div>
        <div class="imp-actions">
          <button class="btn" id="fishSave">حفظ</button>
          <button class="btn btn-ghost" id="fishTest">اختبار الصوت</button>
          <button class="btn btn-ghost" id="fishClose">إغلاق</button>
        </div>
        <p class="field-note center">مفتاحك يبقى في متصفحك، ويُرسل إلى Fish Audio فقط. لا يمر عبر أي خادم وسيط.</p>
      </div>`, {
      className: 'modal-wide',
      focus: false,
      onMount: m => {
        const diag = m.querySelector('#fishDiag');
        const read = () => ({
          key: m.querySelector('#fishKey').value,
          voice: m.querySelector('#fishVoice').value,
          model: m.querySelector('#fishModel').value,
          base: m.querySelector('#fishBase').value,
        });

        const fail = e => {
          const err = e || {};
          const detail = [err.code, err.status != null ? 'HTTP ' + err.status : '', err.detail || ''].filter(Boolean).join('\n').slice(0, 600);
          diag.innerHTML = `
            <div class="diag-row bad">
              <span class="diag-dot">${icon('x')}</span>
              <div class="diag-copy">
                <b>${esc(err.message || 'تعذّر تشغيل الصوت')}</b>
                <small>${esc(err.hint || 'يستخدم التطبيق النطق المحلي تلقائيًا عند فشل Fish Audio.')}${err.ms != null ? ` · ${err.ms} مللي ثانية` : ''}${err.status != null ? ` · HTTP ${err.status}` : ''}</small>
              </div>
            </div>
            ${detail ? `<details class="err-tech"><summary>تفاصيل تقنية</summary><pre dir="ltr">${esc(detail)}</pre></details>` : ''}`;
        };

        m.querySelector('#fishSave').addEventListener('click', () => {
          Fish.save(read());
          closeModal();
          toast('حُفظت إعدادات صوت Fish Audio');
          App.refresh();
        });

        m.querySelector('#fishClose').addEventListener('click', closeModal);

        m.querySelector('#fishTest').addEventListener('click', async () => {
          Fish.save(read());
          const btn = m.querySelector('#fishTest');
          btn.disabled = true;
          btn.textContent = 'نجرّب الصوت…';
          diag.classList.remove('hidden');
          diag.innerHTML = '<div class="diag-row"><span class="spinner"></span><div class="diag-copy"><b>نرسل جملة قصيرة إلى Fish Audio…</b><small class="muted">قد يستغرق أول طلب بضع ثوانٍ</small></div></div>';
          try {
            const r = await Fish.test();
            diag.innerHTML = `
              <div class="diag-row ok">
                <span class="diag-dot">${icon('check')}</span>
                <div class="diag-copy">
                  <b>الصوت جاهز${r.played ? '' : ' — لكن المتصفح منع التشغيل التلقائي'}</b>
                  <small>Fish Audio · ${esc(r.model)} · ${r.ms} مللي ثانية${r.played ? '' : ' · اضغط زر السماع في البطاقة لتشغيله'}</small>
                </div>
              </div>`;
          } catch (e) {
            diag.innerHTML = '';
            fail(e);
          } finally {
            btn.disabled = false;
            btn.textContent = 'اختبار الصوت';
          }
        });
      },
    });
  },

  aiSettings() {
    openModal(`
      <div class="imp settings">
        <div class="imp-head">
          <span class="imp-seal">${icon('key')}</span>
          <div>
            <h3>Google AI</h3>
            <p>مفتاحك يبقى في متصفحك. نستخدمه لتحليل الصفحات وكتابة الجمل.</p>
          </div>
        </div>
        <label class="field-label">المفتاح</label>
        <input class="type-box ltr" id="setKey" type="password" placeholder="AIza..." dir="ltr" value="${esc(AI.settings().key)}">
        <label class="field-label">النموذج</label>
        <input class="type-box ltr" id="setModel" list="setModels" dir="ltr" value="${esc(AI.settings().model)}">
        <datalist id="setModels">${AI.modelHints.map(m => `<option value="${m}"></option>`).join('')}</datalist>
        <details class="set-adv">
          <summary>إعدادات متقدمة</summary>
          <label class="field-label">رابط خدمة بديل (Proxy)</label>
          <input class="type-box ltr" id="setBase" dir="ltr" placeholder="${AI.defaultBase}" value="${esc(AI.base())}">
          <p class="field-note">اتركه على الافتراضي. استخدم رابطًا بديلًا فقط إذا كانت خدمة Gemini محجوبة من شبكتك.</p>
        </details>
        <p class="field-note">احصل على مفتاح من Google AI Studio، ثم الصقه هنا. لا نرسله إلى أي خادم غير Google.</p>
        <div class="diag hidden" id="setDiag"></div>
        <div class="imp-actions">
          <button class="btn" id="setSave">حفظ</button>
          <button class="btn btn-ghost" id="setTest">اختبار الاتصال</button>
          <button class="btn btn-ghost" id="setClose">إغلاق</button>
        </div>
        <p class="field-note center">${AI.hasKey() ? 'المفتاح محفوظ حاليًا.' : 'لا يوجد مفتاح محفوظ.'}</p>
      </div>`, {
      className: 'modal-wide',
      focus: false,
      onMount: m => {
        const diag = m.querySelector('#setDiag');
        const applyModel = name => {
          m.querySelector('#setModel').value = name;
          AI.save({ key: m.querySelector('#setKey').value, model: name, base: m.querySelector('#setBase').value });
          toast('اخترنا النموذج ' + name);
          diag.querySelectorAll('.diag-model').forEach(b => b.classList.toggle('on', b.dataset.model === name));
        };
        diag.addEventListener('click', ev => {
          const b = ev.target.closest('.diag-model');
          if (b) applyModel(b.dataset.model);
          const c = ev.target.closest('[data-copy]');
          if (c) copyDiag(c._diag || {});
        });
        m.querySelector('#setSave').addEventListener('click', () => {
          AI.save({
            key: m.querySelector('#setKey').value,
            model: m.querySelector('#setModel').value,
            base: m.querySelector('#setBase').value,
          });
          closeModal();
          toast('حُفظت إعدادات Google AI');
          App.refresh();
        });
        m.querySelector('#setTest').addEventListener('click', async () => {
          AI.save({
            key: m.querySelector('#setKey').value,
            model: m.querySelector('#setModel').value,
            base: m.querySelector('#setBase').value,
          });
          const btn = m.querySelector('#setTest');
          btn.disabled = true;
          btn.textContent = 'نفحص…';
          diag.classList.remove('hidden');
          diag.innerHTML = '<div class="diag-row"><span class="spinner"></span><b>نفحص الشبكة وخدمة Gemini…</b></div>';
          try {
            const r = await AI.testConnection();
            diag.innerHTML = diagHTML(r);
            const copy = diag.querySelector('[data-copy]');
            if (copy) copy._diag = r.error || { message: 'نجح الاتصال', model: r.model };
          } catch (e) {
            diag.innerHTML = errorCard(e, 'فشل الاتصال');
            const copy = diag.querySelector('[data-copy]');
            if (copy) copy._diag = e;
          } finally {
            btn.disabled = false;
            btn.textContent = 'اختبار الاتصال';
          }
        });
        m.querySelector('#setClose').addEventListener('click', closeModal);
      },
    });
  },

  /* ---------------- الترحيب ---------------- */
  onboarding() {
    dialog(`
      <h3>أنا رفيق</h3>
      <p>صوّر صفحة من كتابك أو ألصق نصًا، وسأستخرج كل كلمة فيها. نقسمها مراحل يومية، ونخلط الجديد مع كلمات قديمة مستحقة. بعد كل بطاقة تقيّم نفسك: أعد، صعب، جيد، أو سهل. المرحلة المكتملة لا تعود، والمراجعة تأتي وحدها في وقتها.</p>
      <input class="type-box" id="obName" placeholder="اكتب اسمك…" maxlength="32" style="margin-top:16px;text-align:center">
      <div class="modal-actions"><button class="btn btn-lg" data-act="start">هيا نبدأ</button></div>`, {
      face: 'happy',
      line: Buddy.line('welcome'),
      height: 150,
      bubbleMax: 280,
      onMount(m) {
        m.querySelector('[data-act="start"]').addEventListener('click', () => {
          const val = m.querySelector('#obName').value.trim();
          if (val) App.applyNameInput(val);
          Store.s.onboarded = true;
          Store.commit();
          closeModal();
          Sfx.complete();
          App.refresh();
        });
        setTimeout(() => m.querySelector('#obName').focus({ preventScroll: true }), 200);
      },
    });
  },
};

/* ---------------- أدوات مساعدة ---------------- */
function initial(name) {
  const s = String(name || '').trim();
  return s ? s.charAt(0) : '؟';
}

function avColor(name) {
  let h = 0;
  const s = String(name || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return AV_COLORS[h % AV_COLORS.length];
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || ''));
    fr.onerror = () => reject(new Error('read'));
    fr.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image'));
    img.src = src;
  });
}

function diagHTML(r) {
  const row = (ok, label, val, ms, extra) => `
    <div class="diag-row ${ok ? 'ok' : 'bad'}">
      <span class="diag-dot">${ok ? icon('check') : icon('x')}</span>
      <div class="diag-copy">
        <b>${esc(label)}</b>
        <small>${esc(val)}${ms != null ? ` · ${ms} مللي ثانية` : ''}${extra ? ' · ' + esc(extra) : ''}</small>
      </div>
    </div>`;

  let html = '';
  html += row(true, 'المتصفح', (typeof navigator !== 'undefined' && navigator.onLine === false) ? 'غير متصل بالإنترنت' : 'متصل بالإنترنت');
  if (r.probe) {
    html += row(true, 'خدمة Gemini', 'HTTP ' + r.probe.status, r.probe.ms, r.probe.models.length + ' نموذجًا متاحًا');
  }
  if (r.ping) {
    html += row(true, 'النموذج ' + r.model, 'رد بنجاح', r.ping.ms, 'جاهز للتحليل');
  }

  const models = ((r.probe && r.probe.models) || [])
    .filter(m => !/embedding|imagen|aqa|tts|live|audio|vision|learnlm|veo/i.test(m))
    .filter(m => /gemini/i.test(m))
    .sort((a, b) => {
      const score = m => /flash-lite/.test(m) ? 0 : /flash/.test(m) ? 1 : /pro/.test(m) ? 2 : 3;
      return score(a) - score(b);
    })
    .slice(0, 8);

  if (r.error) {
    html += errorCard(r.error, 'فشل الاتصال');
    if (r.error.code === 'HTTP_404' && models.length) {
      html += `<p class="diag-note">النموذج الحالي غير موجود. اختر نموذجًا متاحًا من حسابك:</p><div class="diag-models">${models.map(m => `<button type="button" class="diag-model" data-model="${esc(m)}">${esc(m)}</button>`).join('')}</div>`;
    }
  } else {
    html += `<p class="diag-note ok-note">الاتصال سليم والنموذج «${esc(r.model)}» جاهز. إذا استمر التحليل بالفشل، جرّب صورة أصغر أو نصًا مباشرًا.</p>`;
    if (r.switched) {
      html += `<p class="diag-note">النموذج المطلوب «${esc(r.requested)}» مزدحم الآن، فاختبرنا «${esc(r.model)}» ونجح.</p>`;
    }
    if (models.length) {
      html += `<p class="diag-note">نماذج متاحة في حسابك:</p><div class="diag-models">${models.map(m => `<button type="button" class="diag-model ${m === r.model ? 'on' : ''}" data-model="${esc(m)}">${esc(m)}</button>`).join('')}</div>`;
    }
  }
  return html;
}

function diagText(e) {
  return [
    ['code', e.code],
    ['message', e.message],
    ['httpStatus', e.status],
    ['googleReason', e.reason],
    ['model', e.model],
    ['baseUrl', e.base],
    ['stage', e.label],
    ['elapsedMs', e.ms],
    ['triedModels', e.tried],
    ['detail', e.detail],
  ].filter(x => x[1] != null && x[1] !== '').map(x => x[0] + ': ' + String(x[1]).slice(0, 1200)).join('\n');
}

function codeHint(code) {
  const map = {
    NO_KEY: 'افتح «مفتاح Google AI والنموذج» وألصق المفتاح ثم أعد المحاولة.',
    NETWORK: 'افتح https://generativelanguage.googleapis.com في تبويب جديد. إن ظهر Permission denied فالمشكلة في شبكة الـVPN وليست في التطبيق.',
    OFFLINE: 'أعد الاتصال بالإنترنت ثم حاول مرة أخرى.',
    REGION_BLOCK: 'موقع اتصالك غير مدعوم من Google (حجب جغرافي، وليس المفتاح). شغّل VPN بدولة مدعومة بنفق كامل، أو استخدم رابط خدمة بديل من إعدادات الشبكة.',
    TIMEOUT: 'الشبكة بطيئة أو الطلب مقطوع. جرّب سيرفر VPN أقرب، أو صورة أصغر، أو أعد المحاولة.',
    HTTP_401: 'انسخ المفتاح من Google AI Studio من جديد وتأكد أنه مفتاح Gemini API وليس مفتاح خدمة أخرى.',
    HTTP_403: 'تأكد أن Generative Language API مفعّل في مشروع Google Cloud الخاص بالمفتاح.',
    HTTP_404: 'اسم النموذج غير موجود. اضغط «اختبار الاتصال» في الإعدادات لاختيار نموذج متاح.',
    HTTP_429: 'خدمة Gemini ترفض الطلبات الآن. التطبيق يجرّب نموذجًا بديلًا تلقائيًا؛ إن تكرر فانتظر دقيقة.',
    HTTP_500: 'خطأ مؤقت عند Google. أعد المحاولة بعد لحظات.',
    HTTP_503: 'النموذج مزدحم مؤقتًا. التطبيق يجرّب نموذجًا آخر تلقائيًا؛ إن فشلت كلها فانتظر دقيقة وأعد المحاولة.',
    PARSE: 'الرد طويل أو مقطوع. جرّب صفحة أقصر أو أعد المحاولة.',
    EMPTY: 'لم يصل نص من النموذج. أعد المحاولة، أو جرّب صورة أوضح.',
    BLOCKED: 'رفض النموذج المحتوى لأسباب أمان. جرّب صورة أوضح أو نصًا مباشرًا.',
    EMPTY_WORDS: 'لم نجد كلمات كافية. تأكد من وضوح الصورة أو ألصق نصًا أطول.',
    CANCELLED: 'لا شيء محفوظ. يمكنك البدء من جديد في أي وقت.',
    NO_IMAGE: 'اختر صورة الصفحة أولًا.',
    BAD_URL: 'ألصق رابط يوتيوب صحيحًا يبدأ بـ https://youtube.com أو https://youtu.be.',
    EMPTY_TEXT: 'ألصق نصًا إنجليزيًا أولًا.',
    IMAGE: 'استخدم صورة JPG أو PNG أقل من ١٨ ميجابايت.',
  };
  return map[code] || '';
}

function errorCard(e, fallback, opts) {
  const msg = (e && e.message) || fallback || 'تعذّر التحليل. أعد المحاولة.';
  const hint = (e && e.hint) || codeHint(e && e.code);
  const tech = diagText(e || {});
  const showSettings = opts && opts.settingsBtn;
  return `
    <div class="err-card">
      <span class="err-ico">${icon('x')}</span>
      <div class="err-main">
        <b>${esc(msg)}</b>
        ${hint ? `<p>${esc(hint)}</p>` : ''}
        ${e && e.code === 'REGION_BLOCK' ? '<p class="err-strong">السبب: Google ترفض Gemini من موقع شبكتك الحالي (سوريا غير مدعومة). الحل: VPN بدولة مدعومة بنفق كامل، أو رابط خدمة بديل.</p>' : ''}
      </div>
    </div>
    <div class="err-actions">
      <button class="btn btn-ghost btn-sm" type="button" data-copy>نسخ التشخيص</button>
      <button class="btn btn-ghost btn-sm" type="button" data-retry>إعادة المحاولة</button>
      ${showSettings ? '<button class="btn btn-ghost btn-sm" type="button" data-settings>إعدادات الشبكة</button>' : ''}
    </div>
    ${tech ? `<details class="err-tech"><summary>تفاصيل تقنية للمساعدة</summary><pre dir="ltr">${esc(tech)}</pre></details>` : ''}`;
}

function copyDiag(e) {
  const text = diagText(e || {});
  const done = () => toast('نُسخ التشخيص. ألصقه إن احتجت مساعدة.');
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
    } else fallbackCopy(text, done);
  } catch (err) { fallbackCopy(text, done); }
}

function fallbackCopy(text, done) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); done(); } catch (e) {}
  ta.remove();
}

async function prepareImage(file) {
  if (!file.type.startsWith('image/')) throw new Error('not image');
  if (file.size > 18 * 1024 * 1024) throw new Error('too large');
  const dataUrl = await fileToDataUrl(file);
  const img = await loadImage(dataUrl);
  const max = 1700;
  let { width, height } = img;
  if (Math.max(width, height) <= max) {
    const m = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
    if (!m) throw new Error('bad data');
    return { mime: m[1], base64: m[2], dataUrl };
  }
  const scale = max / Math.max(width, height);
  width = Math.round(width * scale);
  height = Math.round(height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, width, height);
  const out = canvas.toDataURL('image/jpeg', 0.9);
  const m = out.match(/^data:([^;]+);base64,(.*)$/);
  if (!m) throw new Error('bad data');
  return { mime: m[1], base64: m[2], dataUrl: out };
}

/* ---------------- تشغيل ---------------- */
window.addEventListener('DOMContentLoaded', () => {
  App.init();
  window.App = App;
  window.Store = Store;
  window.Lesson = Lesson;
  window.Curriculum = Curriculum;
  window.AI = AI;
});
