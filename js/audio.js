/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Geluidseffecten: opnames (public/sfx, CC0 van Kenney en Freesound, zie public/sfx/BRONNEN.md; gebouwd met
   tools/sfx-build.mjs). Ze laden op de achtergrond; tot ze binnen zijn, of als er een niet laadt, klinken de
   zelfgemaakte (procedurele) geluiden hieronder. Muziek: drie stukken worden hier gegenereerd, drie andere en
   het gevechtsthema zijn gestreamde MP3's (public/music, -20 LUFS zoals de gegenereerde stukken). */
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
  /* Opnames per geluid: [bestanden (willekeurig één), volume, bus ('amb' = natuur), toonvariatie]. Elk bestand
     heeft een piek van -1 dBFS; het volume hier is gemeten (K-gewogen RMS) tegen de zelfgemaakte geluiden: even hard,
     de strijdkreet en het grind iets harder, de fanfare blijft het luidst. */
  const REC = {
    click: [['click'], 0.435, 0, 0.02], open: [['open'], 0.099, 0, 0.02], error: [['error'], 0.133, 0, 0], done: [['done'], 0.333, 0, 0], arrive: [['arrive'], 0.133, 0, 0.03],
    coin: [['coin1', 'coin2'], 0.261], chop: [['chop1', 'chop2', 'chop3'], 0.357], pick: [['pick1', 'pick2'], 0.186], hammer: [['nail1', 'nail2', 'nail3', 'nail4', 'nail5', 'nail6'], 0.28, 0, 0.04], smith: [['hammer1'], 0.125], plant: [['plant'], 0.261],
    road: [['road'], 0.072], place: [['place'], 0.566], creak: [['creak'], 0.08], thud: [['place'], 0.808, 0, 0.1], demolish: [['demolish1', 'demolish2'], 0.731],
    fanfare: [['fanfare'], 0.486, 0, 0], bow: [['bow'], 0.221], thud2: [['thud2'], 0.171], thwack: [['thwack'], 0.196], clang: [['clang1', 'clang2'], 0.282],
    shieldhit: [['shieldhit'], 0.244], swish: [['swish'], 0.079], thump: [['thump'], 0.387], xbow: [['xbow'], 0.229], gun: [['gun1', 'gun2'], 0.32, 0, 0.06], cannon: [['cannon1', 'cannon2'], 0.8, 0, 0.05], bodyfall: [['bodyfall'], 0.553],
    cry: [['cry1', 'cry2', 'cry3'], 0.169, 0, 0.04], bark: [['bark'], 0.143, 'amb'], grunt: [['grunt1', 'grunt2'], 0.126, 'amb'], yelp: [['yelp'], 0.13, 'amb'], chatter: [['chatter'], 0.081, 'amb']
  };
  /* Bedrijven die je alleen van dichtbij hoort. De afstand is die van de camera tot het gebouw (in tegels; helemaal
     ingezoomd is 6,5, bij de start van een spel 19): binnen `near` op volle sterkte, daarna geleidelijk zachter en
     voorbij `far` helemaal stil. max = hoeveel gebouwen van die soort je tegelijk hoort (de dichtstbijzijnde).
     file = lus in public/sfx; staat die niet in sfx.json, dan klinkt de reserve (knorretjes, sawStroke). */
  const NEARBY = {
    pigfarm: { file: 'pig_farm', near: 8, far: 20, vol: 0.4, max: 2 },
    sawmill: { file: 'sawmill_saw', near: 8, far: 20, vol: 0.45, max: 3 }
  };
  const SAW_VOL = 0.5;   // zaagslag (sawStroke): iets zachter dan een bijlslag, het klinkt aan één stuk door (tests/zagerij.spec.js)
  const NORM = {coin2: 1.16, chop1: 0.84, chop3: 1.56, pick1: 0.81, pick2: 1.31, nail3: 1.7, nail4: 1.7, nail6: 1.7};   // varianten even hard (gemeten)
  const SONG = { bird: ['robin1', 'robin2'], tit: ['tit1', 'tit2'], blackbird: ['blackbird'], pigeon: ['pigeon'] };
  const SONG_VOL = {bird: 2.66, tit: 1.1, blackbird: 2.82, pigeon: 3.2};   // even hard als de zelfgemaakte zang (gemeten)
  const CHORUS = ['birds1', 'birds2', 'birds3'], LOOPS = ['wind', 'stream', 'waves'], STEPS = ['step1', 'step2', 'step3'];
  const REC_ALL = [...new Set([...Object.values(REC).flatMap(r => r[0]), ...Object.values(SONG).flat(), ...CHORUS, ...LOOPS, ...STEPS, 'fall1', 'fall2'])];
  /* stille WAV van 0,05 s: ontgrendelt de audio-elementen tijdens het eerste tikje (iOS) */
  function silentWav() {
    const n = 2205, b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer), w = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 44100, true); v.setUint32(28, 88200, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    let bin = ''; for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]);
    return 'data:audio/wav;base64,' + btoa(bin);
  }
  const A = VE.audio = {
    ctx: null, sfxOn: true, sfxVol: 1, hostMute: false, musicOn: true, musicVol: 0.7, bag: [], lastTrack: -1, cur: null, next: null, trackLog: [], notesPlayed: 0, fileTicks: 0, FILES, BATTLE, REC, REC_ALL, NEARBY, held: new Map(),
    battleOn: false, battleUntil: -1, battleT0: -1e9, battleEnd: -1e9, battleLog: [], peaceFadeEnd: 0, battleFadeEnd: 0, lx: 32, lz: 32, ld: 20, last: {}, started: false,
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
      const c = this.ctx;
      this.master = c.createGain(); this.master.gain.value = this.masterGain(); this.master.connect(c.destination);
      this.sfx = c.createGain(); this.sfx.gain.value = this.sfxGain(0.55); this.sfx.connect(this.master);
      this.amb = c.createGain(); this.amb.gain.value = this.sfxGain(0.5); this.amb.connect(this.master);
      this.mus = c.createGain(); this.mus.gain.value = this.musicGain(); this.mus.connect(this.master);
      this.peace = c.createGain(); this.peace.connect(this.mus);                                  // vredesmuziek
      this.war = c.createGain(); this.war.gain.value = 0; this.war.connect(this.mus);             // gevechtsmuziek
      if (VE.music) this.synth = new VE.music.Synth(c, this.peace);
      this.initFiles();
      const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this.startAmbience();
      this.loadRec();
      this.timer = setInterval(() => this.tick(), 120);
      this.birdT = c.currentTime + 2; this.animT = c.currentTime + 4;
    },
    sfxGain(base) { return this.sfxOn ? base * this.sfxVol * this.sfxVol : 0; },
    applySfx() { if (this.ctx) { this.sfx.gain.value = this.sfxGain(0.55); this.amb.gain.value = this.sfxGain(0.5); } },
    setSfx(on) { this.sfxOn = on; if (on && this.sfxVol <= 0) this.sfxVol = 1; this.applySfx(); },
    setSfxVol(v) { this.sfxVol = VE.clamp(+v || 0, 0, 1); this.sfxOn = this.sfxVol > 0; this.applySfx(); },
    /* alles stil: tabblad verborgen, of de spelwebsite (CrazyGames) zet het geluid uit */
    masterGain() { return this.hostMute || document.hidden ? 0 : 0.9; },
    applyMaster() { if (this.ctx) this.master.gain.value = this.masterGain(); },
    setHostMute(on) { this.hostMute = !!on; this.applyMaster(); },
    setMusic(on) { this.musicOn = on; this.applyMusic(); },
    noise(dest) { const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.connect(dest); return s; },
    startAmbience() {
      const c = this.ctx;
      // water: kabbelend water (bandpass die telkens wat verschuift) en zachte golfslag eronder. Gaat via waterG,
      // die alleen opengaat als de camera dichtbij is ingezoomd en er water vlak bij het midden van het beeld ligt
      // (waterTick). Daarbuiten hoor je geen water.
      this.waterG = c.createGain(); this.waterG.gain.value = 0; this.waterG.connect(this.amb);
      this.procWater = c.createGain(); this.procWater.connect(this.waterG);
      this.procWind = c.createGain(); this.procWind.connect(this.amb);
      this.procSrc = []; this.loops = {}; this.waterSea = false;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 0.9;
      const g1 = c.createGain(); g1.gain.value = 0.05; bp.connect(g1); g1.connect(this.procWater);
      const lfo = c.createOscillator(); lfo.frequency.value = 0.23; const lg = c.createGain(); lg.gain.value = 0.015; lfo.connect(lg); lg.connect(g1.gain); lfo.start();
      this.procSrc.push(this.noise(bp)); this.procSrc[0].start();
      const lap = c.createBiquadFilter(); lap.type = 'lowpass'; lap.frequency.value = 520;
      const g3 = c.createGain(); g3.gain.value = 0.045; lap.connect(g3); g3.connect(this.procWater);
      const lfo3 = c.createOscillator(); lfo3.frequency.value = 0.16; const lg3 = c.createGain(); lg3.gain.value = 0.035; lfo3.connect(lg3); lg3.connect(g3.gain); lfo3.start();
      this.procSrc.push(this.noise(lap)); this.procSrc[1].start();
      this.waterBp = bp; this.waterLevel = 0; this.waterDist = 99; this.waterT = 0;
      // soft wind
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
      const g2 = c.createGain(); g2.gain.value = 0.05; lp.connect(g2); g2.connect(this.procWind);
      const lfo2 = c.createOscillator(); lfo2.frequency.value = 0.07; const lg2 = c.createGain(); lg2.gain.value = 0.035; lfo2.connect(lg2); lg2.connect(g2.gain); lfo2.start();
      this.procSrc.push(this.noise(lp)); this.procSrc[2].start();
    },
    /* opnames laden (drie tegelijk). Elk bestand dat binnen is, wordt meteen gebruikt; de lussen (wind, beekje,
       golven) nemen dan het procedurele water en de wind over. */
    loadRec() {
      if (this.bufs) return;
      this.bufs = {}; this.recMeta = null; this.recPlayed = 0;
      const c = this.ctx, list = REC_ALL.slice();
      fetch(url('public/sfx/sfx.json')).then(r => r.ok ? r.json() : null).then(m => {
        this.recMeta = m;
        // lussen van dichtbij: alleen ophalen als ze er zijn (geen 404 zolang een opname nog ontbreekt)
        if (m) for (const k in NEARBY) if (m[NEARBY[k].file]) { list.push(NEARBY[k].file); next(); }
      }, () => {});
      const next = () => {
        const n = list.shift(); if (!n) return;
        fetch(url('public/sfx/' + n + '.mp3'))
          .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
          .then(a => new Promise((ok, no) => c.decodeAudioData(a, ok, no)))
          .then(b => { this.bufs[n] = b; if (n === NEARBY.sawmill.file) this.sawPeriod = this.strokePeriod(b); if (LOOPS.includes(n)) this.startLoop(n); }, () => {})
          .then(next);
      };
      for (let k = 0; k < 3; k++) next();
    },
    recReady(n) { return !!(this.bufs && this.bufs[n]); },
    /* speel een opname (willekeurig één uit names); geeft de duur terug, of 0 als hij (nog) niet geladen is */
    rec(names, vol, t, dest, rv) {
      const L = typeof names === 'string' ? [names] : names, n = L[Math.floor(Math.random() * L.length)], b = this.bufs && this.bufs[n];
      if (!b) return 0;
      const c = this.ctx, s = c.createBufferSource(), g = c.createGain();
      s.buffer = b; s.playbackRate.value = 1 + (Math.random() * 2 - 1) * (rv === undefined ? 0.05 : rv);
      g.gain.value = vol * (NORM[n] || 1); s.connect(g); g.connect(dest || this.sfx); s.start(t || c.currentTime);
      this.recPlayed++; this.lastRec = n;
      return b.duration / s.playbackRate.value;
    },
    /* lus van een opname: wind altijd zacht op de achtergrond, beekje en golven via waterG (alleen dichtbij) */
    startLoop(n) {
      const c = this.ctx, now = c.currentTime, s = c.createBufferSource(), g = c.createGain();
      s.buffer = this.bufs[n]; s.loop = true; g.gain.value = 0; s.connect(g);
      if (n === 'wind') { g.connect(this.amb); g.gain.setTargetAtTime(0.07, now, 1.5); this.procWind.gain.setTargetAtTime(0, now, 1.5); }
      else { g.connect(this.waterG); this.procWater.gain.setTargetAtTime(0, now, 1); this.waterT = 0; }
      s.start(now, Math.random() * s.buffer.duration);
      this.loops[n] = g;
      // procedureel water en wind uit zodra hun opnames lopen (scheelt rekenwerk)
      const stop = (i, ok) => { if (ok && this.procSrc[i]) { const p = this.procSrc[i]; this.procSrc[i] = null; try { p.stop(now + 6); } catch (e) {} } };
      stop(0, this.loops.stream); stop(1, this.loops.stream); stop(2, this.loops.wind);
    },
    /* koor van vogels in de verte: een stuk van een paar seconden uit een opname, zacht in- en uitgefaded */
    chorus(vol, t) {
      const n = CHORUS[Math.floor(Math.random() * CHORUS.length)], b = this.bufs && this.bufs[n]; if (!b) return 0;
      const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), d = 3.5 + Math.random() * 3, off = Math.random() * Math.max(0, b.duration - d);
      s.buffer = b; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.6); g.gain.setValueAtTime(vol, t + d - 0.8); g.gain.linearRampToValueAtTime(0, t + d);
      s.connect(g); g.connect(this.amb); s.start(t, off, d);
      this.recPlayed++; this.lastRec = n;
      return d;
    },
    /* Eén vogelfrase uit één oscillator (+ eventueel vibrato): licht, ook met tien vogels tegelijk.
       notes: [[start, duur, f0, f1, sterkte 0..1], ...] oplopend in de tijd; vib: [snelheid Hz, diepte Hz]. */
    phrase(notes, vol, t, dest, vib) {
      const c = this.ctx, o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; g.gain.setValueAtTime(0, t);
      let end = t;
      for (const n of notes) {
        const a = t + n[0], d = n[1], p = vol * n[4], at = Math.min(0.012, d * 0.3);
        o.frequency.setValueAtTime(n[2], a); o.frequency.exponentialRampToValueAtTime(n[3], a + d);
        g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(p, a + at);
        g.gain.linearRampToValueAtTime(p * 0.75, a + d * 0.65); g.gain.linearRampToValueAtTime(0, a + d);
        end = Math.max(end, a + d);
      }
      if (vib) {
        const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = vib[0]; lg.gain.value = vib[1];
        l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(end + 0.05);
      }
      o.connect(g); g.connect(dest || this.amb); o.start(t); o.stop(end + 0.05);
      return end - t;
    },
    /* Zang per soort (de vogels uit js/wildlife.js, plus een houtduif in de verte). Toonhoogtes en ritmes naar
       echte opnames: roodborst = dunne, wisselende fluittonen met trillers; pimpelmees = twee hoge 'tsie' en dan
       een snel trillertje; merel = lage, volle fluittonen met vibrato en een piepend staartje; houtduif = 'roe-ROE-roe, roe-roe'. */
    song(kind, vol, t) {
      if (SONG[kind]) { const d = this.rec(SONG[kind], Math.min(0.4, vol * SONG_VOL[kind]), t, this.amb, 0.04); if (d) return d; }
      return this.songSynth(kind, vol, t);
    },
    songSynth(kind, vol, t) {
      const R = Math.random, n = [];
      let k = 0;
      if (kind === 'bird') {                                         // roodborst
        const m = 5 + Math.floor(R() * 6);
        for (let i = 0; i < m; i++) {
          if (R() < 0.25) {                                          // trillertje
            const f = 3200 + R() * 2600, r = 3 + Math.floor(R() * 3);
            for (let j = 0; j < r; j++) { n.push([k, 0.028, f * 1.08, f * 0.92, 0.75]); k += 0.045; }
          } else {
            const f0 = 2500 + R() * 3800, d = 0.05 + R() * 0.13;
            n.push([k, d, f0, f0 * (0.65 + R() * 0.75), 0.7 + R() * 0.3]); k += d + 0.03 + R() * 0.07;
          }
        }
        return this.phrase(n, vol, t, null, [32 + R() * 20, 70]);
      }
      if (kind === 'tit') {                                          // pimpelmees: tsie-tsie-tsuhuhuhu
        const f = 6600 + R() * 900;
        n.push([0, 0.09, f, f * 0.97, 0.8], [0.17, 0.08, f * 0.98, f * 0.95, 0.75]);
        k = 0.33; const g = 3700 + R() * 700, r = 5 + Math.floor(R() * 5);
        for (let j = 0; j < r; j++) { n.push([k, 0.032, g * 1.06, g * 0.94, 0.65]); k += 0.052; }
        return this.phrase(n, vol * 0.8, t);
      }
      if (kind === 'blackbird') {                                    // merel
        const m = 3 + Math.floor(R() * 4);
        for (let i = 0; i < m; i++) {
          const f0 = 1500 + R() * 1300, d = 0.13 + R() * 0.2;
          n.push([k, d, f0, f0 * (0.85 + R() * 0.35), 0.8 + R() * 0.2]); k += d + 0.04 + R() * 0.08;
        }
        const r = 2 + Math.floor(R() * 3);                           // piepend slot
        for (let j = 0; j < r; j++) { const f = 4800 + R() * 2200; n.push([k, 0.035, f, f * 1.15, 0.35]); k += 0.05; }
        return this.phrase(n, vol, t, null, [16 + R() * 8, 35]);
      }
      // houtduif
      const f = 440 + R() * 70;
      [[0, 0.26, 1, 0.95, 0.6], [0.36, 0.44, 1.1, 1.0, 1], [0.92, 0.28, 1.02, 0.95, 0.7], [1.44, 0.28, 1, 0.94, 0.65], [1.84, 0.24, 0.98, 0.92, 0.55]]
        .forEach(v => n.push([v[0], v[1], f * v[2], f * v[3], v[4]]));
      return this.phrase(n, vol, t, null, [5.5, 5]);
    },
    /* afstand (in tegels) van het midden van het beeld tot het dichtstbijzijnde water (zee, meer, rivier, beekje) */
    waterNear() {
      const g = VE.game, w = g && g.world; if (!w || !w.type) return 99;
      const N = VE.N, cx = this.lx, cz = this.lz, R = 5;
      let best = 99, sea = 99;
      for (let j = Math.max(0, Math.floor(cz - R)); j <= Math.min(N - 1, Math.floor(cz + R)); j++)
        for (let i = Math.max(0, Math.floor(cx - R)); i <= Math.min(N - 1, Math.floor(cx + R)); i++) {
          const k = j * N + i;
          if (w.type[k] !== 1 && !(w.stream && w.stream[k])) continue;
          const dx = Math.max(0, Math.abs(i + 0.5 - cx) - 0.5), dz = Math.max(0, Math.abs(j + 0.5 - cz) - 0.5);
          const d = Math.hypot(dx, dz);
          best = Math.min(best, d); if (w.sea && w.sea[k]) sea = Math.min(sea, d);
        }
      this.waterSea = sea < 99 && sea <= best + 1;
      return best;
    },
    /* hoe hard het water klinkt (0..1): alleen heel dichtbij ingezoomd (dist < ~13, de minimumzoom is 6,5)
       en met water binnen een paar tegels van het midden van het beeld */
    waterMix(ld, dw) { return VE.clamp((13 - ld) / 5, 0, 1) * VE.clamp(1 - (dw - 0.3) / 3.2, 0, 1); },
    waterTick(now) {
      if (now < this.waterT || !this.waterG) return;
      this.waterT = now + 0.35;
      this.waterDist = VE.playing ? this.waterNear() : 99;
      this.waterLevel = this.waterMix(this.ld, this.waterDist);
      this.waterG.gain.setTargetAtTime(this.waterLevel, now, 0.45);
      this.waterBp.frequency.setTargetAtTime(900 + Math.random() * 1000, now, 0.12);   // kabbelen: de klank verschuift steeds
      // opnames: golven bij de zee, een kabbelend beekje bij rivieren, meren en beekjes
      if (this.loops.stream) this.loops.stream.gain.setTargetAtTime(this.waterSea ? 0.05 : 0.22, now, 0.6);
      if (this.loops.waves) this.loops.waves.gain.setTargetAtTime(this.waterSea ? 0.25 : 0, now, 0.6);
    },
    /* dieren in of vlak bij het beeld; zonder spel of wilde dieren een lege lijst */
    nearAnimals(keys, r) {
      const g = VE.game, wl = g && g.wild, out = []; if (!wl || !wl.list || !VE.playing) return out;
      for (const a of wl.list) if (!a.dead && keys[a.key] && (a.x - this.lx) ** 2 + (a.z - this.lz) ** 2 < r * r) out.push(a);
      return out;
    },
    birdTick(now) {
      if (now < this.birdT) return;
      this.birdT = now + 1.8 + Math.random() * 4.5;
      if (!this.sfxOn) return;
      const R = Math.random, near = this.nearAnimals({ bird: 1, tit: 1, blackbird: 1 }, this.ld * 0.8 + 6);
      const zoom = VE.clamp(1.3 - this.ld / 45, 0.4, 1);
      if (near.length && R() < 0.75) {                              // een vogel in beeld zingt, vanaf zijn eigen plek
        const a = near[Math.floor(R() * near.length)], d = Math.hypot(a.x - this.lx, a.z - this.lz);
        const vol = 0.05 * VE.clamp(1.15 - d / (this.ld * 0.7 + 4), 0.25, 1) * zoom;
        this.song(a.key, vol, now + 0.02); this.lastSong = a.key; return;
      }
      // anders: zang uit de verte (zachter), af en toe een houtduif
      if (R() < 0.4 && this.chorus(0.04 * zoom, now + 0.02)) return;     // koor in de verte (opname)
      const kind = R() < 0.14 ? 'pigeon' : ['bird', 'tit', 'blackbird'][Math.floor(R() * 3)];
      this.song(kind, (kind === 'pigeon' ? 0.045 : 0.022) * zoom, now + 0.02); this.lastSong = kind;
    },
    /* andere dieren: alleen als je redelijk ingezoomd bent en er een in de buurt van het midden staat */
    animalTick(now) {
      if (now < this.animT) return;
      this.animT = now + 2.5 + Math.random() * 4;
      if (!this.sfxOn || this.ld > 30) return;
      const near = this.nearAnimals({ roe: 1, deer: 1, boar: 1, fox: 1, squirrel: 1, rabbit: 1 }, this.ld * 0.6 + 3);
      if (!near.length) return;
      const R = Math.random, a = near[Math.floor(R() * near.length)], scared = a.state === 'alert' || a.state === 'flee';
      let n = null;
      if (a.key === 'roe' || a.key === 'deer') n = scared || R() < 0.15 ? 'bark' : null;
      else if (a.key === 'boar') n = R() < 0.8 ? 'grunt' : null;
      else if (a.key === 'fox') n = R() < 0.3 ? 'yelp' : null;
      else if (a.key === 'squirrel') n = scared || R() < 0.45 ? 'chatter' : null;
      else if (a.key === 'rabbit') n = scared ? 'hop' : null;
      if (n) { this.play(n, a.x, a.z, { big: a.key === 'deer' || a.stag }); this.lastAnimal = n; }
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
    /* ruis door een filter dat van f0 naar f1 schuift; zwelt aan in 'attack' s en sterft uit aan het eind */
    sweep(ftype, f0, f1, q, dur, vol, t, dest, attack) {
      const c = this.ctx; t = t || c.currentTime;
      const a = Math.min(attack || 0.005, dur * 0.9);
      const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
      const f = c.createBiquadFilter(); f.type = ftype; f.Q.value = q || 1;
      f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(dest || this.sfx);
      s.start(t, Math.random()); s.stop(t + dur + 0.05);
    },
    /* losse tikjes uit één ruisbron (licht: drie nodes voor alle tikjes samen).
       times: [[moment, sterkte 0..1, uitsterftijd, filterfactor], ...] vanaf t; de bron stopt na 'len' s */
    ticks(times, ftype, freq, q, vol, t, len, dest) {
      const c = this.ctx;
      const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
      const f = c.createBiquadFilter(); f.type = ftype; f.frequency.value = freq; f.Q.value = q || 1;
      const g = c.createGain(); g.gain.setValueAtTime(0, t);
      for (const k of times) {
        const a = t + k[0];
        g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(vol * k[1], a + 0.002); g.gain.setTargetAtTime(0, a + 0.002, k[2]);
        f.frequency.setValueAtTime(freq * k[3], a);
      }
      s.connect(f); f.connect(g); g.connect(dest || this.sfx);
      s.start(t, Math.random()); s.stop(t + len);
    },
    /* Omvallende boom, in drie fases. o.at = seconden tot de kroon de grond raakt (VE.fallImpactTime, js/world.js),
       o.sc = grootte van de boom (groter = lager en voller). Hooguit 11 nodes tegelijk, alles stopt vanzelf. */
    fall(t0, vol, o) {
      o = o || {};
      const T = VE.clamp(+o.at || 1.1, 0.35, 3), n = (+o.sc || 1) > 1.05 && this.recReady('fall2') ? 'fall2' : 'fall1';
      const b = this.bufs && this.bufs[n], hit = this.recMeta && this.recMeta[n] && this.recMeta[n].hit;
      if (!b || !hit) return this.fallSynth(t0, vol, o);
      const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), r = 1 + (Math.random() * 2 - 1) * 0.04;
      s.buffer = b; s.playbackRate.value = r;
      let st = t0 + T - hit / r, off = 0;                                // zo valt de klap in de opname op t0 + T
      if (st < t0) { off = (t0 - st) * r; st = t0; }
      const v = Math.min(1, 0.05 / (n === 'fall2' ? 0.2096 : 0.1626) * vol * (0.9 + Math.random() * 0.2));
      g.gain.setValueAtTime(off > 0 ? 0.0001 : v, st); if (off > 0) g.gain.exponentialRampToValueAtTime(v, st + 0.25);
      s.connect(g); g.connect(this.sfx); s.start(st, off);
      this.recPlayed++; this.lastRec = n;
      this.lastFall = { file: n, start: st, off, rate: r, hitAt: st + (hit - off) / r };
      return true;
    },
    /* procedurele reserve (zonder opnames) */
    fallSynth(t0, vol, o) {
      o = o || {};
      const c = this.ctx, R = Math.random;
      const T = VE.clamp(+o.at || 1.1, 0.35, 3);                                  // moment van de klap
      const big = VE.clamp(((+o.sc || 1) - 0.85) / 0.35, 0, 1);                   // 0 = kleinste boom, 1 = grootste
      const p = (1 + (R() * 2 - 1) * 0.12) * (1.08 - 0.18 * big);                // toonhoogte: ±12% en lager voor grote bomen
      vol = Math.min(1, vol * (0.85 + R() * 0.25) * (0.9 + 0.15 * big));
      // 1. kraken en splijten: knetterende houtvezels, steeds sneller, met een lage kreun eronder
      const crack = Math.max(0.12, Math.min(0.55 + R() * 0.1, T - 0.3));
      const tk = []; let k = 0.02 + R() * 0.05, gap = 0.12;
      while (k < crack) { tk.push([k, 0.45 + R() * 0.55, 0.004 + R() * 0.007, 0.7 + R() * 0.8]); k += gap * (0.5 + R()); gap = Math.max(0.022, gap * 0.8); }
      this.ticks(tk, 'bandpass', 1700 * p, 2.5, 0.24 * vol, t0, crack + 0.05);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380 * p; lp.Q.value = 0.9;
      const gg = c.createGain(), ge = t0 + crack + 0.15;
      gg.gain.setValueAtTime(0.0001, t0); gg.gain.exponentialRampToValueAtTime(0.06 * vol, t0 + 0.12);
      gg.gain.linearRampToValueAtTime(0.045 * vol, t0 + crack); gg.gain.exponentialRampToValueAtTime(0.0001, ge);
      lp.connect(gg); gg.connect(this.sfx);
      [['triangle', 1], ['sawtooth', 1.035 + R() * 0.02]].forEach(([type, d]) => {   // twee iets verstemde golven: een wiebelende kreun
        const os = c.createOscillator(); os.type = type;
        os.frequency.setValueAtTime(105 * p * d, t0); os.frequency.exponentialRampToValueAtTime(72 * p * d, ge);
        os.connect(lp); os.start(t0); os.stop(ge + 0.03);
      });
      // 2. zwiepen: aanzwellende woosh, het filter schuift omhoog terwijl de kroon versnelt
      const w0 = Math.max(crack - 0.08, T - 0.36), wd = T - w0 + 0.04;
      this.sweep('bandpass', 320 * p, 1500 * p, 1.1, wd, 0.11 * vol, t0 + w0, null, wd * 0.85);
      // 3. de klap: diepe, doffe dreun met een korte stoot, daarna zacht geritsel van takken en blad
      this.tone('sine', 70 * p, 35 * p, 0.45, 0.13 * vol, t0 + T, null, 0.006);
      this.burst('lowpass', 380 * p, 1, 0.2, 0.09 * vol, t0 + T);
      const rd = 0.3 + R() * 0.2, rt = []; let r = 0.03;
      while (r < rd) { rt.push([r, (1 - r / rd) * (0.5 + R() * 0.5), 0.01 + R() * 0.015, 0.8 + R() * 0.5]); r += 0.025 + R() * 0.045; }
      this.ticks(rt, 'highpass', 2600, 0.7, 0.1 * vol, t0 + T + 0.02, rd + 0.06);
    },
    /* afstandsdemping van een geluid op (x, z): 0..1, harder als de camera dichtbij is ingezoomd */
    distVol(x, z) {
      const d = Math.hypot(x - this.lx, z - this.lz);
      return VE.clamp(1.15 - d / (this.ld * 0.7 + 4), 0, 1) * VE.clamp(1.4 - this.ld / 40, 0.35, 1);
    },
    /* volume (0..1) van een bedrijf uit NEARBY op (x, z): zie de uitleg daar */
    nearVol(kind, x, z) {
      const K = NEARBY[kind], d = Math.hypot(x - this.lx, z - this.lz, this.ld), t = VE.clamp((K.far - d) / (K.far - K.near), 0, 1);
      return t * t;
    },
    hasLoop(kind) { return this.recReady(NEARBY[kind].file); },
    /* Lus van gebouw `id` laten klinken met volume vol (0..1) en snelheid rate. Elke frame aanroepen zolang hij moet
       spelen; blijft de aanroep weg (te ver, werk gestopt, gebouw weg, tabblad verborgen), dan dooft hij vanzelf uit. */
    holdLoop(kind, id, vol, rate) {
      if (!this.ctx || !this.sfxOn || !(vol > 0)) return;
      const c = this.ctx, now = c.currentTime, K = NEARBY[kind], key = kind + id, buf = this.bufs && this.bufs[K.file];
      let v = this.held.get(key);
      if (!v) { v = { kind: kind, id: id, g: c.createGain(), src: null, next: now + Math.random() * 1.5 }; v.g.gain.value = 0; v.g.connect(this.sfx); this.held.set(key, v); }
      if (buf && !v.src) {
        v.src = c.createBufferSource(); v.src.buffer = buf; v.src.loop = true; v.off = Math.random() * buf.duration;   // elk gebouw begint ergens anders
        v.src.connect(v.g); v.src.start(now, v.off);
      }
      v.until = now + 1;       // ruim: bij een trage frame mag de lus niet haperen
      if (now >= (v.setAt || 0)) {                                              // niet elke frame een nieuwe opdracht aan de mixer
        v.setAt = now + 0.1; v.vol = vol; v.g.gain.setTargetAtTime(vol * K.vol, now, 0.15);
        if (v.src && rate) { v.rate = rate; v.src.playbackRate.setTargetAtTime(rate, now, 0.2); }
      }
      if (!v.src && kind === 'pigfarm' && now > v.next) {                       // reserve: losse knorretjes
        const d = this.rec(['grunt1', 'grunt2'], 0.5, now, v.g, 0.14) || this.gruntSynth(v.g); v.next = now + d + 1 + Math.random() * 4;
      }
    },
    gruntSynth(dest) { const t = this.ctx.currentTime; this.tone('sawtooth', 120, 82, 0.16, 0.12, t, dest, 0.02); this.tone('sawtooth', 135, 90, 0.2, 0.1, t + 0.24, dest, 0.02); return 0.5; },
    heldTick(now) {
      for (const [k, v] of this.held) {
        if (now < v.until) continue;
        v.g.gain.cancelScheduledValues(now); v.g.gain.setTargetAtTime(0, now, 0.1);
        if (v.src) try { v.src.stop(now + 0.7); } catch (e) { /* al gestopt */ }
        setTimeout(() => v.g.disconnect(), 900); this.held.delete(k);
      }
    },
    /* tijd tussen twee zaagslagen in een opname (s), uit het ritme van de geluidssterkte; 0 = geen duidelijk ritme.
       Zo kan de opname even snel zagen als de zager in beeld (js/sawmill-fx.js). */
    strokePeriod(buf) {
      const d = buf.getChannelData(0), W = Math.floor(buf.sampleRate / 50), n = Math.min(600, Math.floor(d.length / W)), e = new Float32Array(n);
      let m = 0; for (let i = 0; i < n; i++) { let s = 0; for (let j = i * W; j < (i + 1) * W; j += 4) s += d[j] * d[j]; e[i] = Math.sqrt(s); m += e[i] / n; }
      for (let i = 0; i < n; i++) e[i] -= m;
      const ac = L => { let s = 0; for (let i = 0; i + L < n; i++) s += e[i] * e[i + L]; return s / (n - L); };
      const z = ac(0); let best = 0, at = 0;
      for (let L = 18; L <= 75 && L < n / 3; L++) { const v = ac(L); if (v > best * 1.05 && v >= ac(L - 1) && v >= ac(L + 1)) { best = v; at = L; } }   // 0,36..1,5 s
      return z > 0 && best / z > 0.25 ? at / 50 : 0;
    },
    /* Eén halve zaagslag van een handzaag (js/sawmill-fx.js), procedureel: ruis door een bandfilter dat met het
       blad meeschuift, geraspt door de tanden (snelle amplitudemodulatie) en met een boogvormige envelop. De duw
       (push) bijt harder en scherper dan de trek. dur = duur van de halve slag (s). Via de effectenbus, dus het
       volume en 'geluid uit' gelden ook hier. 6 nodes, die vanzelf stoppen. Geeft het volume (0 = niet gespeeld). */
    sawStroke(x, z, dur, push) {
      if (!this.ctx || !this.sfxOn || !this.noiseBuf) return 0;
      const vol = x === undefined ? 1 : this.nearVol('sawmill', x, z);
      if (vol < 0.02) return 0;
      const c = this.ctx, t = c.currentTime, d = VE.clamp(dur || 0.3, 0.07, 0.7), v = SAW_VOL * (push ? 1 : 0.62) * vol, f = push ? 1 : 0.8;
      const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.3;
      bp.frequency.setValueAtTime(1500 * f, t); bp.frequency.linearRampToValueAtTime(2700 * f, t + d * 0.55); bp.frequency.linearRampToValueAtTime(1900 * f, t + d);
      const am = c.createGain(); am.gain.value = 0.55;                                 // tanden: 0,15..0,95
      const os = c.createOscillator(); os.type = 'square'; os.frequency.value = (push ? 34 : 26) / d;   // tandjes per slag: sneller zagen = hoger geraspt
      const og = c.createGain(); og.gain.value = 0.4; os.connect(og); og.connect(am.gain);
      const g = c.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + d * 0.28); g.gain.linearRampToValueAtTime(v * 0.8, t + d * 0.72); g.gain.linearRampToValueAtTime(0, t + d);
      s.connect(bp); bp.connect(am); am.connect(g); g.connect(this.sfx);
      s.start(t, Math.random() * 1.5); s.stop(t + d + 0.03); os.start(t); os.stop(t + d + 0.03);
      this.sawPlayed = (this.sawPlayed || 0) + 1;
      return vol;
    },
    play(name, x, z, o) {
      if (!this.ctx || !this.sfxOn) return;
      const c = this.ctx, now = c.currentTime;
      let vol = 1;
      if (x !== undefined) {
        vol = this.distVol(x, z);
        if (vol < 0.04) return;
      }
      const minGap = { bow: 0.08, thud2: 0.06, march: 0.6, chop: 0.07, hammer: 0.06, smith: 0.06, pick: 0.07, coin: 0.09, plant: 0.1, arrive: 0.5, clang: 0.05, swish: 0.05, thump: 0.05, shieldhit: 0.05, xbow: 0.08, gun: 0.05, cannon: 0.15, cry: 1.6, bodyfall: 0.12, fall: 0.4, bark: 1.5, grunt: 1.2, yelp: 3, chatter: 1.2, hop: 0.8 }[name] || 0.03;
      if (this.last[name] && now - this.last[name] < minGap) return;
      this.last[name] = now;
      if (name === 'march' && this.recReady('step1')) { [0, 0.16, 0.32].forEach(d => this.rec(STEPS, 0.157 * vol, now + d)); return; }
      const R = REC[name];
      if (R && this.rec(R[0], R[1] * vol, now, R[2] === 'amb' ? this.amb : this.sfx, R[3])) return;
      switch (name) {
        case 'click': this.tone('sine', 700, 520, 0.07, 0.18 * vol); break;
        case 'place': this.burst('lowpass', 500, 1, 0.12, 0.5 * vol); this.tone('sine', 150, 80, 0.15, 0.4 * vol); break;
        case 'road': this.burst('bandpass', 900, 0.8, 0.07, 0.18 * vol); break;
        case 'chop': this.burst('bandpass', 1100, 2, 0.06, 0.45 * vol); this.tone('triangle', 230, 120, 0.08, 0.3 * vol); break;
        case 'pick': this.tone('triangle', 1600, 1500, 0.07, 0.18 * vol); this.burst('highpass', 3000, 1, 0.04, 0.2 * vol); break;
        case 'hammer': case 'smith': this.tone('triangle', 950, 900, 0.05, 0.15 * vol); this.tone('sine', 1420, 1400, 0.04, 0.08 * vol); break;
        case 'fall': this.fall(now, vol, o); break;                                                                     // omvallende boom (kraken, zwiepen, klap)
        case 'bark': {                                                // ree of hert schrikt: kort, schor 'bôh', soms twee keer
          const p = o && o.big ? 0.8 : 1, m = Math.random() < 0.4 ? 2 : 1;
          for (let i = 0; i < m; i++) { const t = now + i * (0.55 + Math.random() * 0.3); this.burst('bandpass', 850 * p, 2.2, 0.16, 0.12 * vol, t, this.amb); this.tone('triangle', 520 * p, 330 * p, 0.17, 0.06 * vol, t, this.amb, 0.01); }
          break;
        }
        case 'grunt': {                                               // wild zwijn: een paar korte, lage knorren
          const m = 2 + Math.floor(Math.random() * 3);
          for (let i = 0; i < m; i++) { const t = now + i * (0.18 + Math.random() * 0.12), f = 95 + Math.random() * 25; this.burst('lowpass', 320, 1.2, 0.1, 0.13 * vol, t, this.amb); this.tone('triangle', f, f * 0.75, 0.1, 0.07 * vol, t, this.amb); }
          break;
        }
        case 'yelp': [0, 0.3].forEach(d => { this.tone('triangle', 1050, 700, 0.13, 0.035 * vol, now + d, this.amb, 0.01); this.burst('bandpass', 1400, 3, 0.1, 0.03 * vol, now + d, this.amb); }); break;   // vos: 'wauw-wauw'
        case 'chatter': {                                             // eekhoorn: snel tikkend gekwetter
          const tk = [], m = 9 + Math.floor(Math.random() * 7); let k = 0;
          for (let i = 0; i < m; i++) { tk.push([k, 0.6 + Math.random() * 0.4, 0.006, 0.85 + Math.random() * 0.3]); k += 0.04 + Math.random() * 0.025; }
          this.ticks(tk, 'bandpass', 3600, 4, 0.12 * vol, now, k + 0.05, this.amb); break;
        }
        case 'hop': [0, 0.11].forEach(d => this.burst('lowpass', 220, 1, 0.05, 0.16 * vol, now + d, this.amb)); break;       // konijn stampt
        case 'splash': this.burst('bandpass', 700, 1.2, 0.16, 0.13 * vol); this.tone('sine', 420, 760, 0.09, 0.05 * vol); break;   // emmer uit de put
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
        case 'gun': this.burst('highpass', 1900, 0.7, 0.05, 0.3 * vol); this.burst('lowpass', 950, 0.8, 0.2, 0.42 * vol); this.tone('sine', 150, 50, 0.18, 0.32 * vol); this.burst('lowpass', 420, 0.6, 0.7, 0.1 * vol, now + 0.05); break;   // haakbus: knal en naklinkende rook
        case 'cannon': this.tone('sine', 95, 30, 1.0, 0.5 * vol); this.burst('lowpass', 600, 0.7, 0.32, 0.5 * vol); this.burst('bandpass', 1500, 1, 0.05, 0.2 * vol); this.burst('lowpass', 170, 0.7, 1.6, 0.3 * vol, now + 0.05); break;   // kanon: dreun en rommelende nagalm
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
      document.addEventListener('visibilitychange', () => { this.applyMaster(); this.syncEls(); });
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
      const now = c.currentTime;
      this.heldTick(now);        // varkens en zagen: uitdoven wat niet meer klinkt
      this.waterTick(now);       // water alleen heel dichtbij
      this.birdTick(now);        // vogelzang per soort
      this.animalTick(now);      // reeën, zwijnen, vos, eekhoorn, konijn in de buurt
    }
  };
  VE.bus.on('sfx', e => A.play(e.n, e.x, e.z, e));
})(window.VE);
