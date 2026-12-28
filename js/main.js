/* Village Empire — © 2026 Brakeco Games. All rights reserved. */
'use strict';
(function (VE) {
  const $ = id => document.getElementById(id);
  const SET_KEY = 'village_empire_settings';

  /* ---------------- SDK van de spelwebsite: CrazyGames of Poki (veilig als hij er niet is) ----------------
     Het platform volgt uit de hostnaam (of ?platform=crazygames|poki|none om te testen). Op onze eigen pagina
     (github.io) is er geen SDK: niet laden, dus ook niet wachten. Elders proberen we CrazyGames. */
  VE.platform = (() => {
    const q = /[?&]platform=(crazygames|poki|none)\b/.exec(location.search); if (q) return q[1];
    const h = location.hostname;
    if (/(^|\.)poki(-gdn|-cdn)?\.(com|io)$/.test(h)) return 'poki';
    if (/(^|\.)github\.io$/.test(h)) return 'none';
    return 'crazygames';
  })();
  VE.sdk = {
    sdk: null, late: false, onLate: null,                       // late: de website kwam pas na het laadscherm door
    init() {
      return new Promise(resolve => {
        let done = false;
        const finish = () => { if (!done) { done = true; resolve(); } };
        if (VE.platform === 'none') return finish();
        if (VE.platform === 'poki') { setTimeout(finish, 2500); return this.initPoki(finish); }
        setTimeout(() => { if (!done) { this.late = true; finish(); } }, VE.SDK_WAIT);
        try {
          const s = document.createElement('script');
          s.src = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
          s.onload = () => {
            try {
              if (window.CrazyGames && window.CrazyGames.SDK) {
                window.CrazyGames.SDK.init().then(() => { this.sdk = window.CrazyGames.SDK; this.watchMute(); finish(); if (this.late && this.onLate) this.onLate(); }).catch(finish);
              } else finish();
            } catch (e) { finish(); }
          };
          s.onerror = finish;
          document.head.appendChild(s);
        } catch (e) { finish(); }
      });
    },
    /* Poki: dezelfde aanroepen, vertaald. Opslaan gaat daar via localStorage */
    initPoki(finish) {
      try {
        const s = document.createElement('script');
        s.src = 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js';
        s.onerror = finish;
        s.onload = () => {
          const P = window.PokiSDK; if (!P) return finish();
          const ok = () => {
            const no = () => {};
            this.sdk = { environment: 'poki', game: { loadingStart: no, loadingStop: () => P.gameLoadingFinished(), gameplayStart: () => P.gameplayStart(), gameplayStop: () => P.gameplayStop(), happytime: no } };
            finish();
          };
          P.init().then(ok, ok);                                  // Poki: ook met een advertentieblokker gewoon doorgaan
        };
        document.head.appendChild(s);
      } catch (e) { finish(); }
    },
    /* CrazyGames: de geluidsknop van de website volgen */
    watchMute() {
      this.call(s => {
        if (!s.game) return;
        const set = v => { if (v) VE.audio.setHostMute(v.muteAudio); };
        set(s.game.settings);
        if (s.game.addSettingsChangeListener) s.game.addSettingsChangeListener(set);
      });
    },
    call(fn) { try { if (this.sdk && this.sdk.environment !== 'disabled') fn(this.sdk); } catch (e) { /* ignore */ } },
    loadingStart() { this.call(s => s.game.loadingStart()); },
    loadingStop() { this.call(s => s.game.loadingStop()); },
    gameplayStart() { this.call(s => s.game.gameplayStart()); },
    gameplayStop() { this.call(s => s.game.gameplayStop()); },
    /* Reclame bekijken voor een beloning (doorspelen na een nederlaag). Belofte: true = bekeken, false = mislukt.
       tick(n): nog n seconden (voor het aftellen). Testversie (VE.AD.test): gewoon wachten. Echte reclame komt op deze
       ene plek: CrazyGames ad.requestAd('rewarded', …) of Poki rewardedBreak(), met het geluid uit zolang hij speelt. */
    rewardedAd(tick) {
      return new Promise(resolve => {
        const end = performance.now() + VE.AD.seconds * 1000;
        const step = () => {
          const left = end - performance.now();
          if (left <= 0) { if (tick) tick(0); resolve(true); return; }
          if (tick) tick(Math.ceil(left / 1000));
          setTimeout(step, 100);
        };
        step();
      });
    },
    /* opslag van de website (Data Module), of null */
    cloud() { return this.sdk && this.sdk.environment !== 'disabled' && this.sdk.data ? this.sdk.data : null; },
    happy() { this.call(s => s.game.happytime()); },
    get(k) {
      let v = null;
      try { if (this.sdk && this.sdk.data) v = this.sdk.data.getItem(k); } catch (e) { v = null; }
      if (v == null) { try { v = window.localStorage.getItem(k); } catch (e) { v = null; } }
      return v;
    },
    set(k, v) {
      try { if (this.sdk && this.sdk.data) this.sdk.data.setItem(k, v); } catch (e) { /* ignore */ }
      try { window.localStorage.setItem(k, v); } catch (e) { /* ignore */ }
    },
    del(k) {
      try { if (this.sdk && this.sdk.data) this.sdk.data.removeItem(k); } catch (e) { /* ignore */ }
      try { window.localStorage.removeItem(k); } catch (e) { /* ignore */ }
    }
  };

  let renderer, scene, camera, sun, hemi, view, ui, last = 0, saveT = 20, tickAcc = 0;
  VE.playing = false;

  VE.save = function () {
    if (!VE.game || !VE.game.started) return;
    try { VE.store.write(VE.game.serialize({ x: view.cam.tx, z: view.cam.tz, d: view.cam.tdist, yaw: view.cam.tyaw })); } catch (e) { console.warn('save failed', e); }
  };
  VE.saveSettings = function () { try { VE.sdk.set(SET_KEY, JSON.stringify({ sfx: VE.audio.sfxOn, sfxVol: VE.audio.sfxVol, music: VE.audio.musicOn, musicVol: VE.audio.musicVol })); } catch (e) { /* ignore */ } };

  function readSettings() {
    try { const st = JSON.parse(VE.sdk.get(SET_KEY) || 'null'); if (st) {
      VE.audio.sfxOn = st.sfx !== false; VE.audio.musicOn = st.music !== false;
      if (typeof st.sfxVol === 'number' && isFinite(st.sfxVol)) VE.audio.sfxVol = Math.min(1, Math.max(0, st.sfxVol));
      // muziekvolume (0..1); ook 0 blijft bewaard. Oude instellingen zonder volume: muziek uit = volume 0
      if (typeof st.musicVol === 'number' && isFinite(st.musicVol)) VE.audio.musicVol = Math.min(1, Math.max(0, st.musicVol));
      else if (st.music === false) { VE.audio.musicVol = 0; VE.audio.musicOn = true; }
    } } catch (e) { /* ignore */ }
  }
  /* een opgeslagen dorp (of null = nieuw) klaarzetten; tijdens het spelen meteen verder in dat dorp */
  VE.showSave = function (save) {
    try { createGame(save); }
    catch (e) { console.error('Save could not be loaded, starting fresh', e); createGame(null); }
    $('btnContinue').classList.toggle('hidden', !VE.game.started);
    if (VE.playing) startPlaying(); else view.cam.orbit = true;
  };

  function createGame(save) {
    if (VE.game) VE.game.dispose();
    const g = new VE.Game(scene);
    VE.game = g;
    g.init(save);
    g.sr = VE.makeSettlerRender ? VE.makeSettlerRender(g.root) : new VE.SettlerRender(g.root);   // Blender-bewoners of oude reserve
    g.fx = new VE.FX(g.root, g);
    g.piles = new VE.StockpileRender(g.root);
    g.wr = VE.WildlifeRender ? new VE.WildlifeRender(g.root) : null;      // wilde dieren (Blender of reserve)
    g._saw = VE.SawmillFx ? new VE.SawmillFx(g) : null;                    // zager met handzaag bij de zagerijen (alleen beeld/geluid)
    g._pigs = VE.PigfarmFx ? new VE.PigfarmFx(g) : null;                  // varkens in het hok, hoeder en slager (alleen beeld/geluid)
    g._xmas = VE.Xmas && VE.Xmas.Fx ? new VE.Xmas.Fx(g) : null;            // kerstversie, alleen rond kerst (js/christmas.js)
    g.canContinue = true;                                                  // na een nederlaag kan de speler verder (js/rescue.js)
    g.started = !!save && !save.fresh;                                     // fresh: nieuw potje met tegenstanders, geen save
    const hq = g.hq;
    if (save && save.cam) { view.cam.tx = save.cam.x; view.cam.tz = save.cam.z; view.cam.tdist = view.cam.dist = save.cam.d || 17; view.cam.tyaw = view.cam.yaw = save.cam.yaw || Math.PI / 4; }
    else { view.cam.tx = hq.cx; view.cam.tz = hq.cz + 1; view.cam.tdist = view.cam.dist = 19; }
    view.cam.ty = Math.max(0.3, g.world.heightAt(view.cam.tx, view.cam.tz));
    if (ui) { ui.select(null); ui.setTool(null); }
    return g;
  }

  function startPlaying() {
    VE.audio.init();
    const g = VE.game;
    const fresh = !g.started;
    g.started = true;
    VE.playing = true;
    view.cam.orbit = false;
    $('startScreen').classList.add('hidden');
    $('hud').classList.remove('hidden');
    $('speedBtn').innerHTML = '⏩<small>' + g.speed + '×</small>';
    ui.syncSoundBtn();
    ui.refreshHud(true);
    VE.sdk.gameplayStart(); VE.banner.screen(null);
    // verder gegaan met een spel waarin het dorpshuis gevallen is: opnieuw de keuze tonen
    const p = g.players[g.me];
    if (p.fallen || p.defeated) ui.onGameOver({ victory: false, canContinue: !!p.fallen, game: g });
    if (fresh) {
      view.cam.focus(g.hq.cx, g.hq.cz + 1); view.cam.tdist = 16;
      const war = !!g.skirmish;                    // met tegenstanders: ander doel, andere begroeting
      setTimeout(() => ui.toast(war ? '👑 Welcome, my lord! Rival lords have landed on this island too.' : '👑 Welcome, my lord! This valley is yours to settle.'), 400);
      setTimeout(() => ui.toast(war ? '⚔️ Build up your town and army, and destroy every rival Village Hall.' : '📜 Follow the Village Charter to grow your hamlet.'), 3200);
      setTimeout(() => ui.toast('🪓 Start with a Woodcutter close to the trees.'), 6000);
      VE.save();
    }
  }
  VE.toMenu = function () {
    VE.save();
    VE.playing = false;
    VE.sdk.gameplayStop();
    view.cam.orbit = true;
    $('hud').classList.add('hidden');
    $('startScreen').classList.remove('hidden');
    $('btnContinue').classList.remove('hidden');
    VE.banner.screen('start'); VE.store.ask();
  };
  /* nieuw spel; setup = { opponents: [{ level }], start } (js/sim.js applySetup). Zonder: vreedzaam dorp */
  VE.newGame = function (setup) {
    VE.store.del();
    createGame(setup && setup.opponents && setup.opponents.length ? { fresh: true, setup: setup } : null);
    startPlaying();
  };
  /* na Victory/Defeat: terug naar het menu met een nieuw (vreedzaam) dorp op de achtergrond */
  VE.endToMenu = function () {
    VE.playing = false;
    VE.sdk.gameplayStop();
    VE.store.del();
    createGame(null);
    view.cam.orbit = true;
    $('hud').classList.add('hidden');
    $('startScreen').classList.remove('hidden');
    $('btnContinue').classList.add('hidden');
    VE.banner.screen('start');
  };

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  /* Beeldkwaliteit past zich aan: blijft het beeld seconden lang traag, dan eerst de schaduwen om het andere beeld
     en een lagere resolutie; is er lang ruimte over, dan weer omhoog. Een niveau dat meteen weer te zwaar bleek,
     proberen we niet opnieuw. Alleen beeld: de simulatie merkt er niets van. Niet tijdens automatische tests. */
  const Q = VE.quality = {
    auto: !navigator.webdriver, level: 0, ceil: 0, slow: 0, fast: 0, upAt: -1e9, n: 0, scale: [1, 0.85, 0.7, 0.55],
    base() { return Math.min(window.devicePixelRatio || 1, VE.isMobile ? 1.5 : 2); },
    set(l) {
      this.level = VE.clamp(l, this.ceil, this.scale.length - 1); this.slow = this.fast = 0;
      renderer.setPixelRatio(Math.max(0.6, this.base() * this.scale[this.level]));
      renderer.shadowMap.autoUpdate = this.level === 0; renderer.shadowMap.needsUpdate = true;
    },
    step(ms, now) {
      if (this.level > 0 && ++this.n % (this.level > 1 ? 3 : 2) === 0) renderer.shadowMap.needsUpdate = true;
      if (!this.auto || ms > 250 || document.hidden) return;                // hapering of net terug in beeld: telt niet
      if (ms > 24) { this.slow += ms; this.fast = 0; } else { this.slow = Math.max(0, this.slow - ms * 1.5); this.fast = ms < 18.5 ? this.fast + ms : 0; }
      if (this.slow > 2500 && this.level < this.scale.length - 1) {
        if (now - this.upAt < 15000) this.ceil = Math.min(this.level + 1, this.scale.length - 1);
        this.set(this.level + 1);
      } else if (this.fast > 25000 && this.level > this.ceil) { this.upAt = now; this.set(this.level - 1); }
    }
  };

  function frame(now) {
    requestAnimationFrame(frame);
    if (now > last) Q.step(now - last, now);
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000 || 0.016)); last = now;
    VE.uTime.value += dt;
    const g = VE.game, c = view.cam;
    if (g) {
      // vaste simulatieticks (VE.TICK), los van de framerate; snelheid 2×/3× = meer ticks per seconde
      tickAcc += VE.paused ? 0 : dt * (VE.playing ? g.speed : 1);   // paused: de speler kiest tussen twee dorpen
      let n = 0;
      while (tickAcc >= VE.TICK && n < 16) { g.tick(); tickAcc -= VE.TICK; n++; }
      if (n >= 16) tickAcc = 0;                                   // te traag: niet inhalen (geen spiraal)
      VE.alpha = VE.clamp(tickAcc / VE.TICK, 0, 1);
      g.fx.update(dt, VE.uTime.value);
      if (g._saw) g._saw.update(dt);
      if (g._pigs) g._pigs.update(dt);
      if (g._fenceV) g._fenceV.update(dt);                           // palissade en poorten (js/fence.js)
      const pups = (g._saw ? g._saw.puppets : []).concat(g._pigs ? g._pigs.puppets : []);   // zagers, varkenshoeders en slagers
      g.sr.render(pups.length ? g.settlers.concat(pups) : g.settlers);
      if (g.cannonR) g.cannonR.render(g.settlers);                 // veldkanonnen naast de kanonniers (js/cannon.js)
      g.piles.update(g);
      if (g.wr) g.wr.render(g.wild, camera, dt);
      if (g._xmas) g._xmas.update(dt, camera);
    }
    if (VE.playing) {
      ui.update(dt);
      saveT -= dt; if (saveT <= 0) { saveT = 20; VE.save(); }
    }
    c.update(dt);
    // sun & shadows follow the view
    const d = Math.max(11, c.dist * 1.05);
    sun.position.set(c.tx - 14, c.ty + 26, c.tz + 10);
    sun.target.position.set(c.tx, c.ty, c.tz);
    const sc = sun.shadow.camera;
    if (sc.right !== d) { sc.left = -d; sc.right = d; sc.top = d; sc.bottom = -d; sc.updateProjectionMatrix(); }
    VE.audio.lx = c.tx; VE.audio.lz = c.tz; VE.audio.ld = c.dist;
    if (g && VE.natureSync) VE.natureSync(g, camera);   // bomen en planten: alleen wat in beeld is
    renderer.render(scene, camera);
  }

  async function boot() {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, VE.isMobile ? 1.5 : 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);
    $('game').appendChild(renderer.domElement);
    scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xcfe0e2, 50, 115);
    camera = new THREE.PerspectiveCamera(35, window.innerWidth / window.innerHeight, 0.3, 300);
    // Warm sky light, earthy bounce light from the ground
    hemi = new THREE.HemisphereLight(0xfff1dc, 0x5f6b3e, 0.5);
    scene.add(hemi);
    scene.add(new THREE.AmbientLight(0xdfe8ff, 0.06));
    // Cool fill light from the opposite side: lifts shadows and gives objects shape (no shadow cost)
    const fill = new THREE.DirectionalLight(0xbcd2ff, 0.2);
    fill.position.set(30, 18, -20);
    scene.add(fill);
    sun = new THREE.DirectionalLight(0xffe0b4, 0.74);
    sun.castShadow = true;
    const ms = VE.isMobile ? 1024 : 2048;
    sun.shadow.mapSize.set(ms, ms);
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 90;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    scene.add(sun); scene.add(sun.target);
    view = { renderer: renderer, scene: scene, camera: camera, cam: new VE.CameraCtl(camera) };
    VE.view = view;
    resize();
    window.addEventListener('resize', resize);

    $('loadingText').textContent = 'Preparing the valley…';
    await VE.sdk.init();
    // Blender-modellen (GLB) laden parallel; bij een fout/time-out blijft het procedurele model in gebruik
    VE.sdk.loadingStart();
    if (VE.glbReady) await VE.glbReady;
    readSettings();

    ui = new VE.UI(view);
    VE.ui = ui;
    ui.buildResBar();
    VE.showSave(VE.store.load());
    $('loadingText').classList.add('hidden');
    $('menuBtns').classList.remove('hidden');
    VE.sdk.loadingStop();
    VE.banner.init(); VE.banner.screen('start');
    VE.store.ask();
    // de website kwam pas na het laadscherm door: instellingen en opgeslagen dorp alsnog ophalen
    const late = () => { if (VE.playing) VE.sdk.gameplayStart(); else readSettings(); VE.store.attach(); };
    VE.sdk.onLate = late; if (VE.sdk.late && VE.sdk.sdk) late();

    $('btnContinue').addEventListener('click', () => { VE.audio.init(); VE.audio.play('open'); startPlaying(); });
    // Single Player: instellingen (tegenstanders, moeilijkheid, startplek)
    const SP = { opp: 1, lv1: 'easy', lv2: 'easy', start: -1 };            // standaard: 1 tegenstander, Easy, Random
    const spSync = () => {
      document.querySelectorAll('#spSetup .seg').forEach(seg => seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', String(SP[seg.dataset.set]) === b.dataset.v)));
      document.querySelectorAll('#spSetup .sp-ai').forEach(r => r.classList.toggle('off', SP.opp < +r.dataset.n));
      $('spHint').textContent = SP.opp ? 'Each player starts with a Village Hall, settlers and supplies. Destroy every rival Village Hall to win; lose yours and you are defeated.' : 'A peaceful village: build at your own pace.';
    };
    $('spSetup').addEventListener('click', e => { const b = e.target.closest('.seg button'); if (!b) return; const k = b.closest('.seg').dataset.set; SP[k] = k === 'lv1' || k === 'lv2' ? b.dataset.v : +b.dataset.v; VE.audio.play('click'); spSync(); });
    const spSetup = () => SP.opp ? { opponents: [{ level: SP.lv1 }, { level: SP.lv2 }].slice(0, SP.opp), start: SP.start } : null;
    $('btnNew').addEventListener('click', () => { VE.audio.init(); spSync(); $('menuBtns').classList.add('hidden'); $('spSetup').classList.remove('hidden'); $('startScreen').classList.add('setup'); });
    $('spBack').addEventListener('click', () => { $('spSetup').classList.add('hidden'); $('menuBtns').classList.remove('hidden'); $('startScreen').classList.remove('setup'); });
    $('spStart').addEventListener('click', () => {
      $('spSetup').classList.add('hidden'); $('menuBtns').classList.remove('hidden'); $('startScreen').classList.remove('setup');
      if (VE.game.started) { VE.pendingSetup = spSetup(); $('confirmNew').classList.remove('hidden'); return; }
      if (SP.opp) VE.newGame(spSetup()); else startPlaying();
    });
    $('cnYes').addEventListener('click', () => { $('confirmNew').classList.add('hidden'); VE.newGame(VE.pendingSetup); VE.pendingSetup = null; });
    $('cnNo').addEventListener('click', () => $('confirmNew').classList.add('hidden'));
    document.addEventListener('visibilitychange', () => { if (document.hidden && VE.playing) VE.save(); });
    window.addEventListener('beforeunload', () => { if (VE.playing) VE.save(); });
    // first interaction unlocks audio
    const unlock = () => { VE.audio.init(); window.removeEventListener('pointerdown', unlock); };
    window.addEventListener('pointerdown', unlock);
    requestAnimationFrame(t => { last = t; frame(t); });
  }

  // versie + releasedatum op het startscherm (bron: js/version.js)
  { const v = document.getElementById('versionLabel'); if (v && VE.versionLabel) v.textContent = VE.versionLabel(); }

  window.addEventListener('load', () => {
    if (!window.THREE) { document.getElementById('loadingText').textContent = 'Could not load the 3D engine. Please check your connection and reload.'; return; }
    boot().catch(e => { console.error(e); document.getElementById('loadingText').textContent = 'Something went wrong while starting: ' + e.message; });
  });
})(window.VE);
