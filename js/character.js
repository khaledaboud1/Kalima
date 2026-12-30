/* =========================================================
   رفيق — الشخصية التعليمية التفاعلية
   نقل وتكييف من استوديو الشخصية (ai_studio_code 23):
   سبع حالات مزاجية، خمسة أشكال، إكسسوارات، تتبع عيون،
   سحب ناعم، فيزياء نابضية، جزيئات، وفقاعة كلام.
   ========================================================= */

const Buddy = (() => {
  let seq = 0;
  const live = new Set();
  const reduceMotion = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;

  /* ---------------- الأشكال الهندسية ---------------- */
  const SHAPES = {
    dome: {
      pts: [
        [120, 52], [168, 70], [188, 126], [176, 178],
        [120, 190], [64, 178], [52, 126], [72, 70],
      ],
      mode: 'smooth', tension: 1.12, hatY: -76, eyeY: -4,
    },
    squircle: {
      pts: [
        [120, 58], [176, 68], [188, 128], [176, 184],
        [120, 192], [64, 184], [52, 128], [64, 68],
      ],
      mode: 'smooth', tension: 0.95, hatY: -70, eyeY: -2,
    },
    triangle: {
      pts: [
        [120, 44], [150, 82], [174, 130], [186, 174],
        [120, 190], [54, 174], [66, 130], [90, 82],
      ],
      mode: 'smooth', tension: 1.05, hatY: -82, eyeY: 4,
    },
    teardrop: {
      pts: [
        [120, 40], [146, 76], [178, 126], [174, 176],
        [120, 192], [66, 176], [62, 126], [94, 76],
      ],
      mode: 'smooth', tension: 1.08, hatY: -86, eyeY: 4,
    },
    cloud: {
      pts: [
        [120, 62], [162, 76], [182, 124], [166, 172],
        [120, 184], [74, 172], [58, 124], [78, 76],
      ],
      mode: 'cloud', puffiness: 0.44, hatY: -76, eyeY: -4,
    },
  };

  function buildShape(cfg) {
    const pts = cfg.pts;
    const n = pts.length;
    const segments = [];

    if (cfg.mode === 'cloud') {
      const puff = cfg.puffiness || 0.42;
      for (let i = 0; i < n; i++) {
        const p0 = pts[i];
        const p1 = pts[(i + 1) % n];
        const dx = p1[0] - p0[0];
        const dy = p1[1] - p0[1];
        const nx = dy;
        const ny = -dx;
        const c1x = p0[0] + dx * 0.22 + nx * puff;
        const c1y = p0[1] + dy * 0.22 + ny * puff;
        const c2x = p1[0] - dx * 0.22 + nx * puff;
        const c2y = p1[1] - dy * 0.22 + ny * puff;
        segments.push([c1x, c1y, c2x, c2y, p1[0], p1[1]]);
      }
    } else {
      const s = cfg.tension || 1;
      for (let i = 0; i < n; i++) {
        const pPrev = pts[(i - 1 + n) % n];
        const p0 = pts[i];
        const p1 = pts[(i + 1) % n];
        const pNext = pts[(i + 2) % n];
        const c1x = p0[0] + ((p1[0] - pPrev[0]) / 6) * s;
        const c1y = p0[1] + ((p1[1] - pPrev[1]) / 6) * s;
        const c2x = p1[0] - ((pNext[0] - p0[0]) / 6) * s;
        const c2y = p1[1] - ((pNext[1] - p0[1]) / 6) * s;
        segments.push([c1x, c1y, c2x, c2y, p1[0], p1[1]]);
      }
    }

    return { start: pts[0].slice(), segments };
  }

  function toPath(data) {
    let d = `M ${data.start[0].toFixed(2)} ${data.start[1].toFixed(2)}`;
    for (const seg of data.segments) {
      d += ` C ${seg[0].toFixed(2)} ${seg[1].toFixed(2)}, ${seg[2].toFixed(2)} ${seg[3].toFixed(2)}, ${seg[4].toFixed(2)} ${seg[5].toFixed(2)}`;
    }
    return d + ' Z';
  }

  function lerpShape(a, b, t) {
    return {
      start: [
        a.start[0] + (b.start[0] - a.start[0]) * t,
        a.start[1] + (b.start[1] - a.start[1]) * t,
      ],
      segments: a.segments.map((segA, i) => {
        const segB = b.segments[i];
        return segA.map((v, j) => v + (segB[j] - v) * t);
      }),
    };
  }

  /* ---------------- الألوان ---------------- */
  function hexToHsl(hex) {
    let h = String(hex || '#DFA32B').replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const r = parseInt(h.substring(0, 2), 16) / 255;
    const g = parseInt(h.substring(2, 4), 16) / 255;
    const b = parseInt(h.substring(4, 6), 16) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let hue = 0;
    let sat = 0;
    const lum = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      sat = lum > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) hue = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) hue = (b - r) / d + 2;
      else hue = (r - g) / d + 4;
      hue /= 6;
    }
    return { h: Math.round(hue * 360), s: Math.round(sat * 100), l: Math.round(lum * 100) };
  }

  function hslToHex(h, s, l) {
    l /= 100;
    const a = (s * Math.min(l, 1 - l)) / 100;
    const f = n => {
      const k = (n + h / 30) % 12;
      const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
      return Math.round(255 * color).toString(16).padStart(2, '0');
    };
    return `#${f(0)}${f(8)}${f(4)}`;
  }

  function hexToRgba(hex, alpha) {
    let h = String(hex || '#DFA32B').replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const r = parseInt(h.substring(0, 2), 16);
    const g = parseInt(h.substring(2, 4), 16);
    const b = parseInt(h.substring(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  /* ---------------- الحالات المزاجية ---------------- */
  const MOODS = {
    idle: { glow: '#3E7D5B' },
    explaining: { glow: '#B4522F' },
    thinking: { glow: '#6E4B63' },
    happy: { glow: '#DFA32B' },
    oops: { glow: '#AF2F45' },
    curious: { glow: '#5E8C6E' },
    sleep: { glow: '#8A7E6B' },
  };

  const FACE_ALIAS = {
    skeptic: 'thinking',
    gotcha: 'oops',
    concede: 'happy',
    neutral: 'idle',
    correct: 'happy',
    wrong: 'oops',
    teach: 'curious',
  };

  function normMood(name) {
    if (!name) return 'idle';
    return MOODS[name] ? name : (FACE_ALIAS[name] || 'idle');
  }

  /* ---------------- العبارات ---------------- */
  const LINES = {
    right: [
      'أحسنت! إجابة صحيحة.',
      'بالضبط. ذاكرتك تلتقط الكلمة.',
      'جميل جداً! استمر.',
      'إجابة موفقة. تلك الكلمة صارت لك.',
      'صحيح تماماً.',
    ],
    wrong: [
      'لا بأس، جرّب مرة أخرى.',
      'ليست هذه، لكنك تتعلّم منها.',
      'قريب… راجع الكلمة بهدوء.',
      'الخطأ خطوة صغيرة على الطريق.',
      'خذ نفساً وأعد المحاولة.',
    ],
    teach: [
      'احفظ الكلمة… سأسألك عنها لاحقاً.',
      'استمع جيداً. النطق يساعد الحفظ.',
      'اربط الكلمة بصورة في ذهنك.',
      'خذ وقتك. الحفظ أهم من السرعة.',
    ],
    hearts: [
      'لا تقلق، خذ استراحة قصيرة ثم عد.',
      'القلوب تنفد، لكن حماسك لا يجب أن ينفد.',
      'استرح قليلاً. سأكون هنا عندما تعود.',
    ],
    welcome: [
      'أهلاً! أنا رفيقك التعليمي. سنحفظ الكلمات معاً.',
      'مرحباً! أنا رفيق. جاهز لنتعلّم شيئاً جديداً؟',
    ],
    done: [
      'أكملت الدرس! لاحظت تقدّمك.',
      'عمل جيد. كل كلمة حفظتها تبقى معك.',
      'انتهى الدرس، وبدأ أثر الكلمات.',
    ],
    perfect: [
      'درس كامل بلا أخطاء! رائع حقاً.',
      'ممتاز! ذاكرتك حديدية اليوم.',
      'لا خطأ واحداً. هذا يستحق ابتسامة.',
    ],
  };

  function line(key) {
    const arr = LINES[key] || LINES.teach;
    return arr[Math.floor(Math.random() * arr.length)];
  }

  /* ---------------- رسم الشخصية ---------------- */
  function art(u, uid) {
    return `<svg class="buddy-svg" viewBox="0 0 240 240" role="img" aria-label="رفيق — المساعد التعليمي">
  <defs>
    <clipPath id="${u}clip"><path data-part="clip" d=""/></clipPath>
  </defs>

  <g class="buddy-rig" data-part="rig" transform="translate(120, 130)" data-uid="${uid}">
    <g transform="translate(-120, -130)">
      <path data-part="body" d="" fill="#DFA32B" stroke="#14121A" stroke-width="3.4" stroke-linejoin="round"/>
      <g clip-path="url(#${u}clip)" pointer-events="none">
        <ellipse data-part="gloss" cx="96" cy="92" rx="34" ry="24" fill="#FFF7E8" opacity="0.16"/>
        <ellipse data-part="shade" cx="150" cy="186" rx="52" ry="20" fill="#A8740F" opacity="0.18"/>
      </g>
    </g>

    <g data-part="blush" opacity="0" style="transition: opacity 0.35s ease">
      <ellipse cx="-38" cy="10" rx="11" ry="6" fill="#C0526B" opacity="0.34"/>
      <ellipse cx="38" cy="10" rx="11" ry="6" fill="#C0526B" opacity="0.34"/>
    </g>

    <g data-part="face">
      <g data-part="eyes-normal">
        <g data-part="eye-left-wrap" transform="translate(-18, -6)">
          <rect data-part="eye-left" x="-7" y="-13" width="14" height="26" rx="7" fill="#14121A"/>
          <circle data-part="spark-left" cx="-2" cy="-6" r="2.4" fill="#FFF7E8" opacity="0.75"/>
        </g>
        <g data-part="eye-right-wrap" transform="translate(18, -6)">
          <rect data-part="eye-right" x="-7" y="-13" width="14" height="26" rx="7" fill="#14121A"/>
          <circle data-part="spark-right" cx="-2" cy="-6" r="2.4" fill="#FFF7E8" opacity="0.75"/>
        </g>
      </g>

      <g data-part="eyes-happy" opacity="0">
        <path d="M -28 -3 Q -18 -17 -8 -3" fill="none" stroke="#14121A" stroke-width="5.5" stroke-linecap="round"/>
        <path d="M 8 -3 Q 18 -17 28 -3" fill="none" stroke="#14121A" stroke-width="5.5" stroke-linecap="round"/>
      </g>

      <g data-part="eyes-sleep" opacity="0">
        <path d="M -28 -6 Q -18 5 -8 -6" fill="none" stroke="#14121A" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M 8 -6 Q 18 5 28 -6" fill="none" stroke="#14121A" stroke-width="4.5" stroke-linecap="round"/>
      </g>

      <g data-part="eyes-oops" opacity="0">
        <path d="M -27 -10 L -11 -2" fill="none" stroke="#14121A" stroke-width="5" stroke-linecap="round"/>
        <path d="M 27 -10 L 11 -2" fill="none" stroke="#14121A" stroke-width="5" stroke-linecap="round"/>
        <circle cx="-18" cy="4" r="4" fill="#14121A"/>
        <circle cx="18" cy="4" r="4" fill="#14121A"/>
      </g>

      <g data-part="mouths">
        <g data-part="mouth-smile"><path d="M -12 15 Q 0 26 12 15" fill="none" stroke="#14121A" stroke-width="3.8" stroke-linecap="round"/></g>
        <g data-part="mouth-open" opacity="0"><path d="M -10 15 Q 0 28 10 15 Z" fill="#14121A"/></g>
        <g data-part="mouth-flat" opacity="0"><path d="M -9 19 H 9" fill="none" stroke="#14121A" stroke-width="3.8" stroke-linecap="round"/></g>
        <g data-part="mouth-frown" opacity="0"><path d="M -11 21 Q 0 12 11 21" fill="none" stroke="#14121A" stroke-width="3.8" stroke-linecap="round"/></g>
        <g data-part="mouth-o" opacity="0"><ellipse cx="0" cy="19" rx="4.6" ry="5.6" fill="#14121A"/></g>
      </g>

      <g data-part="acc-layer">
        <g data-acc="glasses" opacity="0" transform="translate(0, -6)">
          <circle cx="-19" cy="0" r="16.5" fill="rgba(250,244,231,0.24)" stroke="#14121A" stroke-width="3.4"/>
          <circle cx="19" cy="0" r="16.5" fill="rgba(250,244,231,0.24)" stroke="#14121A" stroke-width="3.4"/>
          <path d="M -2 -1 Q 0 -4 2 -1" fill="none" stroke="#14121A" stroke-width="3.4" stroke-linecap="round"/>
          <line x1="-35.5" y1="0" x2="-45" y2="-3" stroke="#14121A" stroke-width="3.2" stroke-linecap="round"/>
          <line x1="35.5" y1="0" x2="45" y2="-3" stroke="#14121A" stroke-width="3.2" stroke-linecap="round"/>
        </g>

        <g data-acc="shades" opacity="0" transform="translate(0, -6)">
          <circle cx="-19" cy="0" r="16" fill="#14121A" stroke="#14121A" stroke-width="3"/>
          <circle cx="19" cy="0" r="16" fill="#14121A" stroke="#14121A" stroke-width="3"/>
          <line x1="-3" y1="-2" x2="3" y2="-2" stroke="#14121A" stroke-width="4" stroke-linecap="round"/>
          <path d="M -26 -8 L -20 -12" stroke="#FFF7E8" stroke-opacity="0.6" stroke-width="2.6" stroke-linecap="round"/>
          <path d="M 12 -8 L 18 -12" stroke="#FFF7E8" stroke-opacity="0.6" stroke-width="2.6" stroke-linecap="round"/>
        </g>

        <g data-acc="beret" opacity="0" transform="translate(-4, -76) rotate(-8)">
          <path d="M -42 12 C -46 -12, 46 -16, 44 10 C 38 18, -36 20, -42 12 Z" fill="#2F6B4F" stroke="#14121A" stroke-width="3.2" stroke-linejoin="round"/>
          <path d="M -34 15 Q 0 21 36 13" fill="none" stroke="#14121A" stroke-width="3.4" stroke-linecap="round"/>
          <path d="M -2 -8 Q 1 -18 5 -15" fill="none" stroke="#14121A" stroke-width="4.2" stroke-linecap="round"/>
        </g>

        <g data-acc="gradcap" opacity="0" transform="translate(0, -78) rotate(-6)">
          <path d="M -24 6 L 24 6 L 20 18 Q 0 24 -20 18 Z" fill="#2B2228" stroke="#14121A" stroke-width="2.8" stroke-linejoin="round"/>
          <polygon points="0,-16 46,2 0,14 -46,2" fill="#B4522F" stroke="#14121A" stroke-width="3" stroke-linejoin="round"/>
          <circle cx="0" cy="-1" r="3.5" fill="#2F6B4F" stroke="#14121A" stroke-width="1.8"/>
          <path d="M 0 -1 Q 26 2 34 16" fill="none" stroke="#2F6B4F" stroke-width="2.8" stroke-linecap="round"/>
          <path d="M 34 16 L 31 28 M 34 16 L 37 28" stroke="#2F6B4F" stroke-width="2.8" stroke-linecap="round"/>
        </g>

        <g data-acc="bulb" opacity="0" transform="translate(0, -96)">
          <line x1="0" y1="24" x2="0" y2="13" stroke="#14121A" stroke-width="3.4" stroke-linecap="round"/>
          <circle cx="0" cy="3" r="13" fill="#FFF3D0" stroke="#14121A" stroke-width="3"/>
          <path d="M -4 7 L -2 1 L 2 1 L 4 7" fill="none" stroke="#14121A" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
          <rect x="-5" y="14" width="10" height="5" rx="2" fill="#14121A"/>
        </g>
      </g>
    </g>

    <g data-part="indicators" pointer-events="none">
      <g data-part="think-dots" opacity="0">
        <circle data-part="think-dot-1" cx="56" cy="-64" r="5" fill="#B4522F" opacity="0.35"/>
        <circle data-part="think-dot-2" cx="70" cy="-80" r="7" fill="#B4522F" opacity="0.5"/>
        <circle data-part="think-dot-3" cx="88" cy="-98" r="9.5" fill="#B4522F" opacity="0.7"/>
      </g>
      <g data-part="sleep-zs" opacity="0" fill="#8A7E6B" font-weight="800">
        <text data-part="sleep-z1" x="45" y="-55" font-size="16">Z</text>
        <text data-part="sleep-z2" x="62" y="-75" font-size="20">z</text>
        <text data-part="sleep-z3" x="80" y="-98" font-size="24">z</text>
      </g>
    </g>
  </g>
</svg>`;
  }

  /* ---------------- الجزيئات ---------------- */
  function makeParticles(canvas, stage) {
    const ctx = canvas.getContext('2d');
    let w = 0;
    let h = 0;
    const list = [];

    const api = {
      resize() {
        const r = stage.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.round(r.width * dpr);
        canvas.height = Math.round(r.height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        w = r.width;
        h = r.height;
      },
      burst(count, colors) {
        if (!w || !h) api.resize();
        const cx = w / 2;
        const cy = h * 0.56;
        const palette = colors && colors.length ? colors : ['#DFA32B', '#B4522F', '#C0526B', '#3E7D5B'];
        for (let i = 0; i < count; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 1.6 + Math.random() * 3.6;
          list.push({
            x: cx + (Math.random() - 0.5) * 34,
            y: cy + (Math.random() - 0.5) * 34,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 1.8,
            size: 2 + Math.random() * 4,
            color: palette[Math.floor(Math.random() * palette.length)],
            alpha: 1,
            decay: 0.014 + Math.random() * 0.012,
            gravity: 0.065,
            star: Math.random() > 0.5,
          });
        }
      },
      ambient(color) {
        if (list.length > 26) return;
        if (!w || !h) api.resize();
        list.push({
          x: w * (0.28 + Math.random() * 0.44),
          y: h * 0.76,
          vx: (Math.random() - 0.5) * 0.4,
          vy: -0.4 - Math.random() * 0.6,
          size: 1.6 + Math.random() * 2.6,
          color: color || '#E7C9B8',
          alpha: 0.5,
          decay: 0.006,
          gravity: -0.004,
          star: false,
        });
      },
      draw() {
        if (!w || !h) return;
        ctx.clearRect(0, 0, w, h);
        for (let i = list.length - 1; i >= 0; i--) {
          const p = list[i];
          p.x += p.vx;
          p.y += p.vy;
          p.vy += p.gravity;
          p.alpha -= p.decay;
          if (p.alpha <= 0) {
            list.splice(i, 1);
            continue;
          }
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.fillStyle = p.color;
          if (p.star) {
            ctx.beginPath();
            for (let k = 0; k < 4; k++) {
              const a = (k * Math.PI) / 2;
              ctx.lineTo(p.x + Math.cos(a) * p.size * 1.4, p.y + Math.sin(a) * p.size * 1.4);
              ctx.lineTo(p.x + Math.cos(a + Math.PI / 4) * p.size * 0.45, p.y + Math.sin(a + Math.PI / 4) * p.size * 0.45);
            }
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      },
      clear() {
        list.length = 0;
        if (w && h) ctx.clearRect(0, 0, w, h);
      },
    };

    return api;
  }

  /* ---------------- أحداث المؤشر المشتركة ---------------- */
  let globalsBound = false;

  function bindGlobals() {
    if (globalsBound) return;
    globalsBound = true;

    window.addEventListener('pointermove', e => {
      live.forEach(inst => {
        if (!inst.root.isConnected) return;
        if (inst.drag && inst.drag.active) {
          const dx = e.clientX - inst.drag.x;
          const dy = e.clientY - inst.drag.y;
          if (Math.hypot(dx, dy) > 6) inst.drag.moved = true;
          const max = 26;
          inst.physics.offsetX = Math.max(-max, Math.min(max, dx * 0.3));
          inst.physics.offsetY = Math.max(-max, Math.min(max, dy * 0.3));
          inst.physics.rot = inst.physics.offsetX * 0.22;
        }
        if (!inst.state.eyeTracking || inst.state.still) return;
        const r = inst.stage.getBoundingClientRect();
        if (!r.width) return;
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const rx = (e.clientX - cx) / (window.innerWidth * 0.38);
        const ry = (e.clientY - cy) / (window.innerHeight * 0.38);
        inst.eyes.targetX = Math.max(-1, Math.min(1, rx)) * 10;
        inst.eyes.targetY = Math.max(-1, Math.min(1, ry)) * 7;
      });
    }, { passive: true });

    window.addEventListener('pointerup', endDrag, { passive: true });
    window.addEventListener('pointercancel', endDrag, { passive: true });
  }

  function endDrag() {
    live.forEach(inst => {
      if (!inst.drag || !inst.drag.active) return;
      inst.drag.active = false;
      try {
        if (inst.stage.hasPointerCapture && inst.drag.pointerId != null && inst.stage.hasPointerCapture(inst.drag.pointerId)) {
          inst.stage.releasePointerCapture(inst.drag.pointerId);
        }
      } catch (e) { /* تجاهل */ }
      if (!inst.drag.moved && inst.state.interactive) inst.poke();
    });
  }

  /* ---------------- التركيب ---------------- */
  function mount(host, opts = {}) {
    if (!host) return null;
    bindGlobals();

    const uid = 'b' + (++seq).toString(36);
    const root = document.createElement('div');
    root.className = 'buddy';
    root.dataset.compact = opts.compact ? 'true' : 'false';
    root.dataset.still = opts.still ? 'true' : 'false';
    root.dataset.interactive = opts.interactive ? 'true' : 'false';
    root.dataset.mood = normMood(opts.mood || opts.face || 'idle');
    const shapeName = SHAPES[opts.shape] ? opts.shape : 'cloud';
    root.dataset.shape = shapeName;
    root.dataset.accessory = opts.acc || 'beret';
    root.style.setProperty('--buddy-size', `${Math.max(64, opts.height || opts.size || 240)}px`);
    root.style.setProperty('--bubble-max', `${opts.bubbleMax || 300}px`);

    const bubbleHTML = opts.bubble === false ? '' : `
      <div class="buddy-bubble is-hidden" role="status" aria-live="polite">
        <span class="buddy-bubble-text" dir="rtl"></span><span class="buddy-caret" aria-hidden="true"></span>
      </div>`;
    const nameHTML = opts.name ? `<div class="buddy-name">${opts.nameText || 'رفيق'}</div>` : '';

    root.innerHTML = `${bubbleHTML}
      <div class="buddy-stage">
        <canvas class="buddy-particles" aria-hidden="true"></canvas>
        <div class="buddy-shadow" aria-hidden="true"></div>
        ${art(uid, uid)}
      </div>
      ${nameHTML}`;

    host.appendChild(root);

    const q = sel => root.querySelector(sel);
    const qa = sel => Array.from(root.querySelectorAll(sel));
    const stage = q('.buddy-stage');
    const svg = q('.buddy-svg');
    const bubble = q('.buddy-bubble');
    const bubbleText = q('.buddy-bubble-text');
    const rig = q('[data-part="rig"]');
    const body = q('[data-part="body"]');
    const clipPath = q('[data-part="clip"]');
    const gloss = q('[data-part="gloss"]');
    const shade = q('[data-part="shade"]');
    const face = q('[data-part="face"]');
    const blush = q('[data-part="blush"]');

    const state = {
      mood: root.dataset.mood,
      shape: shapeName,
      acc: opts.acc || 'beret',
      color: opts.color || '#DFA32B',
      compact: !!opts.compact,
      still: !!opts.still || reduceMotion,
      interactive: opts.interactive === true,
      typing: opts.typing === false ? false : (opts.typing === true ? true : !opts.compact),
      eyeTracking: opts.eyeTracking !== false && !opts.still && !reduceMotion,
      autoIdle: opts.autoIdle !== false && !opts.still && !reduceMotion,
      baseScale: 1,
    };

    const physics = {
      scaleX: 1, scaleY: 1, velX: 0, velY: 0,
      rot: 0, velRot: 0, offsetX: 0, offsetY: 0, velOffX: 0, velOffY: 0,
    };
    const eyes = {
      targetX: 0, targetY: 0, currX: 0, currY: 0,
      blinkScale: 1, nextBlinkTime: performance.now() + 2400,
      isBlinking: false, blinkStart: 0, lastMouseMove: performance.now(),
    };

    const particles = makeParticles(q('.buddy-particles'), stage);

    let current = buildShape(SHAPES[shapeName]);
    let from = current;
    let target = current;
    let morph = 1;

    const inst = {
      root, stage, svg, state, physics, eyes,
      drag: null,
      _raf: 0,
      _typeTimer: null,
      _blushTimer: null,
      _ro: null,
      _last: performance.now(),
      _destroyed: false,
    };

    function paintShape() {
      const d = toPath(current);
      body.setAttribute('d', d);
      if (clipPath) clipPath.setAttribute('d', d);
    }

    function applySquash(sx, sy, rot) {
      if (state.still) return;
      physics.scaleX = sx;
      physics.scaleY = sy;
      if (rot) physics.rot = rot;
    }

    function showBubble(text, forceInstant) {
      if (!bubble) return;
      const str = String(text == null ? '' : text);
      if (!str) return;
      bubble.setAttribute('aria-label', str);
      if (typeof speakBuddy === 'function') speakBuddy(str);
      clearInterval(inst._typeTimer);
      bubble.classList.remove('is-hidden');
      bubble.classList.add('is-entering');
      requestAnimationFrame(() => bubble.classList.remove('is-entering'));

      const instant = forceInstant || state.still || !state.typing || reduceMotion;
      if (instant) {
        bubbleText.textContent = str;
        bubble.classList.remove('is-typing');
        return;
      }

      bubbleText.textContent = '';
      bubble.classList.add('is-typing');
      const chars = Array.from(str);
      let i = 0;
      inst._typeTimer = setInterval(() => {
        if (inst._destroyed) {
          clearInterval(inst._typeTimer);
          return;
        }
        if (i >= chars.length) {
          clearInterval(inst._typeTimer);
          bubble.classList.remove('is-typing');
          return;
        }
        bubbleText.textContent += chars[i++];
      }, 18);
    }

    function updateAccOffsets() {
      const cfg = SHAPES[state.shape];
      const hatY = cfg.hatY;
      const beret = q('[data-acc="beret"]');
      const grad = q('[data-acc="gradcap"]');
      const bulb = q('[data-acc="bulb"]');
      if (beret) beret.setAttribute('transform', `translate(-4, ${hatY}) rotate(-8)`);
      if (grad) grad.setAttribute('transform', `translate(0, ${hatY - 2}) rotate(-6)`);
      if (bulb) bulb.setAttribute('transform', `translate(0, ${hatY - 20})`);
    }

    function setAcc(name) {
      state.acc = name;
      root.dataset.accessory = name;
      qa('[data-acc]').forEach(el => {
        el.style.transition = 'opacity 0.25s ease';
        el.style.opacity = el.getAttribute('data-acc') === name ? '1' : '0';
      });
      updateAccOffsets();
      applySquash(0.94, 1.08);
    }

    function setColor(hex) {
      const color = /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#DFA32B';
      state.color = color;
      const hsl = hexToHsl(color);
      const lo = hslToHex(hsl.h, Math.min(100, hsl.s + 4), Math.max(16, hsl.l - 20));
      body.setAttribute('fill', color);
      if (shade) shade.setAttribute('fill', lo);
      root.style.setProperty('--buddy-color', color);
      root.style.setProperty('--buddy-glow', hexToRgba(color, 0.16));
    }

    function setShape(name) {
      if (!SHAPES[name] || name === state.shape) return;
      state.shape = name;
      root.dataset.shape = name;
      from = {
        start: current.start.slice(),
        segments: current.segments.map(s => s.slice()),
      };
      target = buildShape(SHAPES[name]);
      morph = 0;
      if (state.still) {
        current = target;
        morph = 1;
        paintShape();
      }
      updateAccOffsets();
      applySquash(1.14, 0.88);
    }

    function resetFace() {
      qa('[data-part^="eyes-"]').forEach(el => { el.style.opacity = '0'; });
      if (q('[data-part="eyes-normal"]')) q('[data-part="eyes-normal"]').style.opacity = '1';
      if (blush) blush.style.opacity = '0';
      qa('[data-part="spark-left"], [data-part="spark-right"]').forEach(el => el.setAttribute('opacity', '0.75'));
      if (q('[data-part="think-dots"]')) q('[data-part="think-dots"]').style.opacity = '0';
      if (q('[data-part="sleep-zs"]')) q('[data-part="sleep-zs"]').style.opacity = '0';
      qa('[data-part^="mouth-"]').forEach(el => { el.style.opacity = '0'; });
      if (q('[data-part="mouth-smile"]')) q('[data-part="mouth-smile"]').style.opacity = '1';
      const l = q('[data-part="eye-left"]');
      const r = q('[data-part="eye-right"]');
      if (l) { l.setAttribute('height', '26'); l.setAttribute('y', '-13'); }
      if (r) { r.setAttribute('height', '26'); r.setAttribute('y', '-13'); }
    }

    function setMood(name, text, options) {
      const moodName = normMood(name);
      state.mood = moodName;
      root.dataset.mood = moodName;
      resetFace();

      if (moodName === 'happy') {
        const happy = q('[data-part="eyes-happy"]');
        if (happy) happy.style.opacity = '1';
        if (blush) blush.style.opacity = '1';
        if (!state.still) {
          applySquash(1.22, 0.8);
          physics.velOffY = -9;
          particles.burst(22, ['#DFA32B', '#3E7D5B', '#B4522F', '#C0526B']);
        }
      } else if (moodName === 'thinking') {
        if (q('[data-part="think-dots"]')) q('[data-part="think-dots"]').style.opacity = '1';
        if (q('[data-part="mouth-flat"]')) q('[data-part="mouth-flat"]').style.opacity = '1';
        if (q('[data-part="mouth-smile"]')) q('[data-part="mouth-smile"]').style.opacity = '0';
        const r = q('[data-part="eye-right"]');
        if (r) { r.setAttribute('height', '18'); r.setAttribute('y', '-9'); }
        if (!state.still) applySquash(0.96, 1.04, -4);
      } else if (moodName === 'explaining') {
        if (q('[data-part="mouth-open"]')) q('[data-part="mouth-open"]').style.opacity = '1';
        if (q('[data-part="mouth-smile"]')) q('[data-part="mouth-smile"]').style.opacity = '0';
        qa('[data-part="spark-left"], [data-part="spark-right"]').forEach(el => el.setAttribute('opacity', '0.9'));
        if (!state.still) applySquash(1.05, 0.96);
      } else if (moodName === 'oops') {
        const oops = q('[data-part="eyes-oops"]');
        if (oops) oops.style.opacity = '1';
        if (q('[data-part="mouth-frown"]')) q('[data-part="mouth-frown"]').style.opacity = '1';
        if (q('[data-part="mouth-smile"]')) q('[data-part="mouth-smile"]').style.opacity = '0';
        if (!state.still) applySquash(1.1, 0.9, 4);
      } else if (moodName === 'curious') {
        const l = q('[data-part="eye-left"]');
        const r = q('[data-part="eye-right"]');
        if (l) { l.setAttribute('height', '30'); l.setAttribute('y', '-15'); }
        if (r) { r.setAttribute('height', '30'); r.setAttribute('y', '-15'); }
        if (q('[data-part="mouth-o"]')) q('[data-part="mouth-o"]').style.opacity = '1';
        if (q('[data-part="mouth-smile"]')) q('[data-part="mouth-smile"]').style.opacity = '0';
        qa('[data-part="spark-left"], [data-part="spark-right"]').forEach(el => el.setAttribute('opacity', '1'));
        if (!state.still) applySquash(0.94, 1.08, 5);
      } else if (moodName === 'sleep') {
        const sleep = q('[data-part="eyes-sleep"]');
        if (sleep) sleep.style.opacity = '1';
        if (q('[data-part="sleep-zs"]')) q('[data-part="sleep-zs"]').style.opacity = '1';
        if (q('[data-part="mouth-flat"]')) q('[data-part="mouth-flat"]').style.opacity = '1';
        if (q('[data-part="mouth-smile"]')) q('[data-part="mouth-smile"]').style.opacity = '0';
        if (!state.still) applySquash(1.06, 0.94);
      }

      if (text) showBubble(text, options && options.instant);
    }

    function poke() {
      if (state.still || !state.interactive) return;
      if (state.mood === 'sleep') {
        setMood('curious', 'همم؟ هل حان وقت المذاكرة؟ أنا مستعد!');
        return;
      }
      applySquash(1.18, 0.84, (Math.random() - 0.5) * 8);
      if (blush) {
        blush.style.opacity = '1';
        clearTimeout(inst._blushTimer);
        inst._blushTimer = setTimeout(() => {
          if (state.mood !== 'happy' && blush) blush.style.opacity = '0';
        }, 1400);
      }
      particles.burst(9, [state.color, '#FFF7E8', '#DFA32B']);
      const phrases = [
        'ههه! هذا لطيف. أنا جاهز لمساعدتك في أي درس!',
        'شكراً! هل نبدأ تحدياً تعليمياً جديداً؟',
        'أنا أستمع إليك بكل تركيز! ما سؤالك التالي؟',
        'طاقتي مكتملة! هيا نتعلم شيئاً رائعاً.',
      ];
      showBubble(phrases[Math.floor(Math.random() * phrases.length)]);
    }

    function updateMorph(dt) {
      if (morph >= 1) return;
      morph = Math.min(1, morph + dt * 3.4);
      const t = 1 - Math.pow(1 - morph, 3);
      current = lerpShape(from, target, t);
      paintShape();
    }

    function updatePhysics(dt, now) {
      if (state.still) {
        rig.setAttribute('transform', 'translate(120, 130)');
        return;
      }
      const p = physics;
      const stiffness = 170;
      const damping = 13;

      let floatSpeed = 2.1;
      let floatAmp = state.compact ? 3.6 : 5.2;
      let breathAmp = 0.018;

      if (state.mood === 'sleep') {
        floatSpeed = 1.1; floatAmp = 2; breathAmp = 0.04;
      } else if (state.mood === 'happy') {
        floatSpeed = 4; floatAmp = 7.5;
      } else if (state.mood === 'explaining') {
        floatSpeed = 3; floatAmp = 3.6;
      }

      const t = now / 1000;
      const floatY = Math.sin(t * floatSpeed) * floatAmp;
      const breathX = Math.sin(t * floatSpeed + 0.5) * breathAmp;
      const breathY = -breathX * 0.85;

      if (!inst.drag || !inst.drag.active) {
        p.velX += ((1 - p.scaleX) * stiffness - p.velX * damping) * dt;
        p.velY += ((1 - p.scaleY) * stiffness - p.velY * damping) * dt;
        p.scaleX += p.velX * dt;
        p.scaleY += p.velY * dt;

        p.velRot += ((0 - p.rot) * stiffness - p.velRot * damping) * dt;
        p.rot += p.velRot * dt;

        p.velOffX += ((0 - p.offsetX) * stiffness - p.velOffX * damping) * dt;
        p.velOffY += ((0 - p.offsetY) * stiffness - p.velOffY * damping) * dt;
        p.offsetX += p.velOffX * dt;
        p.offsetY += p.velOffY * dt;
      }

      const sx = (p.scaleX + breathX) * state.baseScale;
      const sy = (p.scaleY + breathY) * state.baseScale;
      const tx = 120 + p.offsetX;
      const ty = 130 + p.offsetY + floatY;

      rig.setAttribute('transform', `translate(${tx.toFixed(2)}, ${ty.toFixed(2)}) rotate(${p.rot.toFixed(2)}) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`);

      const shadow = q('.buddy-shadow');
      if (shadow) {
        const shadowScale = (1 - floatY * 0.014) * state.baseScale;
        shadow.style.transform = `translateX(${(p.offsetX * 0.55).toFixed(1)}px) scale(${shadowScale.toFixed(3)})`;
      }
    }

    function updateEyes(dt, now) {
      if (state.still) return;
      const e = eyes;
      const eyeY = SHAPES[state.shape].eyeY || 0;

      if (state.autoIdle && now - e.lastMouseMove > 3500 && state.mood === 'idle') {
        if (Math.random() < 0.008) {
          e.targetX = (Math.random() - 0.5) * 12;
          e.targetY = (Math.random() - 0.5) * 7;
        }
      } else if (state.mood === 'thinking') {
        e.targetX = 7;
        e.targetY = -7;
      }

      const lerp = Math.min(1, dt * 10);
      e.currX += (e.targetX - e.currX) * lerp;
      e.currY += (e.targetY - e.currY) * lerp;
      face.setAttribute('transform', `translate(${e.currX.toFixed(2)}, ${(e.currY + eyeY).toFixed(2)})`);

      if (state.autoIdle && state.mood !== 'sleep' && state.mood !== 'happy') {
        if (!e.isBlinking && now >= e.nextBlinkTime) {
          e.isBlinking = true;
          e.blinkStart = now;
        }
        if (e.isBlinking) {
          const elapsed = now - e.blinkStart;
          if (elapsed < 150) {
            e.blinkScale = Math.max(0.08, Math.abs(Math.cos((elapsed / 150) * Math.PI)));
          } else {
            e.isBlinking = false;
            e.blinkScale = 1;
            e.nextBlinkTime = now + (Math.random() < 0.22 ? 220 : 2300 + Math.random() * 3200);
          }
          const l = q('[data-part="eye-left-wrap"]');
          const r = q('[data-part="eye-right-wrap"]');
          if (l) l.setAttribute('transform', `translate(-18, -6) scale(1, ${e.blinkScale.toFixed(3)})`);
          if (r) r.setAttribute('transform', `translate(18, -6) scale(1, ${e.blinkScale.toFixed(3)})`);
        }
      }
    }

    function updateIndicators(now) {
      const t = now / 1000;
      if (state.mood === 'thinking') {
        const d1 = q('[data-part="think-dot-1"]');
        const d2 = q('[data-part="think-dot-2"]');
        const d3 = q('[data-part="think-dot-3"]');
        if (d1) d1.setAttribute('cy', (-64 + Math.sin(t * 4) * 3).toFixed(1));
        if (d2) d2.setAttribute('cy', (-80 + Math.sin(t * 4 - 0.7) * 3.5).toFixed(1));
        if (d3) d3.setAttribute('cy', (-98 + Math.sin(t * 4 - 1.4) * 4).toFixed(1));
      } else if (state.mood === 'sleep') {
        const z1 = q('[data-part="sleep-z1"]');
        const z2 = q('[data-part="sleep-z2"]');
        const z3 = q('[data-part="sleep-z3"]');
        if (z1) z1.setAttribute('y', (-55 - ((t * 15) % 20)).toFixed(1));
        if (z2) z2.setAttribute('y', (-75 - (((t + 0.5) * 15) % 25)).toFixed(1));
        if (z3) z3.setAttribute('y', (-98 - (((t + 1) * 15) % 30)).toFixed(1));
        if (Math.random() < 0.02) particles.ambient('#C9B79A');
      } else if (state.mood === 'explaining' && Math.random() < 0.035) {
        particles.ambient(state.color);
      }
    }

    function tick(now) {
      if (inst._destroyed || !root.isConnected) return;
      const dt = Math.min((now - inst._last) / 1000, 0.05);
      inst._last = now;

      updateMorph(dt);
      updatePhysics(dt, now);
      updateEyes(dt, now);
      updateIndicators(now);
      particles.draw();

      inst._raf = requestAnimationFrame(tick);
    }

    /* واجهة الاستخدام */
    inst.say = text => { showBubble(text); return inst; };
    inst.clear = () => {
      clearInterval(inst._typeTimer);
      if (bubble) {
        bubble.classList.add('is-hidden');
        bubble.classList.remove('is-typing', 'is-entering');
      }
      return inst;
    };
    inst.mood = (name, text) => { setMood(name, text); return inst; };
    inst.face = (name, text) => { setMood(name, text); return inst; };
    inst.setMood = (name, text) => { setMood(name, text); return inst; };
    inst.setShape = name => { setShape(name); return inst; };
    inst.setColor = hex => { setColor(hex); return inst; };
    inst.setAccessory = name => { setAcc(name); return inst; };
    inst.poke = poke;
    inst.layout = () => particles.resize();
    inst.destroy = () => {
      inst._destroyed = true;
      cancelAnimationFrame(inst._raf);
      clearInterval(inst._typeTimer);
      clearTimeout(inst._blushTimer);
      if (inst._ro) inst._ro.disconnect();
      if (root.parentNode) root.parentNode.removeChild(root);
      live.delete(inst);
    };

    /* التهيئة */
    root.dataset.accessory = state.acc;
    setColor(state.color);
    setAcc(state.acc);
    paintShape();
    resetFace();
    setMood(root.dataset.mood, null);

    if (root.dataset.still === 'true') {
      face.setAttribute('transform', `translate(0, ${SHAPES[state.shape].eyeY || 0})`);
    }

    if (opts.say) showBubble(opts.say, opts.typing === false || opts.still);

    if (state.interactive) {
      stage.addEventListener('pointerdown', e => {
        if (!state.interactive) return;
        inst.drag = { active: true, x: e.clientX, y: e.clientY, moved: false, pointerId: e.pointerId };
        try { stage.setPointerCapture(e.pointerId); } catch (err) { /* تجاهل */ }
      });
      stage.addEventListener('click', e => {
        if (e.detail === 0) poke();
      });
    }

    live.add(inst);

    if (typeof ResizeObserver !== 'undefined') {
      inst._ro = new ResizeObserver(() => particles.resize());
      inst._ro.observe(stage);
    }
    requestAnimationFrame(() => particles.resize());
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => particles.resize()).catch(() => {});

    inst._raf = requestAnimationFrame(tick);
    return inst;
  }

  return {
    mount,
    line,
    moods: Object.keys(MOODS),
    shapes: Object.keys(SHAPES),
    destroyAll() {
      Array.from(live).forEach(inst => inst.destroy());
    },
  };
})();
