/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Sound effects and three music pieces are generated at runtime; three more pieces and the battle theme are
   streamed MP3 files (public/music, -20 LUFS like the generated pieces). */
'use strict';
(function (VE) {
  const MUS_BASE = 0.5, MUS_GAP = 2.5;   // muziekbus bij 100%; stilte tussen twee stukken (s)
  /* MP3-stukken (gestreamd met een audio-element: geen 80 MB aan gedecodeerde samples in het geheugen) */
  const FILES = [
    { name: 'Peaceful Lands', src: 'public/music/peaceful_lands.mp3' },
    { name: 'The Growing Kingdom', src: 'public/music/the_growing_kingdom.mp3' },
    { name: 'A New Beginning', src: 'public/music/a_new_beginning.mp3' }
  ];
  const BATTLE = { name: 'Defend the Kingdom', src: 'public/music/defend_the_kingdom.mp3' };
  /* gevechtsmuziek: blijft nog BATTLE_HOLD s na de laatste melding en speelt minstens BATTLE_MIN s;
     in 1,5 s erin, in 3 s eruit; daarna komt de vredesmuziek terug waar hij gebleven was */
  const BATTLE_HOLD = 3, BATTLE_MIN = 15, FADE_IN = 1.5, FADE_OUT = 3, RESTART_AFTER = 45;
  const url = src => src + (VE.VERSION ? '?v=' + VE.VERSION : '');
  /* stille WAV van 0,05 s: ontgrendelt de audio-elementen tijdens het eerste tikje (iOS) */
  function silentWav() {
    const n = 2205, b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer), w = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 44100, true); v.setUint32(28, 88200, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    let bin = ''; for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]);
    return 'data:audio/wav;base64,' + btoa(bin);
  }
  const A = VE.audio = {
    ctx: null, sfxOn: true, musicOn: true, musicVol: 0.7, bag: [], lastTrack: -1, cur: null, next: null, trackLog: [], notesPlayed: 0, fileTicks: 0, FILES, BATTLE,
    battleOn: false, battleUntil: -1, battleT0: -1e9, battleEnd: -1e9, battleLog: [], peaceFadeEnd: 0, battleFadeEnd: 0, lx: 32, lz: 32, ld: 20, last: {}, started: false,
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
      const c = this.ctx;
      this.master = c.createGain(); this.master.gain.value = 0.9; this.master.connect(c.destination);
      this.sfx = c.createGain(); this.sfx.gain.value = this.sfxOn ? 0.55 : 0; this.sfx.connect(this.master);
      this.amb = c.createGain(); this.amb.gain.value = this.sfxOn ? 0.5 : 0; this.amb.connect(this.master);
      this.mus = c.createGain(); this.mus.gain.value = this.musicGain(); this.mus.connect(this.master);
      this.peace = c.createGain(); this.peace.connect(this.mus);                                  // vredesmuziek
      this.war = c.createGain(); this.war.gain.value = 0; this.war.connect(this.mus);             // gevechtsmuziek
      if (VE.music) this.synth = new VE.music.Synth(c, this.peace);
      this.initFiles();
      const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this.startAmbience();
      this.timer = setInterval(() => this.tick(), 120);
      this.birdT = c.currentTime + 2;
    },
    setSfx(on) { this.sfxOn = on; if (this.ctx) { this.sfx.gain.value = on ? 0.55 : 0; this.amb.gain.value = on ? 0.5 : 0; } },
    setMusic(on) { this.musicOn = on; this.applyMusic(); },
    noise(dest) { const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.connect(dest); return s; },
    startAmbience() {
      const c = this.ctx;
      // babbling brook
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 0.6;
      const g1 = c.createGain(); g1.gain.value = 0.035; bp.connect(g1); g1.connect(this.amb);
      const lfo = c.createOscillator(); lfo.frequency.value = 0.23; const lg = c.createGain(); lg.gain.value = 0.012; lfo.connect(lg); lg.connect(g1.gain); lfo.start();
      this.noise(bp).start();
      // soft wind
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
      const g2 = c.createGain(); g2.gain.value = 0.05; lp.connect(g2); g2.connect(this.amb);
      const lfo2 = c.createOscillator(); lfo2.frequency.value = 0.07; const lg2 = c.createGain(); lg2.gain.value = 0.035; lfo2.connect(lg2); lg2.connect(g2.gain); lfo2.start();
      this.noise(lp).start();
    },
    env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); },
    tone(type, f0, f1, dur, vol, t, dest, attack) {
      const c = this.ctx; t = t || c.currentTime;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      this.env(g, t, attack || 0.005, vol, dur);
      o.connect(g); g.connect(dest || this.sfx); o.start(t); o.stop(t + dur + 0.05);
    },
    burst(ftype, freq, q, dur, vol, t, dest) {
      const c = this.ctx; t = t || c.currentTime;
      const s = c.createBufferSource(); s.buffer = this.noiseBuf;
      const f = c.createBiquadFilter(); f.type = ftype; f.frequency.value = freq; f.Q.value = q || 1;
      const g = c.createGain(); this.env(g, t, 0.003, vol, dur);
      s.connect(f); f.connect(g); g.connect(dest || this.sfx);
      s.start(t, Math.random()); s.stop(t + dur + 0.05);
    },
    play(name, x, z) {
      if (!this.ctx || !this.sfxOn) return;
      const c = this.ctx, now = c.currentTime;
      let vol = 1;
      if (x !== undefined) {
        const d = Math.hypot(x - this.lx, z - this.lz);
        vol = VE.clamp(1.15 - d / (this.ld * 0.7 + 4), 0, 1) * VE.clamp(1.4 - this.ld / 40, 0.35, 1);
        if (vol < 0.04) return;
      }
      const minGap = { bow: 0.08, thud2: 0.06, march: 0.6, chop: 0.07, hammer: 0.06, pick: 0.07, coin: 0.09, plant: 0.1, arrive: 0.5, clang: 0.05, swish: 0.05, thump: 0.05, shieldhit: 0.05, xbow: 0.08, cry: 1.6, bodyfall: 0.12 }[name] || 0.03;
      if (this.last[name] && now - this.last[name] < minGap) return;
      this.last[name] = now;
      switch (name) {
        case 'click': this.tone('sine', 700, 520, 0.07, 0.18 * vol); break;
        case 'place': this.burst('lowpass', 500, 1, 0.12, 0.5 * vol); this.tone('sine', 150, 80, 0.15, 0.4 * vol); break;
        case 'road': this.burst('bandpass', 900, 0.8, 0.07, 0.18 * vol); break;
        case 'chop': this.burst('bandpass', 1100, 2, 0.06, 0.45 * vol); this.tone('triangle', 230, 120, 0.08, 0.3 * vol); break;
        case 'pick': this.tone('triangle', 1600, 1500, 0.07, 0.18 * vol); this.burst('highpass', 3000, 1, 0.04, 0.2 * vol); break;
        case 'hammer': this.tone('triangle', 950, 900, 0.05, 0.15 * vol); this.tone('sine', 1420, 1400, 0.04, 0.08 * vol); break;
        case 'fall': { const t = now; this.tone('sawtooth', 160, 70, 0.5, 0.05 * vol, t); this.burst('lowpass', 700, 1, 0.5, 0.35 * vol, t + 0.35); this.tone('sine', 90, 50, 0.3, 0.35 * vol, t + 0.4); break; }
        case 'plant': this.tone('sine', 320, 520, 0.12, 0.15 * vol); break;
        case 'creak': this.tone('sawtooth', 170, 80, 0.9, 0.045 * vol); this.tone('sawtooth', 130, 95, 0.6, 0.03 * vol, now + 0.25); break;   // kraken van de vallende boom
        case 'thud': this.burst('lowpass', 600, 1, 0.45, 0.4 * vol); this.tone('sine', 95, 45, 0.35, 0.4 * vol); break;                         // boom komt neer
        case 'bow': this.tone('triangle', 420, 160, 0.12, 0.14 * vol); this.burst('highpass', 2400, 1, 0.05, 0.1 * vol); break;          // pees die loslaat
        case 'thud2': this.burst('lowpass', 900, 1, 0.07, 0.22 * vol); this.tone('sine', 180, 120, 0.06, 0.12 * vol); break;              // pijl in het stro
        case 'thwack': this.burst('bandpass', 700, 1.5, 0.07, 0.35 * vol); this.tone('triangle', 260, 150, 0.06, 0.2 * vol); break;       // speer in de paal
        // gevechten (geen bloed: alleen metaal, hout en doffe klappen)
        case 'clang': this.tone('square', 1850, 1720, 0.16, 0.035 * vol); this.tone('triangle', 2630, 2480, 0.3, 0.09 * vol); this.tone('sine', 3950, 3900, 0.22, 0.05 * vol); this.burst('highpass', 4200, 1, 0.04, 0.22 * vol); break;   // kling op kling / schild
        case 'shieldhit': this.burst('lowpass', 1300, 1, 0.08, 0.4 * vol); this.tone('triangle', 430, 300, 0.1, 0.2 * vol); break;     // pijl of klap op een houten schild
        case 'swish': this.burst('bandpass', 1500, 0.8, 0.13, 0.2 * vol); break;                                                         // slag door de lucht
        case 'thump': this.burst('lowpass', 520, 1, 0.08, 0.38 * vol); this.tone('sine', 150, 80, 0.08, 0.25 * vol); break;             // raak (doffe klap)
        case 'xbow': this.tone('triangle', 320, 90, 0.1, 0.22 * vol); this.burst('bandpass', 1700, 2, 0.05, 0.28 * vol); break;          // kruisboog
        case 'bodyfall': this.burst('lowpass', 380, 1, 0.28, 0.42 * vol); this.tone('sine', 105, 50, 0.22, 0.3 * vol, now + 0.02); break;
        case 'cry': [220, 262, 330, 196].forEach((f, i) => { this.tone('sawtooth', f * 0.92, f * 1.18, 0.5, 0.022 * vol, now + i * 0.035, null, 0.06); }); this.burst('bandpass', 850, 1.2, 0.45, 0.07 * vol, now + 0.02); break;   // strijdkreet
        case 'march': [0, 0.16, 0.32].forEach(d => this.burst('lowpass', 380, 1, 0.08, 0.3 * vol, now + d)); break;                       // in de pas
        case 'coin': this.tone('sine', 1318, 1318, 0.12, 0.13 * vol); this.tone('sine', 1760, 1760, 0.2, 0.12 * vol, now + 0.07); break;
        case 'done': [523, 659, 784, 1046].forEach((f, i) => this.tone('triangle', f, f, 0.22, 0.2, now + i * 0.08)); break;
        case 'fanfare': [392, 523, 659, 784, 659, 784, 1046].forEach((f, i) => { this.tone('triangle', f, f, 0.32, 0.22, now + i * 0.13); this.tone('square', f / 2, f / 2, 0.25, 0.03, now + i * 0.13); }); break;
        case 'demolish': this.burst('lowpass', 420, 1, 0.45, 0.6 * vol); this.tone('sine', 110, 50, 0.4, 0.4 * vol); break;
        case 'arrive': this.tone('sine', 784, 784, 0.12, 0.08 * vol); this.tone('sine', 988, 988, 0.18, 0.08 * vol, now + 0.1); break;
        case 'error': this.tone('square', 220, 180, 0.12, 0.06); break;
        case 'open': this.tone('triangle', 520, 780, 0.09, 0.12); break;
      }
    },
    /* ---------- muziek (stukken: js/music.js) ---------- */
    musicGain() { return this.musicOn ? MUS_BASE * this.musicVol * this.musicVol : 0; },   // kwadratisch: voelt gelijkmatig aan
    applyMusic() {
      if (!this.ctx) return;
      const g = this.mus.gain, now = this.ctx.currentTime;
      g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(this.musicGain(), now + 0.05);
    },
    /* schuifregelaar: 0..1; meteen hoorbaar, ook midden in een stuk */
    setMusicVol(v) {
      this.musicVol = VE.clamp(+v || 0, 0, 1);
      if (this.musicVol > 0) this.musicOn = true;
      this.applyMusic();
    },
    /* twee audio-elementen (vrede en gevecht), elk via de Web Audio-graaf naar zijn eigen bus */
    initFiles() {
      if (typeof Audio === 'undefined' || !this.ctx.createMediaElementSource) return;
      const mk = (bus, loop) => {
        const el = new Audio(); el.preload = 'none'; el.loop = loop;
        try { this.ctx.createMediaElementSource(el).connect(bus); } catch (e) { return null; }
        // ontgrendelen binnen het tikje dat init() aanroept (iOS staat later afspelen dan ook zonder tikje toe)
        el.src = silentWav(); const p = el.play(); if (p && p.catch) p.catch(() => {});
        return el;
      };
      this.peaceEl = mk(this.peace, false);
      this.warEl = mk(this.war, true);
      if (this.peaceEl) this.peaceEl.addEventListener('ended', () => {
        const cur = this.cur;
        if (cur && cur.file && cur.started && cur.el === this.peaceEl && !cur.ended) { cur.ended = true; cur.len = Math.min(cur.len, this.ctx.currentTime - cur.t0); }
      });
      document.addEventListener('visibilitychange', () => this.syncEls());
    },
    nTracks() { return (VE.music ? VE.music.TRACKS.length : 0) + (this.peaceEl ? FILES.length : 0); },
    /* stuk i: eerst de gespeelde stukken uit js/music.js, daarna de MP3's */
    buildTrack(i) {
      const nT = VE.music ? VE.music.TRACKS.length : 0;
      if (i < nT) return VE.music.build(i, (Math.random() * 1e9) | 0);
      const F = FILES[i - nT];
      return { file: true, i, name: F.name, src: F.src, len: Infinity, el: this.peaceEl, started: false, ended: false };
    },
    /* schudzak: alle stukken komen aan bod voordat er één terugkeert, nooit twee keer hetzelfde na elkaar */
    pickTrack() {
      if (!this.bag.length) {
        const b = Array.from({ length: this.nTracks() }, (_, i) => i);
        for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
        if (b[0] === this.lastTrack) { const j = 1 + Math.floor(Math.random() * (b.length - 1)); [b[0], b[j]] = [b[j], b[0]]; }
        this.bag = b;
      }
      return (this.lastTrack = this.bag.shift());
    },
    /* gevecht bij mij (js/army-ui.js, 2× per seconde): true houdt de gevechtsmuziek aan */
    setBattle(on) {
      if (!this.ctx || !on) return;
      this.battleUntil = this.ctx.currentTime + BATTLE_HOLD;
    },
    fade(g, to, sec) {
      const now = this.ctx.currentTime;
      g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(to, now + sec);
    },
    battleTick(now) {
      const want = now < this.battleUntil || (this.battleOn && now < this.battleT0 + BATTLE_MIN);
      if (want === this.battleOn) return;
      this.battleOn = want;
      if (want) {
        if (this.warEl && now - this.battleEnd > RESTART_AFTER) this.warNew = true;   // nieuw gevecht: van het begin
        this.battleT0 = now;
        this.fade(this.peace.gain, 0, FADE_IN); this.peaceFadeEnd = now + FADE_IN;
        this.fade(this.war.gain, 1, FADE_IN);
      } else {
        this.battleEnd = now;
        this.fade(this.war.gain, 0, FADE_OUT); this.battleFadeEnd = now + FADE_OUT;
        this.fade(this.peace.gain, 1, FADE_OUT);
      }
      this.battleLog.push({ on: want, t: now });
      if (this.battleLog.length > 50) this.battleLog.shift();
    },
    /* audio-elementen laten spelen of pauzeren: alleen als ze te horen zijn (niet bij 0%, niet in een verborgen tab) */
    syncEls() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime, ok = this.musicGain() > 0 && !document.hidden && this.ctx.state === 'running';
      const run = (el, play) => {
        if (!el) return;
        if (play && el.paused) { const p = el.play(); if (p && p.catch) p.catch(() => {}); }
        else if (!play && !el.paused) el.pause();
      };
      const cur = this.cur, pf = cur && cur.file && cur.started && !cur.ended && now < cur.t0 + cur.len;
      run(this.peaceEl, ok && pf && (!this.battleOn || now < this.peaceFadeEnd));
      run(this.warEl, ok && this.warSet && (this.battleOn || now < this.battleFadeEnd));
      if (ok && pf && !this.peaceEl.paused && this.peaceEl.readyState >= 3) this.fileTicks++;
      if (ok && this.battleOn && this.warEl && !this.warEl.paused && this.warEl.readyState >= 3) this.fileTicks++;
    },
    musicTick() {
      const c = this.ctx, now = c.currentTime;
      this.battleTick(now);
      if (this.battleOn && this.warEl && (!this.warSet || this.warNew)) {
        if (!this.warSet) { this.warEl.src = url(BATTLE.src); this.warSet = true; }
        else this.warEl.currentTime = 0;
        this.warNew = false;
      }
      let cur = this.cur;
      if (!cur || now > cur.t0 + cur.len - 0.9) {
        const due = cur ? cur.t0 + cur.len + MUS_GAP : now + 0.6;
        if (!this.next) this.next = this.buildTrack(this.pickTrack());
        if (now > due - 0.9) {
          if (cur && cur.file && cur.el && !cur.el.paused) cur.el.pause();
          cur = this.cur = this.next; this.next = null;
          cur.t0 = Math.max(due, now + 0.3); cur.k = 0;
          if (this.synth) this.synth.cache = {};
          this.trackLog.push({ i: cur.i, name: cur.name, t0: cur.t0, len: cur.len });
          if (this.trackLog.length > 50) this.trackLog.shift();
        }
      }
      // MP3-stuk: op tijd starten (niet midden in een gevecht: dan wacht het tot de vrede terug is)
      if (cur && cur.file && !cur.started && now >= cur.t0 && !this.battleOn) {
        cur.started = true; cur.t0 = now;
        cur.el.src = url(cur.src); cur.el.currentTime = 0;
      }
      this.syncEls();
      if (!cur || !cur.ev) return;
      const audible = this.musicGain() > 0 && (!this.battleOn || now < this.peaceFadeEnd), horizon = now + 0.7;
      while (cur.k < cur.ev.length && cur.t0 + cur.ev[cur.k].t < horizon) {
        const e = cur.ev[cur.k++], t = cur.t0 + e.t;
        if (!audible || t < now - 0.03) continue;   // stil, of gemist doordat de tab op de achtergrond stond
        this.synth.play(e, cur.t0, cur.gain);
        this.notesPlayed++;
      }
    },
    tick() {
      const c = this.ctx; if (!c || c.state !== 'running') return;
      if (VE.music) this.musicTick();
      // birdsong
      if (c.currentTime > this.birdT) {
        this.birdT = c.currentTime + 2.5 + Math.random() * 6;
        if (this.sfxOn) {
          const n = 2 + Math.floor(Math.random() * 4), base = 2400 + Math.random() * 1600;
          for (let i = 0; i < n; i++) {
            const t = c.currentTime + i * (0.09 + Math.random() * 0.05);
            this.tone('sine', base * (1 + Math.random() * 0.2), base * (1.25 + Math.random() * 0.3), 0.07, 0.025 + Math.random() * 0.02, t, this.amb);
          }
        }
      }
    }
  };
  VE.bus.on('sfx', e => A.play(e.n, e.x, e.z));
})(window.VE);
