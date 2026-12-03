/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Achtergrondmuziek: drie eigen composities, live gespeeld met Web Audio (geen audiobestanden).
     0  Village Morning    rustige luit in G groot (3/4), later blokfluit en strijkers
     1  The Merry Tankard  herbergstuk in D mixolydisch (6/8): fluit, viool, luit, trommel, tamboerijn
     2  Beyond the Hills   warm verkenningsthema in Bes groot (4/4): strijkers, harp, hoorn, pauk
   VE.music.build(i, seed) geeft de noten van een stuk; VE.music.Synth speelt ze op een AudioContext
   (live in js/audio.js, offline in de tests). */
'use strict';
(function (VE) {
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const acc = a => a === '#' ? 1 : a === 'b' ? -1 : 0;
  const mod12 = n => ((n % 12) + 12) % 12;
  function pitch(s) {
    const m = /^([A-G])(#|b)?(-?\d)$/.exec(s);
    if (!m) throw new Error('music: onbekende toon ' + s);
    return 12 * (+m[3] + 1) + PC[m[1]] + acc(m[2]);
  }
  /* 'G', 'Em', 'D7', 'B7', 'D/F#', 'F/A' */
  function chordOf(name) {
    const [main, slash] = name.split('/');
    const m = /^([A-G])(#|b)?(m)?(7)?$/.exec(main);
    if (!m) throw new Error('music: onbekend akkoord ' + name);
    const root = PC[m[1]] + acc(m[2]);
    const iv = [0, m[3] ? 3 : 4, 7]; if (m[4]) iv.push(10);
    let bass = root;
    if (slash) { const b = /^([A-G])(#|b)?$/.exec(slash); bass = PC[b[1]] + acc(b[2]); }
    return { pcs: iv.map(i => mod12(root + i)), bass: mod12(bass) };
  }
  const upTo = (pc, low) => { let m = low; while (mod12(m) !== pc) m++; return m; };
  function voicing(ch, low, n) { const out = []; for (let m = low; out.length < n; m++) if (ch.pcs.includes(mod12(m))) out.push(m); return out; }
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  /* ---------- partituur ---------- */
  class Score {
    constructor(bpm, r) { this.spb = 60 / bpm; this.ev = []; this.r = r; }
    n(i, beat, m, dur, vel) {
      const r = this.r;
      this.ev.push({ t: Math.max(0, beat * this.spb + (r() - 0.5) * 0.014), i, m, d: dur * this.spb, v: vel * (0.9 + r() * 0.18) });
    }
    /* één maat melodie: 'D5:1.5 E5:.5 r:1' (duur in tellen) */
    line(i, beat, str, vel, fx) {
      for (const tok of str.trim().split(/\s+/)) {
        const [p, d] = tok.split(':'), dur = +d;
        if (p !== 'r') this.n(i, beat, fx ? fx(pitch(p)) : pitch(p), dur, vel);
        beat += dur;
      }
      return beat;
    }
    mel(i, at, bars, bpb, vel, fx) { bars.forEach((b, k) => this.line(i, at + k * bpb, b, vel, fx)); }
    /* gebroken akkoorden: pat = indexen in [bas, akkoordtonen…] per stap, null = rust */
    arp(i, at, chords, bpb, pat, step, low, lowBass, vel, ring) {
      chords.forEach((name, k) => {
        const ch = chordOf(name), v = [upTo(ch.bass, lowBass)].concat(voicing(ch, low, 5));
        pat.forEach((p, j) => { if (p != null) this.n(i, at + k * bpb + j * step, v[p], ring, vel * (j === 0 ? 1.1 : 1)); });
      });
    }
    strum(i, beat, name, low, n, dur, vel, spread) {
      const ch = chordOf(name), v = voicing(ch, low, n);
      v.forEach((m, j) => this.n(i, beat + j * (spread || 0.03), m, dur, vel * (1 - j * 0.06)));
    }
    pad(i, at, chords, bpb, low, n, vel) { chords.forEach((name, k) => voicing(chordOf(name), low, n).forEach(m => this.n(i, at + k * bpb, m, bpb, vel))); }
    bass(i, at, chords, bpb, low, vel, hits) {
      chords.forEach((name, k) => (hits || [0]).forEach(h => this.n(i, at + k * bpb + h, upTo(chordOf(name.split('|')[h ? 1 : 0] || name).bass, low), bpb / (hits ? hits.length : 1), vel)));
    }
    /* slagwerk: 'X' zwaar, 'x' licht, 'o' zacht, '.' rust; elk teken één stap */
    perc(i, at, bars, bpb, pat, vel, fill, fillEvery) {
      for (let k = 0; k < bars; k++) {
        const p = fill && fillEvery && k % fillEvery === fillEvery - 1 ? fill : pat, step = bpb / p.length;
        for (let j = 0; j < p.length; j++) {
          const c = p[j];
          if (c === 'X') this.n(i, at + k * bpb + j * step, 0, step, vel);
          else if (c === 'x') this.n(i, at + k * bpb + j * step, 1, step, vel * 0.7);
          else if (c === 'o') this.n(i, at + k * bpb + j * step, 0, step, vel * 0.5);
        }
      }
    }
  }

  /* ---------- 0. Village Morning: luit in G groot, 3/4, 76 bpm ---------- */
  function villageMorning(s) {
    const B = 3;
    const chA = ['G', 'D/F#', 'Em', 'C', 'G', 'Am', 'D7', 'G'];
    const chA2 = ['G', 'C', 'G/B', 'Am', 'G', 'Em', 'D', 'G'];
    const chB = ['Em', 'Bm', 'C', 'D', 'Em', 'Am', 'B7', 'Em'];
    const chC = ['C', 'G', 'Am', 'Em', 'C', 'D', 'D7', 'G'];
    const A = ['B4:1 D5:1 G5:1', 'F#5:1.5 E5:.5 D5:1', 'E5:1 G5:1 B4:1', 'C5:2 E5:1', 'D5:1 B4:.5 C5:.5 D5:1', 'E5:1 C5:1 A4:1', 'F#4:1 A4:1 C5:1', 'B4:3'];
    const A2 = ['G5:1 F#5:.5 E5:.5 D5:1', 'E5:1.5 D5:.5 C5:1', 'D5:1 B4:1 G4:1', 'A4:2 B4:.5 C5:.5', 'D5:1 G5:1 F#5:.5 E5:.5', 'E5:1 B4:1 E5:1', 'D5:1.5 C5:.5 A4:1', 'G4:3'];
    const Bm = ['B4:1 E5:1 F#5:1', 'G5:1.5 F#5:.5 D5:1', 'E5:1 C5:1 G4:1', 'A4:2 F#4:1', 'G4:1 B4:1 E5:1', 'C5:1.5 B4:.5 A4:1', 'D#5:1 F#5:1 B4:1', 'E5:3'];
    const C = ['E5:.5 G5:.5 C6:1 B5:1', 'B5:1 A5:.5 G5:.5 D5:1', 'C6:1 A5:1 E5:1', 'G5:2 E5:1', 'G5:1 E5:1 C5:1', 'F#5:1 A5:1 D6:1', 'C6:.5 B5:.5 A5:1 F#5:1', 'G5:3'];
    const P1 = [0, 2, 3, 1, 3, 2], P2 = [0, null, 2, null, 3, null], P3 = [0, null, 1, 2, 3, 2];
    const arp = (at, ch, pat, vel) => s.arp('lute', at, ch, B, pat, 0.5, 55, 40, vel, 1.6);
    let t = 0;
    arp(t, ['G', 'D', 'G'], P3, 0.42); t += 3 * B;                                                       // intro
    s.mel('lute', t, A, B, 0.8); arp(t, chA, P2, 0.4); t += 8 * B;                                       // luit solo
    s.mel('lute', t, A2, B, 0.8); arp(t, chA2, P1, 0.36); t += 8 * B;
    s.mel('recorder', t, Bm, B, 0.62); arp(t, chB, P1, 0.4); t += 8 * B;                                 // blokfluit erbij
    s.mel('recorder', t, A, B, 0.62); arp(t, chA, P1, 0.38); s.pad('pad', t, chA, B, 55, 3, 0.22); t += 8 * B;
    s.mel('lute', t, C, B, 0.8); arp(t, chC, P2, 0.38); s.pad('pad', t, chC, B, 55, 3, 0.26); t += 8 * B;   // hoog, met strijkers
    s.mel('recorder', t, A2, B, 0.62); s.mel('lute', t, A2, B, 0.45, m => m - 12); arp(t, chA2, P1, 0.32); t += 8 * B;
    s.mel('lute', t, Bm, B, 0.7); arp(t, chB, P2, 0.34); t += 8 * B;                                     // ingetogen
    s.mel('recorder', t, A2.slice(0, 7), B, 0.6); arp(t, chA2.slice(0, 7), P1, 0.36); s.pad('pad', t, chA2.slice(0, 7), B, 55, 3, 0.22); t += 7 * B;
    s.n('recorder', t, pitch('G4'), 4, 0.5); s.n('lute', t, pitch('G2'), 5, 0.55); s.strum('lute', t + 0.05, 'G', 55, 4, 5, 0.42, 0.08); s.n('pad', t, pitch('D4'), 4, 0.18); s.n('pad', t, pitch('B3'), 4, 0.18);
    return t + 5;
  }

  /* ---------- 1. The Merry Tankard: herbergstuk in D mixolydisch, 6/8 (tel = achtste), 300 achtsten per minuut ---------- */
  function merryTankard(s) {
    const B = 6;
    const chA = ['D', 'C', 'D', 'G', 'D', 'C', 'G', 'A|D'];
    const chB = ['G', 'D', 'C', 'D', 'G', 'D', 'Em', 'A|D'];
    const A = ['A4:2 D5:1 F#5:2 D5:1', 'E5:2 C5:1 G4:2 C5:1', 'D5:1 E5:1 F#5:1 A5:2 F#5:1', 'G5:2 D5:1 B4:2 D5:1', 'A4:1 B4:1 C5:1 D5:2 A4:1', 'E5:1 D5:1 C5:1 E5:2 G5:1', 'G5:1 F#5:1 E5:1 D5:1 B4:1 G4:1', 'A4:2 C#5:1 D5:3'];
    const A2 = A.slice(0, 6).concat(['G5:1 A5:1 B5:1 A5:1 G5:1 E5:1', 'C#5:1 E5:1 A4:1 D5:3']);
    const Bt = ['B5:2 A5:1 G5:2 D5:1', 'F#5:2 E5:1 D5:2 A4:1', 'G5:1 E5:1 C5:1 E5:1 G5:1 E5:1', 'F#5:1 A5:1 F#5:1 D5:3', 'B5:2 G5:1 D5:2 G5:1', 'A5:2 F#5:1 D5:2 F#5:1', 'G5:1 F#5:1 E5:1 B4:2 E5:1', 'C#5:2 E5:1 D5:3'];
    const B2 = Bt.slice(0, 6).concat(['E5:1 G5:1 B5:1 A5:2 G5:1', 'E5:1 C#5:1 A4:1 D5:3']);
    const tune = A.concat(A2, Bt, B2), chT = chA.concat(chA, chB, chB);
    const scale = [2, 4, 6, 7, 9, 11, 0];
    const third = m => { let x = m - 3; while (!scale.includes(mod12(x))) x--; return x; };
    // luit 'oem-pa': bas op 1 en 4, akkoord op de 'a'
    const vamp = (at, ch, vel) => ch.forEach((name, k) => name.split('|').concat(name.split('|')).slice(0, 2).forEach((h, j) => {
      const c = chordOf(h), b = at + k * B + j * 3;
      s.n('lute', b, upTo(c.bass, 45), 2, vel);
      s.strum('lute', b + 2, h, 55, 3, 1, vel * 0.75, 0.05);
    }));
    const bass = (at, ch, vel) => ch.forEach((name, k) => name.split('|').concat(name.split('|')).slice(0, 2).forEach((h, j) => s.n('bass', at + k * B + j * 3, upTo(chordOf(h).bass, 38), 2.6, vel)));
    let t = 0;
    s.perc('drum', t, 4, B, 'X..x..', 0.6, 'X..xxx', 4); vamp(t + 2 * B, ['D', 'A|D'], 0.45); t += 4 * B;     // intro
    // ronde 1: fluit, luit, zachte trommel
    s.mel('flute', t, tune, B, 0.6); vamp(t, chT, 0.42); s.perc('drum', t, 32, B, 'X..x..', 0.4, 'X..x.x', 8); t += 32 * B;
    // ronde 2: viool neemt over, fluit tertsen in deel B, bas en tamboerijn erbij
    s.mel('fiddle', t, tune, B, 0.6); s.mel('flute', t + 16 * B, Bt.concat(B2), B, 0.38, third);
    vamp(t, chT, 0.4); bass(t, chT, 0.55); s.perc('drum', t, 32, B, 'X.xX.x', 0.55, 'X.xXxx', 8); s.perc('tamb', t, 32, B, '..x..x', 0.45); t += 32 * B;
    // tussenspel: luit speelt het thema, alleen bas en lichte trommel
    s.mel('lute', t, A, B, 0.75); bass(t, chA, 0.5); s.perc('drum', t, 8, B, 'o..o..', 0.5); s.perc('tamb', t + 4 * B, 4, B, '.x..x.', 0.3); t += 8 * B;
    // ronde 3a: uitgedund, alleen fluit met bas, trommel en tamboerijn
    s.mel('flute', t, A.concat(A2), B, 0.6); bass(t, chA.concat(chA), 0.55); s.perc('drum', t, 16, B, 'X..X.x', 0.5, 'X.xXxx', 8); s.perc('tamb', t, 16, B, '.xx.xx', 0.32); t += 16 * B;
    // ronde 3b: iedereen, fluit en viool (octaaf lager) samen, met roffels
    s.mel('flute', t, Bt.concat(B2), B, 0.58); s.mel('fiddle', t, Bt.concat(B2), B, 0.45, m => m - 12);
    vamp(t, chB.concat(chB), 0.4); bass(t, chB.concat(chB), 0.58); s.perc('drum', t, 16, B, 'X.xX.x', 0.6, 'XxxXxx', 4); s.perc('tamb', t, 16, B, 'x.xx.x', 0.4); t += 16 * B;
    // slot
    s.perc('drum', t, 1, B, 'X..X..', 0.6); vamp(t, ['A|D'], 0.42); t += B;
    s.n('flute', t, pitch('D5'), 6, 0.55); s.n('fiddle', t, pitch('A4'), 6, 0.45); s.n('bass', t, pitch('D2'), 6, 0.6); s.n('drum', t, 0, 2, 0.75); s.n('tamb', t, 0, 2, 0.4);
    s.strum('lute', t, 'D', 50, 5, 8, 0.5, 0.06);
    return t + 10;
  }

  /* ---------- 2. Beyond the Hills: verkenningsthema in Bes groot, 4/4, 70 bpm ---------- */
  function beyondTheHills(s) {
    const B = 4;
    const chA = ['Bb', 'F/A', 'Gm', 'Eb', 'Bb', 'F', 'Eb', 'F'];
    const chA2 = chA.slice(0, 7).concat(['Bb']);
    const chB = ['Gm', 'Eb', 'Bb', 'F', 'Gm', 'Cm', 'D', 'D'];
    const chC = ['Eb', 'F', 'Dm', 'Gm', 'Eb', 'F', 'F', 'Bb'];
    const A = ['D5:1.5 C5:.5 Bb4:1 D5:1', 'F5:2 C5:2', 'D5:1.5 Eb5:.5 D5:1 Bb4:1', 'G4:3 Bb4:1', 'F5:1.5 G5:.5 F5:1 D5:1', 'C5:2 A4:1 C5:1', 'Bb4:1 G5:2 F5:.5 Eb5:.5', 'C5:4'];
    const A2 = A.slice(0, 6).concat(['G5:1.5 F5:.5 Eb5:1 C5:1', 'D5:4']);
    const Bm = ['G4:2 Bb4:1 D5:1', 'Eb5:2 D5:1 Bb4:1', 'D5:1 F5:1 Bb5:2', 'A5:2 F5:2', 'G5:1.5 F5:.5 D5:1 Bb4:1', 'C5:1 Eb5:1 G5:2', 'F#5:2 A5:1 F#5:1', 'D5:4'];
    const C = ['G5:2 Bb5:2', 'A5:1.5 G5:.5 F5:2', 'F5:1 D5:1 A5:2', 'G5:3 D5:1', 'Eb5:1 G5:1 Bb5:1.5 C6:.5', 'A5:2 F5:1 A5:1', 'A5:1 G5:1 F5:1 C6:1', 'Bb5:4'];
    const harp = (at, ch, pat, vel) => s.arp('harp', at, ch, B, pat, 0.5, 53, 41, vel, 2);
    const H8 = [0, 1, 2, 3, 4, 3, 2, 1], H4 = [0, null, 2, null, 3, null, 4, null];
    let t = 0;
    harp(t, ['Bb', 'F'], H8, 0.4); s.pad('pad', t, ['Bb', 'F'], B, 53, 3, 0.18); t += 2 * B;                            // intro
    s.mel('viola', t, A, B, 0.55, m => m - 12); harp(t, chA, H8, 0.36); s.bass('cello', t, chA, B, 36, 0.4); t += 8 * B;  // altviool laag
    s.mel('violin', t, A2, B, 0.55); harp(t, chA2, H8, 0.34); s.pad('pad', t, chA2, B, 53, 3, 0.2); s.bass('cello', t, chA2, B, 36, 0.42); t += 8 * B;
    s.mel('horn', t, Bm, B, 0.6, m => m - 12); harp(t, chB, H4, 0.34); s.pad('pad', t, chB, B, 53, 3, 0.22); s.bass('cello', t, chB, B, 36, 0.45);   // hoorn
    [0, 4, 6].forEach(k => s.n('timp', t + k * B, upTo(chordOf(chB[k]).bass, 41), 2, k === 6 ? 0.6 : 0.42)); t += 8 * B;
    s.mel('violin', t, C, B, 0.58); s.mel('viola', t, C, B, 0.34, m => m - 12); harp(t, chC, H8, 0.34); s.pad('pad', t, chC, B, 53, 4, 0.22);   // hoogtepunt
    s.bass('cello', t, chC, B, 36, 0.48, [0, 2]); s.n('timp', t + 7 * B, pitch('F2'), 2, 0.4); t += 8 * B;
    s.mel('harp', t, A2, B, 0.62); harp(t, chA2, H4, 0.28); s.pad('pad', t, chA2, B, 53, 3, 0.16); s.bass('cello', t, chA2, B, 36, 0.36); t += 8 * B;   // harp alleen
    s.pad('pad', t, ['Bb', 'Bb'], B, 53, 3, 0.16); s.n('cello', t, pitch('Bb1'), 8, 0.38);
    s.strum('harp', t, 'Bb', 46, 7, 6, 0.4, 0.22);
    return t + 2 * B + 1;
  }

  /* gain: geijkt op gelijke luidheid, elk stuk -20 LUFS (EBU R128, offline gerenderd en gemeten met ffmpeg) */
  const TRACKS = [
    { name: 'Village Morning', bpm: 76, fn: villageMorning, gain: 1.08 },
    { name: 'The Merry Tankard', bpm: 300, fn: merryTankard, gain: 0.88 },
    { name: 'Beyond the Hills', bpm: 70, fn: beyondTheHills, gain: 1.7 }
  ];

  /* ---------- instrumenten ---------- */
  const KS = {   // geplukte snaar (Karplus-Strong): sr, buffer-lengte (s), nagalm bij 220 Hz (s), helderheid, plukpunt, tweede snaar (cent)
    lute: { sr: 22050, len: 2.4, t60: 1.7, bright: 0.5, pick: 0.13, det: 4, rel: 0.12 },
    harp: { sr: 22050, len: 3.4, t60: 2.8, bright: 0.32, pick: 0.3, det: 2, rel: 0.5 },
    bass: { sr: 16000, len: 2.2, t60: 1.3, bright: 0.22, pick: 0.2, det: 0, rel: 0.1 }
  };
  const SAW3 = [['sawtooth', 1, -9, 0.34], ['sawtooth', 1, 0, 0.34], ['sawtooth', 1, 8, 0.34]];
  const INST = {
    lute: { fn: 'pluck', kind: 'lute', gain: 0.55, pan: -0.15, rev: 0.25 },
    harp: { fn: 'pluck', kind: 'harp', gain: 0.5, pan: -0.25, rev: 0.4 },
    bass: { fn: 'pluck', kind: 'bass', gain: 0.6, pan: 0, rev: 0.1 },
    recorder: { fn: 'osc', gain: 0.22, pan: 0.2, rev: 0.3, waves: [['sine', 1, 0, 1], ['triangle', 1, 0, 0.22], ['sine', 2, 3, 0.1]], a: 0.04, r: 0.09, lp: 3200, vib: 14, vibRate: 5, vibDelay: 0.35, breath: 0.2 },
    flute: { fn: 'osc', gain: 0.2, pan: -0.2, rev: 0.22, waves: [['sine', 1, 0, 1], ['triangle', 1, 0, 0.4], ['sine', 2, 0, 0.22], ['sine', 3, 0, 0.07]], a: 0.025, r: 0.07, lp: 4500, vib: 10, vibRate: 5.6, vibDelay: 0.25, breath: 0.3 },
    fiddle: { fn: 'osc', gain: 0.1, pan: 0.25, rev: 0.22, waves: [['sawtooth', 1, -4, 0.5], ['sawtooth', 1, 5, 0.5]], a: 0.04, r: 0.12, lp: 2600, q: 1.4, vib: 18, vibRate: 5.7, vibDelay: 0.22 },
    violin: { fn: 'osc', gain: 0.1, pan: 0.2, rev: 0.4, waves: [['sawtooth', 1, -5, 0.5], ['sawtooth', 1, 6, 0.5]], a: 0.14, r: 0.4, lp: 2700, q: 1.1, vib: 16, vibRate: 5.3, vibDelay: 0.3 },
    viola: { fn: 'osc', gain: 0.11, pan: -0.1, rev: 0.4, waves: [['sawtooth', 1, -6, 0.5], ['sawtooth', 1, 6, 0.5]], a: 0.15, r: 0.45, lp: 1900, q: 1, vib: 13, vibRate: 5, vibDelay: 0.35 },
    pad: { fn: 'osc', gain: 0.07, pan: 0, rev: 0.45, waves: SAW3, a: 0.7, r: 1.1, lp: 1150, vib: 6, vibRate: 4.6, vibDelay: 0.6 },
    cello: { fn: 'osc', gain: 0.12, pan: 0.2, rev: 0.3, waves: [['sawtooth', 1, -4, 0.5], ['sawtooth', 1, 4, 0.5], ['sine', 1, 0, 0.4]], a: 0.18, r: 0.5, lp: 650, vib: 8, vibRate: 4.8, vibDelay: 0.5 },
    horn: { fn: 'osc', gain: 0.16, pan: -0.1, rev: 0.4, waves: [['sawtooth', 1, 0, 0.55], ['sine', 1, 0, 0.7]], a: 0.1, r: 0.3, lp: 950, lpEnv: true, vib: 5, vibRate: 4.5, vibDelay: 0.5 },
    drum: { fn: 'drum', gain: 0.55, pan: 0, rev: 0.15 },
    tamb: { fn: 'tamb', gain: 0.3, pan: 0.3, rev: 0.2 },
    timp: { fn: 'timp', gain: 0.55, pan: -0.05, rev: 0.4 }
  };

  class Synth {
    constructor(ctx, out) {
      this.c = ctx; this.out = out; this.cache = {}; this.ch = {};
      const n = ctx.sampleRate, nb = ctx.createBuffer(1, n, n), d = nb.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = nb;
      this.rev = ctx.createConvolver(); this.rev.buffer = this.impulse(2.4); this.rev.connect(out);
    }
    impulse(sec) {
      const c = this.c, sr = c.sampleRate, n = Math.floor(sr * sec), b = c.createBuffer(2, n, sr);
      for (let ch = 0; ch < 2; ch++) {
        const d = b.getChannelData(ch); let lp = 0;
        for (let i = 0; i < n; i++) { const x = i / n; lp += (0.5 - 0.42 * x) * ((Math.random() * 2 - 1) - lp); d[i] = i < sr * 0.012 ? 0 : lp * Math.exp(-x * 6.5); }
      }
      return b;
    }
    bus(name) {
      if (this.ch[name]) return this.ch[name];
      const P = INST[name], c = this.c, g = c.createGain();
      g.gain.value = P.gain;
      let node = g;
      if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = P.pan; g.connect(p); node = p; }
      node.connect(this.out);
      const s = c.createGain(); s.gain.value = P.rev; node.connect(s); s.connect(this.rev);
      return (this.ch[name] = g);
    }
    /* één noot; t0 = starttijd van het stuk, k = luidheidsfactor van het stuk */
    play(e, t0, k) {
      const P = INST[e.i];
      this[P.fn](e, t0 + e.t, e.v * (k || 1), P, this.bus(e.i));
    }
    ks(m, kind) {
      const key = kind + m;
      if (this.cache[key]) return this.cache[key];
      const K = KS[kind], sr = K.sr, n = Math.floor(sr * K.len), buf = this.c.createBuffer(1, n, sr), y = buf.getChannelData(0);
      const f = mtof(m), P = sr / f - 0.5, Pi = Math.floor(P), fr = P - Pi;
      const t60 = K.t60 * Math.pow(220 / f, 0.35), rho = Math.pow(10, -3 / (t60 * f));
      let lp = 0;
      for (let i = 0; i < Pi + 2 && i < n; i++) { lp += K.bright * ((Math.random() * 2 - 1) - lp); y[i] = lp; }
      const pp = Math.max(1, Math.round(K.pick * Pi));
      for (let i = Pi + 1; i >= pp; i--) y[i] -= y[i - pp];
      for (let i = Pi + 2; i < n; i++) {
        const d0 = y[i - Pi] * (1 - fr) + y[i - Pi - 1] * fr, d1 = y[i - Pi - 1] * (1 - fr) + y[i - Pi - 2] * fr;
        y[i] = rho * 0.5 * (d0 + d1);
      }
      let pk = 0; for (let i = 0; i < Math.min(n, Pi * 4 + 8); i++) pk = Math.max(pk, Math.abs(y[i]));
      if (pk > 0) for (let i = 0; i < n; i++) y[i] /= pk;
      return (this.cache[key] = buf);
    }
    pluck(e, t, v, P, dest) {
      const c = this.c, K = KS[P.kind], buf = this.ks(e.m, P.kind), g = c.createGain();
      const end = t + Math.min(e.d + K.rel, buf.duration);
      g.gain.setValueAtTime(v, t); g.gain.setValueAtTime(v, Math.max(t, end - K.rel)); g.gain.linearRampToValueAtTime(0, end);
      g.connect(dest);
      const src = (det, gain) => {
        const s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = Math.pow(2, det / 1200);
        if (gain === 1) s.connect(g); else { const gg = c.createGain(); gg.gain.value = gain; s.connect(gg); gg.connect(g); }
        s.start(t); s.stop(end + 0.02);
      };
      src(0, 1);
      if (K.det) src(K.det, 0.55);
    }
    osc(e, t, v, P, dest) {
      const c = this.c, f = mtof(e.m), end = Math.max(t + P.a, t + e.d), stop = end + P.r + 0.05;
      const g = c.createGain(), lp = c.createBiquadFilter();
      lp.type = 'lowpass'; lp.Q.value = P.q || 0.7;
      if (P.lpEnv) { lp.frequency.setValueAtTime(P.lp * 0.45, t); lp.frequency.linearRampToValueAtTime(P.lp, t + P.a * 2); }
      else lp.frequency.value = Math.min(P.lp, 18000);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + P.a);
      g.gain.setValueAtTime(v, end); g.gain.linearRampToValueAtTime(0, end + P.r);
      lp.connect(g); g.connect(dest);
      let vg = null;
      if (P.vib && e.d > P.vibDelay) {
        const lfo = c.createOscillator(); lfo.frequency.value = P.vibRate; vg = c.createGain();
        vg.gain.setValueAtTime(0, t); vg.gain.setValueAtTime(0, t + P.vibDelay); vg.gain.linearRampToValueAtTime(P.vib, Math.min(end, t + P.vibDelay + 0.4));
        lfo.connect(vg); lfo.start(t); lfo.stop(stop);
      }
      for (const [type, ratio, cents, gain] of P.waves) {
        const o = c.createOscillator(), og = c.createGain();
        o.type = type; o.frequency.value = f * ratio; o.detune.value = cents; og.gain.value = gain;
        if (vg) vg.connect(o.detune);
        o.connect(og); og.connect(lp); o.start(t); o.stop(stop);
      }
      if (P.breath) this.noise(t, 0.07, 'bandpass', f * 2, 1.2, v * P.breath, dest);
    }
    noise(t, dur, type, freq, q, vol, dest) {
      const c = this.c, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this.noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(dest);
      s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.03);
    }
    sine(t, f0, f1, dur, vol, dest) {
      const c = this.c, o = c.createOscillator(), g = c.createGain();
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.03);
    }
    drum(e, t, v, P, dest) {   // lijsttrom: m 0 = diepe slag, 1 = rand
      if (e.m === 0) { this.sine(t, 150, 58, 0.32, v, dest); this.noise(t, 0.06, 'lowpass', 500, 0.7, v * 0.5, dest); }
      else { this.noise(t, 0.07, 'bandpass', 1700, 1.3, v * 0.7, dest); this.sine(t, 320, 210, 0.06, v * 0.25, dest); }
    }
    tamb(e, t, v, P, dest) { this.noise(t, 0.16, 'highpass', 6500, 0.7, v * 0.6, dest); this.noise(t + 0.01, 0.22, 'bandpass', 9500, 4, v * 0.8, dest); }
    timp(e, t, v, P, dest) {
      const f = mtof(e.m); this.sine(t, f * 1.015, f, Math.min(2.2, e.d + 1), v, dest); this.sine(t, f * 1.5, f * 1.49, 0.6, v * 0.25, dest);
      this.noise(t, 0.09, 'lowpass', 280, 0.7, v * 0.4, dest);
    }
  }

  VE.music = {
    TRACKS, Synth, chordOf, pitch,
    /* noten van stuk i; seed geeft elke beurt kleine verschillen in timing en aanslag */
    build(i, seed) {
      const T = TRACKS[i], s = new Score(T.bpm, rng(seed == null ? 1 : seed));
      const beats = T.fn(s);
      s.ev.sort((a, b) => a.t - b.t);
      return { ev: s.ev, len: beats * s.spb + 2.5, name: T.name, gain: T.gain, i };
    },
    /* hele stuk offline renderen (tests: luidheid en controle) */
    render(i, seed, sr) {
      sr = sr || 44100;
      const b = this.build(i, seed), c = new OfflineAudioContext(2, Math.ceil((b.len + 0.2) * sr), sr), out = c.createGain();
      out.connect(c.destination);
      const syn = new Synth(c, out);
      for (const e of b.ev) syn.play(e, 0.1, b.gain);
      return c.startRendering();
    }
  };
})(window.VE);
