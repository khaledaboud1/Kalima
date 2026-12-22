/* =========================================================
   محادثة Gemini Live 1: صوت مباشر داخل WebView والمتصفح
   ملاحظة: خادم Gemini يرسل رسائل WebSocket كـ Blob ثنائي (وليس نصًا)،
   لذا نقرأ الإطار عبر Blob.text() أو TextDecoder قبل JSON.parse.
   ========================================================= */

const LiveChat = (() => {
  const MODEL = 'gemini-live-1';
  const INPUT_SAMPLE_RATE = 16000;
  const OUTPUT_SAMPLE_RATE = 24000;

  const state = {
    socket: null,
    stream: null,
    source: null,
    processor: null,
    mute: null,
    audio: null,
    nextAudioAt: 0,
    playing: [],
    handlers: {},
    connected: false,
    mic: false,
    nativeMic: false,
    nativeTimer: null,
    manualClose: false,
  };

  function emit(name, value) {
    const fn = state.handlers[name];
    if (typeof fn === 'function') {
      try { fn(value); } catch (e) {}
    }
  }

  function base64(bytes) {
    let out = '';
    const step = 0x8000;
    for (let i = 0; i < bytes.length; i += step) {
      out += String.fromCharCode(...bytes.subarray(i, i + step));
    }
    return btoa(out);
  }

  function pcm16(input, sourceRate) {
    const rate = sourceRate || 48000;
    const targetLength = Math.max(1, Math.floor(input.length * INPUT_SAMPLE_RATE / rate));
    const ratio = rate / INPUT_SAMPLE_RATE;
    const out = new Int16Array(targetLength);
    for (let i = 0; i < targetLength; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(Math.floor((i + 1) * ratio), input.length);
      let sum = 0;
      for (let j = start; j < end; j++) sum += input[j];
      const sample = Math.max(-1, Math.min(1, sum / Math.max(1, end - start)));
      out[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    }
    return new Uint8Array(out.buffer);
  }

  function stopPlayback() {
    state.playing.forEach(node => { try { node.stop(); } catch (e) {} });
    state.playing = [];
    state.nextAudioAt = 0;
  }

  function playPCM(data) {
    if (!data) return;
    try {
      if (!state.audio) state.audio = new (window.AudioContext || window.webkitAudioContext)();
      const raw = Uint8Array.from(atob(data), c => c.charCodeAt(0));
      const length = Math.floor(raw.byteLength / 2);
      const samples = new Float32Array(length);
      for (let i = 0; i < length; i++) {
        let value = raw[i * 2] | (raw[i * 2 + 1] << 8);
        if (value >= 0x8000) value -= 0x10000;
        samples[i] = value / 0x8000;
      }
      const buffer = state.audio.createBuffer(1, length, OUTPUT_SAMPLE_RATE);
      buffer.copyToChannel(samples, 0);
      const node = state.audio.createBufferSource();
      node.buffer = buffer;
      node.connect(state.audio.destination);
      const start = Math.max(state.audio.currentTime, state.nextAudioAt || 0);
      state.nextAudioAt = start + buffer.duration;
      state.playing.push(node);
      node.onended = () => { state.playing = state.playing.filter(x => x !== node); };
      node.start(start);
      state.audio.resume().catch(() => {});
    } catch (e) {
      emit('error', new Error('تعذّر تشغيل الصوت القادم من Gemini.'));
    }
  }

  async function frameText(data) {
    if (typeof data === 'string') return data;
    if (data instanceof Blob) {
      if (typeof data.text === 'function') return await data.text();
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error || new Error('read failed'));
        reader.readAsText(data);
      });
    }
    if (data instanceof ArrayBuffer) return new TextDecoder('utf-8').decode(data);
    if (ArrayBuffer.isView(data)) {
      return new TextDecoder('utf-8').decode(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    }
    if (data && typeof data.text === 'function') return await data.text();
    return String(data);
  }

  /* يعيد كائنًا فيه error عند وجود خطأ في الإطار، أو null غير ذلك */
  async function handleMessage(raw) {
    let data;
    try {
      data = JSON.parse(await frameText(raw));
    } catch (e) {
      return { error: new Error('وصل رد غير مفهوم من خادم Gemini Live.') };
    }
    if (!data) return null;

    if (data.setupComplete || data.setup_complete) {
      state.connected = true;
      emit('open');
      return null;
    }

    if (data.error) {
      return { error: new Error(friendlyServerError(data.error.message || data.error.status || '')) };
    }

    if (data.goAway || data.go_away) emit('goAway');

    const server = data.serverContent || data.server_content || {};
    if (server.interrupted) stopPlayback();

    const turn = server.modelTurn || server.model_turn || {};
    const parts = Array.isArray(turn.parts) ? turn.parts : [];
    parts.forEach(part => {
      const inline = part.inlineData || part.inline_data;
      if (inline && inline.data) {
        const mime = String(inline.mimeType || inline.mime_type || '');
        if (mime.startsWith('audio/pcm')) playPCM(inline.data);
      }
      if (part.text) emit('modelText', part.text);
    });

    const out = server.outputTranscription || server.output_transcription;
    const input = server.inputTranscription || server.input_transcription;
    if (out && out.text) emit('modelText', out.text);
    if (input && input.text) emit('userText', input.text);
    if (server.turnComplete || server.turn_complete) emit('turnComplete');
    return null;
  }

  function wsBase(base) {
    const clean = String(base || 'https://generativelanguage.googleapis.com').trim().replace(/\/+$/, '');
    if (/^wss?:/i.test(clean)) return clean;
    if (/^https:/i.test(clean)) return clean.replace(/^https:/i, 'wss:');
    if (/^http:/i.test(clean)) return clean.replace(/^http:/i, 'ws:');
    return 'wss://' + clean;
  }

  function friendlyServerError(message) {
    const text = String(message || '');
    if (/API key|API_KEY|invalid|permission|denied|unauth/i.test(text)) {
      return 'مفتاح Google AI غير صالح أو لا يملك صلاحية المحادثة الصوتية.';
    }
    if (/not found|not supported|unsupported|does not exist|unavailable/i.test(text)) {
      return 'نموذج Gemini Live 1 غير متاح لهذا المفتاح أو الحساب.';
    }
    if (/quota|resource exhausted|429|rate limit/i.test(text)) {
      return 'انتهت حصة استخدام Gemini Live مؤقتًا. حاول بعد قليل.';
    }
    return text ? 'رفض الخادم الاتصال: ' + text : 'رفض الخادم طلب المحادثة.';
  }

  function friendlyClose(event) {
    const reason = event && event.reason ? String(event.reason) : '';
    if (/API key|API_KEY|invalid|permission|denied|unauth/i.test(reason)) {
      return 'مفتاح Google AI غير صالح أو لا يملك صلاحية المحادثة الصوتية.';
    }
    if (/not found|not available|not supported|does not exist/i.test(reason)) {
      return 'نموذج Gemini Live 1 غير متاح لهذا المفتاح أو الحساب.';
    }
    if (/quota|resource exhausted|429/i.test(reason)) {
      return 'انتهت حصة استخدام Gemini Live مؤقتًا. حاول بعد قليل.';
    }
    if (event && event.code === 1008) return 'أُغلقت الجلسة. حاول مرة أخرى.';
    if (reason) return 'أُغلقت جلسة المحادثة: ' + reason;
    return 'تعذّر الاتصال بـ Gemini Live. تحقق من الإنترنت والمفتاح.';
  }

  function connect(options, handlers = {}) {
    state.handlers = {};
    close();
    state.handlers = handlers || {};
    state.connected = false;
    const settings = AI.settings();
    if (!settings.key) return Promise.reject(new Error('أضف مفتاح Google AI أولًا من الإعدادات.'));
    const url = `${wsBase(settings.base)}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(settings.key)}`;

    return new Promise((resolve, reject) => {
      let settled = false;
      let timer = null;
      const finish = error => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (error) reject(error);
        else resolve();
      };

      const discard = socket => {
        state.manualClose = true;
        state.connected = false;
        if (state.socket === socket) state.socket = null;
        try { socket.close(1000, 'closed'); } catch (e) {}
      };

      let socket;
      try {
        socket = new WebSocket(url);
      } catch (e) {
        finish(new Error('تعذّر فتح اتصال المحادثة الصوتية.'));
        return;
      }
      state.socket = socket;
      state.manualClose = false;
      /* الإطار الافتراضي Blob، وhandleMessage يقرأه بأي شكل. */
      try { socket.binaryType = 'blob'; } catch (e) {}

      timer = setTimeout(() => {
        const error = new Error('انتهت مهلة الاتصال بـ Gemini Live. تحقق من الإنترنت.');
        stopMic();
        finish(error);
        emit('error', error);
        discard(socket);
      }, 20000);

      socket.onopen = () => {
        if (socket !== state.socket) return;
        const instruction = [
          'You are Kalima, a friendly English conversation tutor.',
          `The learner level is ${options.level || 'A1'}.`,
          `The session goal is ${options.goal || 'free conversation'}.`,
          options.context ? `The learner context (topic) is: ${options.context}.` : '',
          'Speak only English. Use short, clear sentences suitable for the learner level. Correct one mistake gently when useful, then continue the conversation.',
          options.words && options.words.length ? `Practice these target words when natural: ${options.words.join(', ')}.` : '',
        ].filter(Boolean).join(' ');
        try {
          socket.send(JSON.stringify({ setup: {
            model: `models/${MODEL}`,
            generationConfig: { responseModalities: ['AUDIO'] },
            systemInstruction: { parts: [{ text: instruction }] },
            outputAudioTranscription: {},
            inputAudioTranscription: {},
          } }));
        } catch (e) {
          const error = new Error('تعذّر إرسال إعدادات الجلسة إلى Gemini Live.');
          finish(error);
          emit('error', error);
          discard(socket);
        }
      };

      socket.onmessage = async event => {
        if (socket !== state.socket) return;
        const result = await handleMessage(event.data);
        if (socket !== state.socket) return;
        if (result && result.error) {
          stopMic();
          finish(result.error);
          emit('error', result.error);
          discard(socket);
          return;
        }
        if (state.connected) finish();
      };

      socket.onerror = () => {
        if (socket !== state.socket) return;
        finish(new Error('تعذّر الاتصال بـ Gemini Live. تحقق من الإنترنت والمفتاح.'));
      };

      socket.onclose = event => {
        if (socket !== state.socket) return;
        const manual = state.manualClose;
        state.connected = false;
        state.socket = null;
        stopMic();
        if (!manual) {
          const error = new Error(friendlyClose(event));
          finish(error);
          emit('error', error);
        }
        emit('close');
      };
    });
  }

  function sendText(text) {
    if (!state.socket || state.socket.readyState !== WebSocket.OPEN || !state.connected) return false;
    try {
      state.socket.send(JSON.stringify({ realtimeInput: { text } }));
      return true;
    } catch (e) {
      return false;
    }
  }

  function androidBridge() {
    return window.KalimaAndroid && typeof window.KalimaAndroid.startMicCapture === 'function'
      ? window.KalimaAndroid : null;
  }

  function pumpNativeMic() {
    if (!state.mic || !state.nativeMic) return;
    if (!state.connected || !state.socket || state.socket.readyState !== WebSocket.OPEN) return;
    const bridge = androidBridge();
    if (!bridge) return;
    for (let i = 0; i < 4; i++) {
      let chunk = null;
      try { chunk = bridge.readMicChunk(); } catch (e) { break; }
      if (!chunk) break;
      try {
        state.socket.send(JSON.stringify({ realtimeInput: { audio: { data: chunk, mimeType: `audio/pcm;rate=${INPUT_SAMPLE_RATE}` } } }));
      } catch (e) { break; }
    }
  }

  async function startMic() {
    if (state.mic) return true;
    if (!state.connected || !state.socket || state.socket.readyState !== WebSocket.OPEN) {
      throw new Error('لم يكتمل الاتصال بعد. اضغط «ابدأ التحدث» للمحاولة مجددًا.');
    }
    if (!state.audio) state.audio = new (window.AudioContext || window.webkitAudioContext)();
    try { await state.audio.resume(); } catch (e) {}

    let stream = null;
    let lastError = null;
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
      } catch (e1) {
        lastError = e1;
        if (e1 && (e1.name === 'NotAllowedError' || e1.name === 'SecurityError' || e1.name === 'NotFoundError')) {
          stream = null;
        } else {
          try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
          catch (e2) { lastError = e2; stream = null; }
        }
      }
    }

    if (stream) {
      if (!state.connected || !state.socket || state.socket.readyState !== WebSocket.OPEN) {
        stream.getTracks().forEach(track => { try { track.stop(); } catch (e) {} });
        throw new Error('انقطع الاتصال قبل تشغيل الميكروفون. اضغط «ابدأ التحدث» لإعادة الاتصال.');
      }
      state.stream = stream;
      state.source = state.audio.createMediaStreamSource(state.stream);
      state.processor = state.audio.createScriptProcessor(4096, 1, 1);
      state.mute = state.audio.createGain();
      state.mute.gain.value = 0;
      state.processor.onaudioprocess = e => {
        if (!state.mic || !state.connected || !state.socket || state.socket.readyState !== WebSocket.OPEN) return;
        const bytes = pcm16(e.inputBuffer.getChannelData(0), e.inputBuffer.sampleRate);
        if (!bytes.length) return;
        try {
          state.socket.send(JSON.stringify({ realtimeInput: { audio: { data: base64(bytes), mimeType: `audio/pcm;rate=${INPUT_SAMPLE_RATE}` } } }));
        } catch (err) {}
      };
      state.source.connect(state.processor);
      state.processor.connect(state.mute);
      state.mute.connect(state.audio.destination);
      state.mic = true;
      emit('mic', true);
      return true;
    }

    /* مسار أندرويد الاحتياطي: تسجيل مباشر عبر AudioRecord إن تعذّر getUserMedia داخل WebView */
    const bridge = androidBridge();
    if (bridge) {
      let started = false;
      try { started = !!bridge.startMicCapture(); } catch (e) { lastError = e; }
      if (started) {
        state.mic = true;
        state.nativeMic = true;
        state.nativeTimer = setInterval(pumpNativeMic, 60);
        pumpNativeMic();
        emit('mic', true);
        return true;
      }
      let allowed = true;
      try { allowed = typeof bridge.hasMicPermission === 'function' ? !!bridge.hasMicPermission() : true; } catch (e) {}
      if (!allowed) {
        try { if (typeof bridge.requestMicPermission === 'function') bridge.requestMicPermission(); } catch (e) {}
        throw new Error('اسمح للميكروفون من نافذة الإذن التي ستظهر، ثم اضغط «ابدأ التحدث» مجددًا.');
      }
    }

    const name = lastError && lastError.name ? lastError.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new Error('لم يُسمح بالميكروفون. اسمح للميكروفون من إعدادات الهاتف ثم أعد المحاولة.');
    if (name === 'NotFoundError') throw new Error('لم يُعثر على ميكروفون في هذا الجهاز.');
    if (name === 'NotReadableError' || name === 'AbortError') throw new Error('الميكروفون مشغول من تطبيق آخر أو تعذّر تشغيله. أغلق التطبيقات الأخرى وحاول مجددًا.');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('الميكروفون غير متاح في هذا الجهاز.');
    throw new Error('تعذّر تشغيل الميكروفون على هذا الجهاز. حاول مرة أخرى.');
  }

  function stopMic() {
    const was = state.mic;
    state.mic = false;
    if (state.nativeTimer) { clearInterval(state.nativeTimer); state.nativeTimer = null; }
    if (state.nativeMic) {
      state.nativeMic = false;
      const bridge = androidBridge();
      if (bridge) { try { bridge.stopMicCapture(); } catch (e) {} }
    }
    if (state.processor) {
      state.processor.onaudioprocess = null;
      try { state.processor.disconnect(); } catch (e) {}
      state.processor = null;
    }
    if (state.source) { try { state.source.disconnect(); } catch (e) {} state.source = null; }
    if (state.mute) { try { state.mute.disconnect(); } catch (e) {} state.mute = null; }
    if (state.stream) {
      state.stream.getTracks().forEach(track => { try { track.stop(); } catch (e) {} });
      state.stream = null;
    }
    if (was) emit('mic', false);
  }

  function close() {
    state.manualClose = true;
    stopMic();
    stopPlayback();
    const socket = state.socket;
    state.socket = null;
    state.connected = false;
    if (socket) {
      try { socket.close(1000, 'closed'); } catch (e) {}
    }
  }

  return {
    connect,
    sendText,
    startMic,
    stopMic,
    close,
    isConnected: () => state.connected,
    isMicOn: () => state.mic,
  };
})();
