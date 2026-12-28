/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Bannerreclame (voorbereid, staat UIT: VE.BANNER.mode in js/config.js). Regels van CrazyGames:
   - nooit tijdens het spelen: alleen op het startscherm ('start') en bij Victory/Defeat ('result');
   - het scherm moet gemiddeld minstens 5 s open staan: daarom pas na VE.BANNER.delay seconden;
   - helemaal binnen het venster en nooit over een knop, tekst of paneel: past er geen formaat, dan geen banner;
   - hooguit 2 per scherm (hier 1), dezelfde plek hooguit eens per 20 s opnieuw aanvragen;
   - verbergen = clearBanner; bij een fout (adblock, Basic Launch, geen advertentie) blijft er niets staan.
   mode: 'off' = niets; 'test' = een vakje op de plek van de banner, zonder de SDK aan te roepen; 'live' = echt.
   Op de computer en op onze eigen pagina zet ?banner=test de testvakjes aan. */
'use strict';
(function (VE) {
  const ID = 've-banner', GAP = 10;
  // plek en formaat, op volgorde van voorkeur (vaste formaten van CrazyGames)
  const PLACES = [['right', 300, 250], ['bottom', 728, 90], ['bottom', 468, 60], ['bottom', 320, 100], ['bottom', 320, 50], ['left', 300, 250], ['top', 728, 90], ['top', 468, 60], ['top', 320, 50]];
  const UI = {
    start: '#startScreen .banner, #startScreen #loadingText, #startScreen #menuBtns button, #startScreen .panel, #startScreen .copyright',
    result: '#modalBox'
  };
  const STOP = ['bannersDisabled', 'maxRefreshReached'];                 // deze sessie niet meer proberen

  const B = VE.banner = {
    screenName: null, el: null, size: '', timer: 0, last: -1e9, dead: false, turn: 0, open: false,
    mode() {
      if (/^(localhost|127\.0\.0\.1|[\w-]+\.github\.io)$/.test(location.hostname) && /[?&]banner=test\b/.test(location.search)) return 'test';
      return VE.BANNER.mode;
    },
    api() {
      const s = VE.platform === 'crazygames' && VE.sdk.sdk;
      return s && s.banner && (s.environment === 'crazygames' || s.environment === 'local') ? s.banner : null;
    },
    /* welk scherm is open? null = er wordt gespeeld, of een scherm zonder banner */
    screen(name) {
      if (name && !VE.BANNER.screens[name]) name = null;
      if (name === this.screenName) return;
      this.screenName = name; this.open = false; this.clear(); clearTimeout(this.timer);
      if (name && this.mode() !== 'off') this.timer = setTimeout(() => this.show(), VE.BANNER.delay * 1000);
    },
    /* de eerste plek die nergens overheen valt */
    place() {
      const W = window.innerWidth, H = window.innerHeight, cs = getComputedStyle(document.documentElement);
      const inset = k => parseFloat(cs.getPropertyValue(k)) || 0;         // env() geeft hier px
      const T = GAP + inset('--sat'), Bt = GAP + inset('--sab'), L = GAP + inset('--sal'), R = GAP + inset('--sar');
      const boxes = [...document.querySelectorAll(UI[this.screenName])].map(e => {
        if (!e.classList.contains('copyright')) return e.getBoundingClientRect();
        const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect();   // alleen de tekst
      }).filter(r => r.width && r.height);
      for (const [side, w, h] of PLACES) {
        const x = Math.round(side === 'right' ? W - R - w : side === 'left' ? L : (W - w) / 2);
        const low = side === 'bottom' && this.screenName === 'start' ? 34 : 0;                          // boven de copyrightregel
        const y = Math.round(side === 'bottom' ? H - Bt - low - h : side === 'top' ? T : (H - h) / 2);
        if (x < L || y < T || x + w > W - R || y + h > H - Bt) continue;
        if (boxes.some(b => x < b.right + GAP && x + w > b.left - GAP && y < b.bottom + GAP && y + h > b.top - GAP)) continue;
        return { x, y, w, h };
      }
      return null;
    },
    show() {
      clearTimeout(this.timer);
      const mode = this.mode();
      if (!this.screenName || this.dead || mode === 'off') return;
      this.open = true;                                                  // het scherm staat lang genoeg open
      const p = this.place(); if (!p) { this.clear(); return; }
      const size = p.w + 'x' + p.h;
      if (this.el && this.size === size) { this.move(p); return; }        // zelfde formaat: alleen verplaatsen
      this.clear();
      const api = mode === 'live' ? this.api() : null;
      if (mode === 'live' && !api) return;
      const wait = this.last + VE.BANNER.cooldown * 1000 - performance.now();
      if (mode === 'live' && wait > 0) { this.timer = setTimeout(() => this.show(), wait); return; }
      const el = this.el = document.createElement('div');
      el.id = ID; el.style.width = p.w + 'px'; el.style.height = p.h + 'px'; this.size = size; this.move(p);
      if (mode === 'test') { el.className = 'test'; el.textContent = 'Banner ' + p.w + ' × ' + p.h + ' (test)'; }
      // in een laag die precies het venster vult: zo kan de banner de pagina op een telefoon nooit breder maken
      const layer = this.layer = this.layer || document.body.appendChild(Object.assign(document.createElement('div'), { id: 've-banner-layer' }));
      layer.appendChild(el);
      document.body.classList.toggle('banner-result', this.screenName === 'result');   // knoppen achter het venster zolang weg
      if (!api) return;
      this.last = performance.now(); const turn = this.turn;
      const fail = e => { if (e && STOP.indexOf(e.code) >= 0) this.dead = true; if (turn === this.turn) this.clear(); };
      try { Promise.resolve(api.requestBanner({ id: ID, width: p.w, height: p.h })).catch(fail); } catch (e) { fail(e); }
    },
    move(p) { this.el.style.left = p.x + 'px'; this.el.style.top = p.y + 'px'; },
    clear() {
      this.turn++; if (!this.el) return;
      if (this.mode() === 'live') { const a = this.api(); try { if (a) a.clearBanner(ID); } catch (e) { /* ignore */ } }
      document.body.classList.remove('banner-result');
      this.el.remove(); this.el = null; this.size = '';
    },
    /* het scherm is veranderd (ander paneel, ander venster): meteen opnieuw passen, nog voor het volgende beeld */
    fit() {
      if (this.el) { this.show(); return; }
      if (!this.screenName || this.dead || !this.open) return;           // er paste niets: straks nog eens kijken
      clearTimeout(this.timer); this.timer = setTimeout(() => this.show(), 700);
    },
    init() {
      if (this.mode() === 'off') return;
      const mo = new MutationObserver(() => this.fit()), o = { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] };
      for (const id of ['startScreen', 'modal']) mo.observe(document.getElementById(id), o);
      window.addEventListener('resize', () => this.fit());
    }
  };
})(window.VE);
