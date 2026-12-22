// Batucada engine v2: humanized samba/pagode percussion, synthesized with Web Audio.
// Loop = 4 bars of 2/4 = 32 sixteenth steps. Humanization: samba micro-timing,
// random timing/velocity jitter, ghost notes, phrase-end fills, stereo room reverb.
(function () {
  let ctx = null, bus = null, master = null, noiseBuf = null, verbIn = null;
  const pans = {};

  function makeImpulse(sec, decay) {
    const n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
    }
    return b;
  }
  let vol = 0.8, silentEl = null;
  // iOS: make Web Audio play even when the ring/silent switch is on, and unlock it inside the tap
  function unlock() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    try {
      if (!silentEl) { silentEl = new Audio('data:audio/wav;base64,UklGRmQfAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YUAfAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=='); silentEl.loop = true; silentEl.setAttribute('playsinline', ''); }
      const pr = silentEl.play(); if (pr && pr.catch) pr.catch(() => {});
    } catch (e) {}
    try {
      const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource();
      s.buffer = b; s.connect(ctx.destination); s.start(0);
    } catch (e) {}
  }
  function init() {
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = vol;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = 0.004; comp.release.value = 0.12;
    master.connect(comp); comp.connect(ctx.destination);
    bus = ctx.createGain(); bus.connect(master);
    // small room
    const conv = ctx.createConvolver(); conv.buffer = makeImpulse(1.1, 3.2);
    const wet = ctx.createGain(); wet.gain.value = 0.22;
    const pre = ctx.createBiquadFilter(); pre.type = 'highpass'; pre.frequency.value = 250;
    verbIn = ctx.createGain(); verbIn.connect(pre); pre.connect(conv); conv.connect(wet); wet.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const P = { surdo: 0, pandeiro: -0.25, repique: 0.3, tamborim: 0.45, ganza: -0.45, agogo: 0.2 };
    for (const k in P) {
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
      if (p.pan) p.pan.value = P[k];
      const send = ctx.createGain(); send.gain.value = k === 'surdo' ? 0.25 : 0.8;
      p.connect(bus); p.connect(send); send.connect(verbIn);
      pans[k] = p;
    }
  }
  const r = (a, b) => a + Math.random() * (b - a);

  function env(t, g, att, dec, dest) {
    const v = ctx.createGain();
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(Math.max(g, 0.0002), t + att);
    v.gain.exponentialRampToValueAtTime(0.0001, t + att + dec);
    v.connect(dest); return v;
  }
  function tone(dest, t, f0, f1, dec, g, type, bend) {
    const o = ctx.createOscillator(); o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + (bend || dec * 0.7));
    o.connect(env(t, g, 0.002, dec, dest)); o.start(t); o.stop(t + dec + 0.05);
  }
  function noise(dest, t, ftype, freq, dec, g, q, att) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = ftype; f.frequency.value = freq; f.Q.value = q || 0.7;
    s.connect(f); f.connect(env(t, g, att || 0.001, dec, dest));
    s.start(t, Math.random() * 1.5); s.stop(t + dec + 0.05);
  }
  // pandeiro jingles: several metallic resonances, slightly smeared attack
  function jingles(dest, t, g, len) {
    const fs = [5200, 6900, 8800, 11000];
    for (const f of fs) noise(dest, t + r(0, 0.004), 'bandpass', f * r(0.97, 1.03), len * r(0.8, 1.2), g * r(0.6, 1), 6, 0.0025);
    noise(dest, t, 'highpass', 9000, len * 0.6, g * 0.5);
  }

  // voices: (t, hit, vel)
  const voices = {
    surdo(t, h, v) { const d = pans.surdo;
      if (h === 'o') { // open, resonant: fundamental + second mode + beater thump
        tone(d, t, 105, 52, 0.75, 0.9 * v, 'sine', 0.18);
        tone(d, t, 160, 95, 0.25, 0.18 * v, 'sine');
        noise(d, t, 'lowpass', 500, 0.04, 0.35 * v);
      } else if (h === 'm') { // muted by hand
        tone(d, t, 95, 70, 0.11, 0.55 * v, 'sine');
        noise(d, t, 'lowpass', 400, 0.03, 0.25 * v);
      } else { // 'g' ghost/tap on skin
        tone(d, t, 120, 90, 0.06, 0.22 * v);
      }
    },
    pandeiro(t, h, v) { const d = pans.pandeiro;
      if (h === 'b') { tone(d, t, 210, 150, 0.16, 0.42 * v, 'sine'); jingles(d, t, 0.16 * v, 0.07); }
      else if (h === 's') { noise(d, t, 'bandpass', 1500, 0.05, 0.45 * v, 1.1); tone(d, t, 330, 260, 0.05, 0.18 * v); jingles(d, t, 0.22 * v, 0.08); }
      else if (h === 'a') jingles(d, t, 0.3 * v, 0.11);
      else jingles(d, t, 0.12 * v, 0.055);
    },
    repique(t, h, v) { const d = pans.repique;
      if (h === 'a') { tone(d, t, 420, 300, 0.12, 0.38 * v, 'triangle'); noise(d, t, 'bandpass', 3000, 0.035, 0.3 * v, 1.2); }
      else if (h === 'x') { tone(d, t, 330, 250, 0.1, 0.32 * v, 'triangle'); noise(d, t, 'bandpass', 2200, 0.025, 0.18 * v, 1.2); }
      else { noise(d, t, 'bandpass', 2600, 0.02, 0.1 * v, 1.5); } // ghost finger
    },
    tamborim(t, h, v) { const d = pans.tamborim;
      tone(d, t, 1150 * r(0.98, 1.02), 860, 0.05, 0.25 * v, 'triangle');
      noise(d, t, 'highpass', 4000, 0.03, 0.2 * v);
    },
    ganza(t, h, v) { const d = pans.ganza;
      noise(d, t, 'bandpass', 6000 * r(0.95, 1.05), h === 'a' ? 0.075 : 0.045, (h === 'a' ? 0.2 : 0.09) * v, 0.9, 0.006);
    },
    agogo(t, h, v) { const d = pans.agogo;
      const f = h === 'h' ? 1320 : 990;
      tone(d, t, f, f * 0.995, 0.22, 0.12 * v, 'sine'); tone(d, t, f * 2.7, f * 2.69, 0.08, 0.04 * v, 'sine');
    },
  };

  // 8-step bar strings (one 2/4 bar of 16ths). Patterns list 4 bars; bar 4 is the "turn" with a fill.
  // surdo: o open, m muted, g ghost | pandeiro: b thumb, s slap, a accent jingle, j jingle
  // repique: a accent, x hit, g ghost | others: x hit, a accent, h/l agogo high/low
  const STYLES = {
    pagode: { name: 'פגודה', bars: {
      surdo:    ['m..go.m.', 'm..go.m.', 'm..go.m.', 'm.mgo.oo'],
      pandeiro: ['bjsabjsa', 'bjsabjsa', 'bjsabjsa', 'bjsabsss'],
      repique:  ['g.x.a.xg', '.gx.a.x.', 'g.x.a.xg', 'a.xa.xaa'],
      tamborim: ['x..x..x.', '..x..x..', 'x..x..x.', '..x.x.xx'],
      ganza:    ['jjajjjaj', 'jjajjjaj', 'jjajjjaj', 'jjajjjaj'],
      agogo:    ['........', '........', '........', '........'] } },
    partido: { name: 'פרטידו אלטו', bars: {
      surdo:    ['m...o...', 'm...o.m.', 'm...o...', 'm.m.o.oo'],
      pandeiro: ['bjsabjsa', 'bjsabjsa', 'bjsabjsa', 'bjsabsss'],
      repique:  ['.a..a.a.', 'a..a..a.', '.a..a.a.', 'a..a.aaa'],
      tamborim: ['.x..x.x.', 'x..x..x.', '.x..x.x.', 'x..x.xxx'],
      ganza:    ['jjajjjaj', 'jjajjjaj', 'jjajjjaj', 'jjajjjaj'],
      agogo:    ['........', '........', '........', '........'] } },
    samba: { name: 'סמבה', bars: {
      surdo:    ['m...o..m', 'm...o.m.', 'm...o..m', 'm.o.o.oo'],
      pandeiro: ['bjjabjja', 'bjjabjja', 'bjjabjja', 'bjjabsss'],
      repique:  ['a.xxa.x.', 'a.xxa.xx', 'a.xxa.x.', 'aaxaaxaa'],
      tamborim: ['x.xx.x.x', '.xx.x.x.', 'x.xx.x.x', '.xx.xxxx'],
      ganza:    ['jjajjjaj', 'jjajjjaj', 'jjajjjaj', 'jjajjjaj'],
      agogo:    ['h.l.h..l', 'h.l..l..', 'h.l.h..l', 'h.l.h.ll'] } },
    devagar: { name: 'פגודה רומנטי', bars: {
      surdo:    ['m.......', 'o.......', 'm.......', 'o...m.m.'],
      pandeiro: ['b.ja.jsa', 'b.ja.jsa', 'b.ja.jsa', 'b.jab.sa'],
      repique:  ['......x.', '....a...', '......x.', '....a.aa'],
      tamborim: ['........', '........', '........', '........'],
      ganza:    ['j.ja.jaj', 'j.ja.jaj', 'j.ja.jaj', 'j.ja.jaj'],
      agogo:    ['........', '........', '........', '........'] } },
  };
  const INSTR = [['surdo', 'טנטן/סורדו'], ['pandeiro', 'פנדרו'], ['repique', 'רפיקה'], ['tamborim', 'טמבורים'], ['ganza', 'גנזה'], ['agogo', 'אגוגו']];
  // samba micro-timing per 16th inside a beat (fraction of a 16th): 2nd late-ish, 4th anticipated
  const FEEL = [0, 0.11, 0.08, 0.02]; // measured from the reference recording
  const VELPOS = [1, 0.7, 0.85, 0.75]; // natural dynamic contour inside each beat

  const B = {
    STYLES, INSTR,
    bpm: 92, style: 'pagode', human: 0.6,
    on: { surdo: true, pandeiro: true, repique: true, tamborim: true, ganza: false, agogo: true },
    playing: false, onBeat: null,
    loops: [
      { id: 'ref80', name: 'בטוקדה אמיתית', bpm: 80.16, bars: 8, url: 'data/loop80.bin', enc: true, builtin: true },
      { id: 'ref95', name: 'בטוקדה אמיתית 2', bpm: 94.74, bars: 8, url: 'data/loop95.bin', enc: true, builtin: true },
    ],
    preload() { for (const L of this.loops) if (L.url && !L.data && !L.loading) { L.loading = fetch(L.url).then(r => r.arrayBuffer()).then(async d => { L.data = L.enc ? await window.siteDecrypt(d) : d; L.plain = true; }).catch(() => {}); } },
    // recorded loop: {id, name, bpm, bars, data(ArrayBuffer), buf}
    async decodeLoops() {
      if (!ctx) return;
      for (const L of this.loops) if (!L.buf && !L.bad) {
        try {
          if (!L.data && L.url) L.data = await (await fetch(L.url)).arrayBuffer();
          if (L.enc && !L.plain) { L.data = await window.siteDecrypt(L.data); L.plain = true; }
          L.buf = await ctx.decodeAudioData(L.data.slice(0));
        } catch (e) { L.bad = true; }
      }
    },
    volume(v) { vol = v; if (master) master.gain.value = v; },
    // short plucked-string sound, for hearing a chord shape
    pluck(notes) {
      init(); unlock(); if (ctx.state !== 'running') { try { ctx.resume(); } catch (e) {} }
      const sr = ctx.sampleRate;
      notes.forEach((m, i) => {
        const N = Math.round(sr / (440 * Math.pow(2, (m - 69) / 12))), n = Math.floor(sr * 1.4);
        const b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
        for (let k = 0; k < N; k++) d[k] = Math.random() * 2 - 1;
        for (let k = N; k < n; k++) d[k] = 0.4975 * (d[k - N] + d[k - N + 1 < k ? k - N + 1 : k - N]);
        const s = ctx.createBufferSource(), g = ctx.createGain(); g.gain.value = 0.28;
        s.buffer = b; s.connect(g); g.connect(master); s.start(ctx.currentTime + 0.03 + i * 0.035);
      });
      if (!this.playing) setTimeout(() => { if (!this.playing && silentEl) silentEl.pause(); }, 1700);
    },
    // the microphone needs the phone's audio session released from "playback only"
    micMode(on) {
      this.stop();
      try { if (navigator.audioSession) navigator.audioSession.type = on ? 'play-and-record' : 'auto'; } catch (e) {}
    },
    async start() {
      const my = ++token;
      init(); unlock(); if (ctx.state !== 'running') { try { ctx.resume(); } catch (e) {} }
      if (this.playing) return;
      if (this.style.startsWith('loop:')) await this.decodeLoops();
      if (my !== token) return; // stopped or left the song while the loop was loading
      this.playing = true; step = 0; bar = 0; loopStep = 0; next = ctx.currentTime + 0.1;
      timer = setInterval(sched, 25); sched();
    },
    stop() { token++; this.playing = false; clearInterval(timer); try { silentEl && silentEl.pause(); } catch (e) {} },
  };
  let token = 0, step = 0, bar = 0, next = 0, timer = 0, drift = 0;
  const PRE = 0.03, LEAD = 0.03;
  // One slice of the recording. Neighbours cross-fade over XF so the sum stays level at every seam.
  const XF = 0.008;
  function playSlice(c, dest, buf, off, t, dur, d0) {
    const t0 = Math.max(c.currentTime, t), len = Math.min(dur, d0), slow = dur > d0 + 0.001;
    const end = t0 + len, tail = slow ? Math.min(0.02, dur - d0 + XF) : XF; // slower than recorded: let the hit ring out a little
    const src = c.createBufferSource(), g = c.createGain(); src.buffer = buf;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(1, t0 + XF);
    g.gain.setValueAtTime(1, end); g.gain.linearRampToValueAtTime(0, end + tail);
    src.connect(g); g.connect(dest); src.start(t0, Math.max(0, off), len + tail + 0.005);
  }
  B.playSlice = playSlice;
  function schedLoop(L) {
    const dur = 60 / B.bpm / 4, d0 = 60 / L.bpm / 4, n = L.bars * 8;
    while (next < ctx.currentTime + 0.15) {
      const i = loopStep % n;
      playSlice(ctx, master, L.buf, i * d0 + PRE - LEAD, next - LEAD, dur, d0);
      if (i % 4 === 0 && B.onBeat) { const beat = (i / 4) % 2, tt = next; setTimeout(() => B.onBeat && B.onBeat(beat), Math.max(0, (tt - ctx.currentTime) * 1000)); }
      next += dur; loopStep++;
    }
  }
  let loopStep = 0;
  function sched() {
    if (B.style.startsWith('loop:')) {
      const L = B.loops.find(x => 'loop:' + x.id === B.style);
      if (L && L.buf) return schedLoop(L);
      B.style = 'pagode';
    }
    const st = STYLES[B.style].bars, H = B.human;
    const dur = 60 / B.bpm / 4;
    while (next < ctx.currentTime + 0.15) {
      const pos = step % 4;
      drift = drift * 0.85 + r(-1, 1) * 0.0015 * H; // slow shared push/pull, like a real group
      // play the fill bar only on every 2nd cycle, so the groove isn't too busy
      const b = bar === 3 && (cycle % 2 === 0) ? 3 : bar === 3 ? 1 : bar;
      for (const [k] of INSTR) {
        if (!B.on[k]) continue;
        let h = st[k][b][step];
        // occasional ghost notes on empty steps (humanized fill-in)
        if (h === '.' && H > 0) {
          if (k === 'repique' && Math.random() < 0.18 * H) h = 'g';
          else if (k === 'surdo' && pos === 3 && Math.random() < 0.12 * H) h = 'g';
        }
        if (h === '.') continue;
        let v = VELPOS[pos] * (h === 'a' || h === 'o' || h === 's' ? 1 : h === 'g' ? 0.45 : 0.82);
        v *= 1 + r(-0.18, 0.12) * H;
        const t = next + FEEL[pos] * dur * (0.4 + H) + drift + r(-0.006, 0.006) * H;
        voices[k](Math.max(t, ctx.currentTime), h, Math.min(1.1, v));
      }
      if (pos === 0 && B.onBeat) { const beat = step / 4, tt = next; setTimeout(() => B.onBeat && B.onBeat(beat), Math.max(0, (tt - ctx.currentTime) * 1000)); }
      next += dur;
      step++;
      if (step === 8) { step = 0; bar = (bar + 1) % 4; if (bar === 0) cycle++; }
    }
  }
  let cycle = 1;
  window.Batucada = B;
})();
