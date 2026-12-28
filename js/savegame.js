/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Het opgeslagen dorp: bij de spelwebsite (Data Module van CrazyGames, volgt het account) én als kopie in de browser.

   Regel: een opgeslagen dorp wordt nooit ongevraagd door een ander dorp vervangen.
   - Voor elke keer schrijven kijken we wat er bij de website staat. Is dat een ander dorp (andere wereld-seed) dan het
     dorp dat we daar geladen of zelf neergezet hebben, dan schrijven we alleen in de browser en mag de speler kiezen.
   - Komt de website pas na het opstarten door (attach), dan laden we haar dorp alsnog; speelt de speler al, dan kiest hij.
   - PENDING = '1': de kopie in de browser staat nog niet bij de website (die was er niet, of het schrijven mislukte). */
'use strict';
(function (VE) {
  const KEY = 'village_empire_save_v1', PENDING = 'village_empire_save_pending';
  const lget = k => { try { return window.localStorage.getItem(k); } catch (e) { return null; } };
  const lset = (k, v) => { try { window.localStorage.setItem(k, v); } catch (e) { /* vol of uitgezet */ } };
  const ldel = k => { try { window.localStorage.removeItem(k); } catch (e) { /* idem */ } };
  const parse = s => { try { const o = s ? JSON.parse(s) : null; return o && typeof o === 'object' ? o : null; } catch (e) { return null; } };
  const at = s => +(s && s.saved) || 0;

  const S = VE.store = {
    choice: null,            // { cloud, local }: twee verschillende dorpen, de speler moet nog kiezen
    seed: undefined,         // seed van het dorp bij de website dat bij dit spel hoort (undefined: nog niet gekeken)
    text: null,              // wat daar het laatst stond, om niet elke keer te hoeven ontleden
    base: 0,                 // tijdstip van de save waarmee dit spel begon

    /* { ok, text }: ok = de opslag van de website werkt */
    read() {
      const D = VE.sdk.cloud(); if (!D) return { ok: false, text: null };
      try { return { ok: true, text: D.getItem(KEY) || null }; } catch (e) { return { ok: false, text: null }; }
    },
    know(text, s) { this.text = text; this.seed = s ? s.seed : null; },

    /* welk dorp hoort er op het startscherm? */
    load() {
      const L = parse(lget(KEY)), c = this.read(), C = parse(c.text);
      this.choice = null; this.base = 0;
      let s = L;
      if (c.ok) {
        const pending = lget(PENDING) !== '0';
        this.know(c.text, C);
        if (!C) s = pending ? L : null;                                  // al eens gelijk geweest en nu leeg: ander account
        else if (L && L.seed === C.seed) s = at(L) > at(C) ? L : C;      // zelfde dorp: het nieuwste
        else { s = C; if (L && pending) this.choice = { cloud: C, local: L }; }
      }
      this.base = at(s);
      return s;
    },

    write(o) {
      const text = JSON.stringify(o);
      lset(KEY, text); lset(PENDING, '1');
      const D = VE.sdk.cloud(); if (!D) return;
      if (!this.choice) {
        const c = this.read(); if (!c.ok) return;
        if (c.text && c.text !== this.text) {
          const C = parse(c.text);
          if (C && C.seed !== o.seed && C.seed !== this.seed) this.choice = { cloud: C, local: o };
        }
      }
      if (this.choice) { this.choice.local = o; this.ask(); return; }
      try { D.setItem(KEY, text); this.know(text, o); lset(PENDING, '0'); } catch (e) { /* blijft PENDING */ }
    },

    /* de speler begint een nieuw dorp: alleen het dorp wissen dat hij kende */
    del() {
      ldel(KEY); ldel(PENDING); this.base = 0;
      const c = this.read(); if (!c.ok || !c.text) return;
      const C = parse(c.text);
      if (C && C.seed !== this.seed) return;                             // onbekend dorp: laten staan, write() vraagt het
      try { VE.sdk.cloud().removeItem(KEY); this.know(null, null); } catch (e) { /* write() overschrijft het */ }
    },

    /* de website kwam pas door toen het spel al op het scherm stond (js/main.js) */
    attach() {
      if (!VE.playing) { VE.showSave(this.load()); this.ask(); return; }
      const c = this.read(); if (!c.ok) return;
      const C = parse(c.text), g = VE.game;
      if (C && (C.seed !== g.seed || at(C) > this.base)) this.choice = { cloud: C, local: null };
      else this.know(c.text, C);
      VE.save();                                                         // schrijft, of vraagt eerst
    },

    ask() { if (this.choice && this.choice.local && VE.ui) VE.ui.openVillageChoice(this.choice); },
    choose(which) {
      const ch = this.choice; if (!ch) return;
      this.choice = null; this.know(null, ch.cloud);                     // wat er bij de website staat, is nu bekend
      const s = ch[which];
      if (which === 'local' && VE.playing) { VE.save(); return; }        // gewoon verder met het dorp op het scherm
      VE.showSave(s); this.base = at(s); this.write(s);
    }
  };
})(window.VE);
