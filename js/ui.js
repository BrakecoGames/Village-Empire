/* Village Empire — © 2026 Brakeco Games. All rights reserved. */
'use strict';
(function (VE) {
  const $ = id => document.getElementById(id);
  let N = VE.N;
  (VE.sizeHooks = VE.sizeHooks || []).push(n => { N = n; });
  /* een goed staat in de balk (en bij handel/markt) zodra je het kunt gebruiken of al hebt */
  VE.resVisible = (g, r) => { const d = VE.RES[r]; return !d.rank || g.rank >= d.rank || (g.stock[r] || 0) > 0 || ((g.stats.produced || {})[r] || 0) > 0; };
  const resTip = r => VE.RES[r].name + (VE.RES[r].tip ? ': ' + VE.RES[r].tip : '');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const costHtml = (cost, game) => {
    let h = '';
    for (const r in cost) {
      const have = r === 'gold' ? game.gold : game.avail(r);
      h += '<span class="cost ' + (have >= cost[r] ? '' : 'short') + '">' + VE.icon(r, 15) + cost[r] + '</span>';
    }
    return h || '<span class="cost">free</span>';
  };

  /* ================= Camera controller ================= */
  const _ndc = new THREE.Vector2(), _ray = new THREE.Raycaster(), _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), _g = new THREE.Vector3();
  class CameraCtl {
    constructor(camera) {
      this.camera = camera;
      this.tx = 32; this.tz = 33; this.ty = 1;
      this.dist = 17; this.tdist = 17; this.yaw = Math.PI / 4; this.tyaw = Math.PI / 4; this.pitch = 0.9;
      this.orbit = false;
    }
    update(dt) {
      const w = VE.game && VE.game.world;
      if (this.orbit) this.tyaw += dt * 0.045;
      this.dist += (this.tdist - this.dist) * Math.min(1, dt * 8);
      this.yaw += (this.tyaw - this.yaw) * Math.min(1, dt * 7);
      this.tx = VE.clamp(this.tx, 1, N - 1); this.tz = VE.clamp(this.tz, 1, N - 1);
      if (w) this.ty += (Math.max(0.3, w.heightAt(this.tx, this.tz)) - this.ty) * Math.min(1, dt * 4);
      const p = VE.clamp(this.pitch + (this.dist - 17) * 0.004, 0.35, 1.43), cp = Math.cos(p), sp = Math.sin(p);
      this.camera.position.set(this.tx + Math.sin(this.yaw) * cp * this.dist, this.ty + sp * this.dist, this.tz + Math.cos(this.yaw) * cp * this.dist);
      this.camera.lookAt(this.tx, this.ty, this.tz);
    }
    pan(dx, dy) {
      const s = 0.63 * this.dist / window.innerHeight;
      const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw), fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      this.tx += -rx * dx * s + fx * dy * s * 1.25;
      this.tz += -rz * dx * s + fz * dy * s * 1.25;
    }
    zoom(f) { this.tdist = VE.clamp(this.tdist * f, 6.5, VE.N > 64 ? 58 : 42); }
    /* punt op het maaiveld (vlak y = ty) onder schermpositie (clientX, clientY); null als je boven de horizon wijst */
    groundAt(cx, cy, out, planeY) {
      const el = VE.view && VE.view.renderer.domElement; if (!el) return null;
      const r = el.getBoundingClientRect();
      _ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
      this.camera.updateMatrixWorld();
      _ray.setFromCamera(_ndc, this.camera);
      _plane.constant = -(planeY === undefined ? this.ty : planeY);
      return _ray.ray.intersectPlane(_plane, out) ? out : null;
    }
    /* slepen: het vastgepakte punt blijft onder de muis (camerahoek en draaiing veranderen niet) */
    dragTo(anchor, cx, cy) {
      this.update(0);
      if (!this.groundAt(cx, cy, _g, anchor.y)) return;          // zelfde hoogte als bij het vastpakken: geen drift over heuvels
      this.tx += anchor.x - _g.x; this.tz += anchor.z - _g.z;
      this.tx = VE.clamp(this.tx, 1, N - 1); this.tz = VE.clamp(this.tz, 1, N - 1);
      this.update(0);
    }
    rotate(a) { this.tyaw += a; }
    /* tilt up/down (radians, positive = more top-down), 20°–82° like the other Brakeco games */
    tilt(a) { this.pitch = VE.clamp(this.pitch + a, 0.42, 1.36); }
    focus(x, z) { this.tx = x; this.tz = z; }
  }
  VE.CameraCtl = CameraCtl;

  /* ================= UI ================= */
  class UI {
    constructor(view) {
      this.view = view;
      this.tool = null; // null | 'demolish' | building type
      this.cat = 'basic';
      this.sel = null;
      this.pointers = new Map();
      this.ray = new THREE.Raycaster();
      this.ndc = new THREE.Vector2();
      this.floaters = [];
      this.qOpen = !VE.isMobile;
      this.lastSig = {};
      this.makeHelpers();
      this.bindInput();
      this.bindHud();
      // meldingen uit de simulatie: alleen die van de eigen speler (de AI bouwt ook), tenzij voor iedereen (all)
      const mine = e => { const g = VE.game; return !g || (e && e.all) || g.cur === g.me; };
      VE.bus.on('toast', e => { if (mine(e)) this.toast(e.text, e.img); });
      VE.bus.on('float', e => this.floater(e));
      VE.bus.on('promote', e => { if (mine(e)) this.onPromote(e.rank); });
      VE.bus.on('territory', e => { if (mine(e)) this.toast('🗼 Your borders grow — new land to settle!'); });
      VE.bus.on('gameOver', e => this.onGameOver(e));
    }
    get game() { return VE.game; }

    /* ---------- 3D helpers: ghost, rings ---------- */
    makeHelpers() {
      const scene = this.view.scene;
      this.ghost = new THREE.Group(); this.ghost.visible = false; scene.add(this.ghost);
      this.ghostMat = new THREE.MeshBasicMaterial({ color: 0x7dff8a, transparent: true, opacity: 0.55, depthWrite: false });
      this.ghostMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.ghostMat); this.ghost.add(this.ghostMesh);
      const tileGeo = new THREE.PlaneGeometry(1, 1); tileGeo.rotateX(-Math.PI / 2);
      this.tileMark = new THREE.Mesh(tileGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }));
      this.tileMark.visible = false; scene.add(this.tileMark);
      this.rangeRing = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 72), new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.6, depthTest: false, side: THREE.DoubleSide }));
      this.rangeRing.rotation.x = -Math.PI / 2; this.rangeRing.visible = false; this.rangeRing.renderOrder = 5; scene.add(this.rangeRing);
      this.selRing = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.58, 40), new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide }));
      this.selRing.rotation.x = -Math.PI / 2; this.selRing.visible = false; this.selRing.renderOrder = 6; scene.add(this.selRing);
      // UI markers keep their exact colours, unaffected by the scene's tone mapping
      for (const m of [this.ghostMat, this.tileMark.material, this.rangeRing.material, this.selRing.material]) m.toneMapped = false;
    }
    setGhost(type) {
      if (!type || type === 'demolish') { this.ghost.visible = false; return; }
      this.ghostMesh.geometry = VE.buildModel(type, 1).geo;
      this.ghostType = type;
    }

    /* ---------- input ---------- */
    pick(cx, cy) {
      const g = this.game; if (!g) return null;
      const r = this.view.renderer.domElement.getBoundingClientRect();
      this.ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
      this.ray.setFromCamera(this.ndc, this.view.camera);
      const meshes = [];
      for (const b of g.buildings) if (b.alive && b.mesh) meshes.push(b.mesh);
      const hb = this.ray.intersectObjects(meshes, false)[0];
      const ht = this.ray.intersectObject(g.world.terrain, false)[0];
      let res = { b: null, i: -1, j: -1 };
      if (ht) { res.i = Math.floor(ht.point.x); res.j = Math.floor(ht.point.z); res.x = ht.point.x; res.z = ht.point.z; }
      const V = g._fenceV, hf = V ? this.ray.intersectObjects(V.meshes, false)[0] : null;      // hek: één gezamenlijk model (js/fence.js)
      if (hf && (!hb || hf.distance < hb.distance)) res.b = g.bmap[hf.object.userData.ids[hf.instanceId]] || null;
      else if (hb) res.b = hb.object.parent.userData.b;
      else if (ht && g.world.inb(res.i, res.j)) { const id = g.world.bld[res.j * N + res.i]; if (id) res.b = g.bmap[id]; }
      return res;
    }
    bindInput() {
      const el = this.view.renderer.domElement;
      el.addEventListener('contextmenu', e => e.preventDefault());
      // middle mouse: no browser auto-scroll / paste, it orbits the camera instead
      el.addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });
      el.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
      el.addEventListener('pointerdown', e => {
        if (!VE.playing) return;
        if (e.button === 1) e.preventDefault();
        el.setPointerCapture(e.pointerId);
        const pt = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, b: e.button, type: e.pointerType, drag: false, anchor: null };
        // linker- of rechterknop / één vinger: het punt op de grond onthouden waar je de wereld 'vastpakt'
        if (e.button === 0 || e.button === 2) { const a = new THREE.Vector3(); if (this.view.cam.groundAt(e.clientX, e.clientY, a)) pt.anchor = a; }
        // soldaten: kader trekken (shift-slepen of de knop 'Drag to select') i.p.v. de kaart verschuiven
        if (e.button === 0 && this.boxWanted && this.boxWanted(e)) pt.box = true;
        this.pointers.set(e.pointerId, pt);
        this.moved = 0;
        // tweede vinger erbij: het gebaar begint hier (afstand, hoek, midden), niet pas bij de eerste beweging
        if (this.pointers.size === 2) {
          const [a, b] = [...this.pointers.values()];
          this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        } else if (this.pointers.size > 2) this.pinch = null;
      });
      el.addEventListener('pointermove', e => {
        if (!VE.playing) return;
        const p = this.pointers.get(e.pointerId);
        if (!p) { if (e.pointerType === 'mouse') this.hover(e.clientX, e.clientY); return; }
        const dx = e.clientX - p.x, dy = e.clientY - p.y;
        p.x = e.clientX; p.y = e.clientY;
        if (this.pointers.size === 2) {
          const [a, b] = [...this.pointers.values()];
          const d = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
          if (this.pinch) {
            this.view.cam.zoom(this.pinch.d / Math.max(10, d));
            let da = ang - this.pinch.a; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
            // twee vingers draaien: de kaart draait mee met de vingers (zelfde richting als op een echte kaart)
            this.view.cam.rotate(da);
            // twee vingers samen omhoog of omlaag vegen: kantelen (omhoog = meer naar de horizon, omlaag = meer van bovenaf),
            // net als de middelste muisknop. Eén vinger verschuift de kaart.
            this.view.cam.tilt((my - this.pinch.my) * 0.006);
          }
          this.pinch = { d: d, a: ang, mx: mx, my: my };
          for (const q of this.pointers.values()) { q.drag = true; q.anchor = null; }   // na knijpen geen tik of sprong
          this.moved += 99;
          return;
        }
        this.moved += Math.abs(dx) + Math.abs(dy);
        if (p.box && this.pointers.size === 1) { this.boxMove(p); return; }
        if (p.b === 1) { this.view.cam.rotate(-dx * 0.008); this.view.cam.tilt(dy * 0.006); return; } // middle drag: orbit + tilt
        // linker- en rechterknop / één vinger: verschuiven, pas na een kleine drempel (klikken blijft klikken;
        // rechts klikken zonder slepen zet het gereedschap uit)
        if (!p.drag && Math.hypot(p.x - p.sx, p.y - p.sy) > (e.pointerType === 'mouse' ? 6 : 10)) { p.drag = true; this.ghost.visible = false; }
        if (p.drag) {
          if (p.anchor) this.view.cam.dragTo(p.anchor, e.clientX, e.clientY); else this.view.cam.pan(dx, dy);
          return;
        }
        if (e.pointerType === 'mouse') this.hover(e.clientX, e.clientY);
      });
      const up = e => {
        const p = this.pointers.get(e.pointerId);
        if (!p) return;
        this.pointers.delete(e.pointerId);
        if (this.pointers.size === 0) {
          if (p.box && this.moved >= 9) { this.boxEnd(p, e); this.pinch = null; return; }
          if (p.box) this.boxCancel();
          if (!p.drag && this.moved < 9 && p.b === 0) this.tap(e.clientX, e.clientY, p.type, e);
          if (p.drag && p.type === 'mouse') this.hover(e.clientX, e.clientY);
          // rechtsklik: soldaten geselecteerd → daarheen sturen; anders het gereedschap uitzetten
          if (this.moved < 9 && p.b === 2) { if (this.army && this.army.size && !this.tool) this.orderArmyAt(e.clientX, e.clientY); else this.setTool(null); }
          this.pinch = null;
        } else this.pinch = null;
      };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('wheel', e => { e.preventDefault(); if (VE.playing) this.view.cam.zoom(e.deltaY > 0 ? 1.12 : 0.89); }, { passive: false });
      window.addEventListener('keydown', e => {
        if (!VE.playing || e.target.tagName === 'INPUT') return;
        const c = this.view.cam, k = e.key.toLowerCase();
        if (k === 'escape') { if (!$('modal').classList.contains('hidden')) { if (!this.modalLocked) this.closeModal(); } else if (this.tool) this.setTool(null); else if (this.army && this.army.size) this.clearArmy(); else this.select(null); }
        else if (k === 'q') c.rotate(-Math.PI / 4);
        else if (k === 'e') c.rotate(Math.PI / 4);
        else if (k === '+' || k === '=') c.zoom(0.85);
        else if (k === '-') c.zoom(1.18);
        else if (k === 'pageup') { c.tilt(0.15); e.preventDefault(); }
        else if (k === 'pagedown') { c.tilt(-0.15); e.preventDefault(); }
        else if (k === 'x') this.setTool(this.tool === 'demolish' ? null : 'demolish');
        else if (k === ' ') { this.cycleSpeed(); e.preventDefault(); }
        else this.keys[k] = true;
      });
      window.addEventListener('keyup', e => { this.keys[e.key.toLowerCase()] = false; });
      this.keys = {};
    }
    keyPan(dt) {
      const k = this.keys, s = 500 * dt;
      let dx = 0, dy = 0;
      if (k.a || k.arrowleft) dx += s; if (k.d || k.arrowright) dx -= s;
      if (k.w || k.arrowup) dy += s; if (k.s || k.arrowdown) dy -= s;
      if (dx || dy) this.view.cam.pan(dx, dy);
    }
    hover(cx, cy) {
      const g = this.game; if (!g) return;
      const p = this.pick(cx, cy);
      this.hoverP = p;
      this.updateGhost(p);
    }
    updateGhost(p) {
      const g = this.game, w = g.world;
      this.ghost.visible = false; this.tileMark.visible = false;
      if (!this.selRangeShown) this.rangeRing.visible = false;
      if (!p || p.i < 0 || !w.inb(p.i, p.j)) return;
      if (this.tool === 'demolish') {
        this.tileMark.visible = true;
        this.tileMark.position.set(p.i + 0.5, w.tileH(p.i, p.j) + 0.08, p.j + 0.5);
        const ok = !!p.b && !p.b.def.fixed;
        this.tileMark.material.color.setHex(ok ? 0xff6a5a : 0x9a9a9a);
        return;
      }
      if (this.tool === 'fence') { this.fenceGhost(p.i, p.j); return; }
      if (this.tool && VE.DEFS[this.tool]) {
        const def = VE.DEFS[this.tool], size = def.size || 1;
        const i = size > 1 ? Math.round(p.x - 1) : p.i, j = size > 1 ? Math.round(p.z - 1) : p.j;
        const chk = g.canPlace(this.tool, i, j), ok = chk.ok;
        this.ghost.visible = true;
        this.placeHint(chk);
        let sum = 0; for (let z = j; z <= j + size; z++) for (let x = i; x <= i + size; x++) if (w.inb(Math.min(x, N - 1), Math.min(z, N - 1))) sum += w.vh(Math.min(x, N), Math.min(z, N));
        this.ghost.position.set(i + size / 2, sum / ((size + 1) * (size + 1)) + 0.02, j + size / 2);
        this.ghost.rotation.y = 0; this.ghost.scale.x = 1;
        if (def.gate) { const a = VE.gateAngle(g, i, j); this.ghost.rotation.y = a.rot; this.ghost.scale.x = a.long ? 1.414 : 1; }      // poort in de lijn van het hek
        this.ghostMat.color.setHex(ok ? 0x7dff8a : 0xff6a5a);
        this.ghostAt = { i: i, j: j, ok: ok };
        if (def.radius) this.showRange(i + size / 2, j + size / 2, def.radius);
      }
    }
    /* uitleg onder de werkbalk: groen = hier kan het (met reden), rood = waarom niet */
    placeHint(chk) {
      const el = $('toolHintWhy'); if (!el) return;
      const t = chk.why || (chk.ok ? 'Good spot' : '');
      if (el.textContent !== t) el.textContent = t;
      el.className = chk.ok ? 'ok' : 'bad';
    }
    showRange(x, z, r) {
      this.rangeRing.visible = true;
      this.rangeRing.scale.set(r, r, r);
      this.rangeRing.position.set(x, this.game.world.heightAt(x, z) + 0.15, z);
    }
    tap(cx, cy, ptype, ev) {
      const g = this.game; if (!g) return;
      const p = this.pick(cx, cy); if (!p) return;
      const w = g.world;
      if (this.tool === 'demolish') {
        if (p.b && p.b.def.fence && p.b.owner === g.me) { g.issue({ type: 'demolish', buildingId: p.b.id }, () => this.refreshHud(true)); return; }   // hek: meteen, zonder vraag per stuk
        if (p.b && !p.b.def.fixed) this.confirmDemolish(p.b);
        return;
      }
      if (this.tool === 'fence') { this.tapFence(p, ptype); return; }
      if (this.tool && VE.DEFS[this.tool]) {
        this.updateGhost(p);
        const ga = this.ghostAt; if (!ga) return;
        if (ptype !== 'mouse' && (!this.pending || this.pending.i !== ga.i || this.pending.j !== ga.j)) {
          this.pending = { i: ga.i, j: ga.j };
          if (!ga.ok) this.toast(g.canPlace(this.tool, ga.i, ga.j).why); else this.toast('Tap again to build here');
          return;
        }
        this.pending = null;
        const chk = g.canPlace(this.tool, ga.i, ga.j);
        if (!chk.ok) { this.toast(chk.why); VE.audio.play('error'); return; }
        // commando (js/commands.js); Storehouse: de gekozen goederen gaan mee
        const pa = VE.DEFS[this.tool].depot ? this.placeAcceptMap() : null;
        g.issue({ type: 'build', buildingType: this.tool, i: ga.i, j: ga.j, accept: pa ? VE.RES_ORDER.filter(r => pa[r]) : undefined }, res => {
          if (!res.ok) { this.toast(res.why); VE.audio.play('error'); return; }
          const b = g.bmap[res.buildingId];
          VE.audio.play('place', b.cx, b.cz);
          VE.bus.emit('dust', { x: b.cx, y: b.y, z: b.cz, n: 6 });
          this.refreshHud(true);
        });
        if (this.tool !== 'house') this.setTool(null);
        this.updateGhost(p);
        this.refreshHud(true);
        return;
      }
      if (this.tapArmy && this.tapArmy(cx, cy, p, ptype, ev)) return;         // soldaat kiezen of een bevel geven
      this.select(p.b || null);
    }

    /* ---------- hek plaatsen ----------
       Tik (of klik) het begin aan, daarna het eind: de stukken ertussen komen er vanzelf bij, en het eind is meteen het begin van
       het volgende stuk. Op een touchscreen laat de eerste tik op het eind de lijn zien en bouwt de tweede tik. Slepen blijft de
       kaart verschuiven. */
    fenceShow(tiles) {
      const g = this.game, w = g && g.world;
      if (!tiles || !tiles.length) { if (this.fenceMk) this.fenceMk.forEach(m => { m.visible = false; }); return null; }
      if (!this.fenceMk) {
        const pl = new THREE.PlaneGeometry(0.92, 0.92); pl.rotateX(-Math.PI / 2); const po = new THREE.BoxGeometry(0.13, 0.42, 0.13); po.translate(0, 0.21, 0);
        this.fenceMk = [pl, po].map((geo, n) => {
          const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: n ? 0.75 : 0.4, depthWrite: false, toneMapped: false }), VE.FENCE_MAX);
          m.frustumCulled = false; m.renderOrder = 4; this.view.scene.add(m); return m;
        });
      }
      const M = new THREE.Matrix4(), good = new THREE.Color(0x7dff8a), bad = new THREE.Color(0xff6a5a), have = new THREE.Color(0xffe08a);
      let ok = 0, own = 0, why = '';
      tiles.forEach((k, n) => {
        const i = k % N, j = (k / N) | 0, c = g.canPlace('fence', i, j), mine = this.ownFence(k);
        const shut = !c.ok && !mine && !w.walkable(k) && !w.bld[k];              // rots of water: daar komt toch niemand langs, dus geen gat
        if (c.ok) ok++; else if (mine) own++; else if (!shut || tiles.length === 1) why = c.why;
        M.makeTranslation(i + 0.5, Math.max(w.tileH(i, j), w.heightAt(i + 0.5, j + 0.5)) + 0.06, j + 0.5);
        for (const m of this.fenceMk) { m.setMatrixAt(n, M); m.setColorAt(n, c.ok ? good : mine || shut ? have : bad); }
      });
      for (const m of this.fenceMk) { m.count = tiles.length; m.visible = true; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
      return { ok: ok, own: own, why: why };
    }
    ownFence(k) { const w = this.game.world; return w.fmap[k] !== 0 && (w.fmap[k] & 15) === this.game.me + 1; }
    fenceGhost(i, j) {
      const f = this.fenceFrom, tiles = f ? VE.fenceLine(f.i, f.j, i, j) : [j * N + i], r = this.fenceShow(tiles);
      const n = r.ok * VE.DEFS.fence.cost.plank, have = this.game.avail('plank');
      if (!r.ok) this.placeHint({ ok: r.own > 0 && !r.why, why: r.own && !r.why ? 'Continue from this palisade' : r.why || 'No room for a palisade here' });
      else this.placeHint({ ok: true, why: f ? n + (n === 1 ? ' plank' : ' planks') + (have < n ? ' (you have ' + have + ')' : '') + (r.why ? ' · gaps: ' + r.why.toLowerCase() : '') : 'Good spot' });
      return { tiles: tiles, ok: r.ok, own: r.own, why: r.why };
    }
    tapFence(p, ptype) {
      const g = this.game; if (p.i < 0 || !g.world.inb(p.i, p.j)) return;
      const f = this.fenceFrom, r = this.fenceGhost(p.i, p.j), verb = VE.isMobile ? 'Tap' : 'Click', say = t => { $('toolHintText').textContent = t; };
      if (!f) {
        if (!r.ok && !r.own) { this.toast(r.why || 'No room for a palisade here'); VE.audio.play('error'); return; }
        this.fenceFrom = { i: p.i, j: p.j }; this.pending = null; VE.audio.play('click');
        say(verb + ' where the palisade ends');
        return;
      }
      if (ptype !== 'mouse' && (!this.pending || this.pending.i !== p.i || this.pending.j !== p.j)) { this.pending = { i: p.i, j: p.j }; say('Tap again to build'); return; }
      this.pending = null;
      if (!r.ok) {
        if (r.own && !r.why) { this.fenceFrom = { i: p.i, j: p.j }; return; }
        this.toast(r.why || 'No room for a palisade here'); VE.audio.play('error'); return;
      }
      g.issue({ type: 'buildFence', tiles: r.tiles }, res => {
        if (!res.ok) { this.toast(res.why); VE.audio.play('error'); return; }
        VE.audio.play('place', p.i + 0.5, p.j + 0.5); this.refreshHud(true); VE.save();
      });
      const e = r.tiles[r.tiles.length - 1]; this.fenceFrom = { i: e % N, j: (e / N) | 0 };          // doorbouwen vanaf hier
      say(verb + ' the next corner, or ✕ to stop'); this.fenceGhost(this.fenceFrom.i, this.fenceFrom.j);
    }

    /* ---------- tools & build bar ---------- */
    setTool(t) {
      this.tool = t; this.pending = null; this.fenceFrom = null; this.fenceShow(null);
      this.setGhost(t);
      this.ghost.visible = false; this.tileMark.visible = false;
      if (!this.selRangeShown) this.rangeRing.visible = false;
      if (t) { this.select(null); if (this.clearArmy) this.clearArmy(); }
      document.querySelectorAll('.tool').forEach(b => b.classList.toggle('on', b.dataset.tool === (t || 'select')));
      document.querySelectorAll('.card').forEach(c => c.classList.toggle('on', c.dataset.b === t));
      const hint = $('toolHint');
      if (!$('toolHintWhy')) { const w = document.createElement('span'); w.id = 'toolHintWhy'; hint.insertBefore(w, $('toolCancel')); }
      $('toolHintWhy').textContent = '';
      // mijn plaatsen: de passende ertsaders lichten op
      if (VE.Mining) VE.Mining.highlight(this.game, t && VE.DEFS[t] && VE.DEFS[t].ore ? VE.DEFS[t].ore : 0);
      if (t) {
        hint.classList.remove('hidden');
        $('toolHintText').textContent = t === 'fence' ? (VE.isMobile ? 'Tap' : 'Click') + ' where the palisade starts' : t === 'demolish' ? 'Tap a building to remove it' : (VE.isMobile ? 'Tap a spot, then tap again to build ' : 'Click to place ') + VE.DEFS[t].name;
      } else hint.classList.add('hidden');
      if (this.hoverP) this.updateGhost(this.hoverP);
    }
    renderBuildBar() {
      const g = this.game;
      let tabs = '';
      for (const c of VE.CATS) tabs += '<button class="tab ' + (c.id === this.cat ? 'on' : '') + '" data-cat="' + c.id + '">' + c.name + '</button>';
      $('tabs').innerHTML = tabs;
      let cards = '';
      // volgorde op de balk: de Sawmill direct naast de Woodcutter (VE.DEFS zelf houdt zijn volgorde)
      const keys = Object.keys(VE.DEFS).filter(k => k !== 'sawmill'); keys.splice(keys.indexOf('woodcutter') + 1, 0, 'sawmill');
      for (const k of keys) {
        const d = VE.DEFS[k];
        if (d.cat !== this.cat || d.buildable === false) continue;
        const un = g.unlocked(k);
        const cost = Object.assign({}, d.cost || {}); if (d.gold) cost.gold = d.gold;
        cards += '<button class="card ' + (un ? '' : 'locked ') + (this.tool === k ? 'on' : '') + '" data-b="' + k + '">' +
          '<span class="c-count"></span><div class="c-icon">' + VE.buildingIcon(d) + '</div><div class="c-name">' + d.name + '</div>' +
          (un ? '<div class="c-cost">' + costHtml(cost, g) + '</div>' : '<div class="c-lock">🔒 ' + VE.RANKS[d.rank].name + '</div>') + '</button>';
      }
      // Mining: schakelaar voor de mijnbouw-informatielaag (welk erts ligt waar onder de berg)
      if (this.cat === 'metal') cards = '<button class="card survey ' + (this.survey ? 'on' : '') + '" data-survey="1" title="Show which ore lies below the mountains you have explored">' +
        '<div class="c-icon">🔍</div><div class="c-name">Survey</div><div class="c-cost"><span class="cost">' + (this.survey ? 'on' : 'off') + '</span></div></button>' + cards;
      $('cards').innerHTML = cards;
      // breedte van de balk: het vollste tabblad past, en de balk verspringt niet bij het wisselen (style.css)
      const n = {}; for (const k in VE.DEFS) if (VE.DEFS[k].buildable !== false) n[VE.DEFS[k].cat] = (n[VE.DEFS[k].cat] || (VE.DEFS[k].cat === 'metal' ? 1 : 0)) + 1;
      $('buildBar').style.setProperty('--cards', Math.max(...Object.values(n)));
      this.lastSig.barStruct = g.rank + '|' + this.cat;
      this.buildCounts();
    }
    /* hoeveel je van elk gebouw hebt staan (afgebouwd), als cijfer op de kaart */
    buildCounts() {
      const n = {}, g = this.game;
      for (const b of g.buildings) if (b.alive && b.built && b.owner === g.me) n[b.type] = (n[b.type] || 0) + 1;
      document.querySelectorAll('#cards .card[data-b]').forEach(c => {
        const el = c.querySelector('.c-count'), v = n[c.dataset.b] || 0, t = String(v); if (!el || el.textContent === t) return;
        el.textContent = t; el.classList.toggle('none', !v); el.title = v + ' built';
      });
    }
    updateBuildBar() {
      const g = this.game;
      document.querySelectorAll('#cards .card').forEach(c => {
        const k = c.dataset.b, d = VE.DEFS[k];
        if (!d) return;                                           // Survey-knop e.d.: geen bouwkosten
        c.classList.toggle('on', this.tool === k);
        if (c.classList.contains('locked')) return;
        const cost = Object.assign({}, d.cost || {}); if (d.gold) cost.gold = d.gold;
        const spans = c.querySelectorAll('.c-cost .cost');
        let n = 0;
        for (const r in cost) {
          const have = r === 'gold' ? g.gold : g.avail(r);
          if (spans[n]) spans[n].classList.toggle('short', have < cost[r]);
          n++;
        }
      });
    }
    bindHud() {
      $('tabs').addEventListener('click', e => { const t = e.target.closest('.tab'); if (!t) return; this.cat = t.dataset.cat; VE.audio.play('click'); this.renderBuildBar(); });
      $('cards').addEventListener('click', e => {
        const c = e.target.closest('.card'); if (!c) return;
        if (c.dataset.survey) {
          this.survey = !this.survey; VE.audio.play('click');
          if (VE.Mining) VE.Mining.highlight(this.game, 0);
          this.renderBuildBar();
          if (this.survey) this.toast('🔍 Survey: coloured stripes show the ore below explored mountains');
          return;
        }
        const k = c.dataset.b, g = this.game;
        if (!g.unlocked(k)) { this.toast('🔒 Unlocks at rank ' + VE.RANKS[VE.DEFS[k].rank].name); VE.audio.play('error'); return; }
        VE.audio.play('click');
        this.setTool(this.tool === k ? null : k);
        this.showInfoDef(k);
      });
      document.querySelectorAll('.tool').forEach(b => b.addEventListener('click', () => {
        VE.audio.play('click');
        const t = b.dataset.tool;
        if (t === 'speed') { this.cycleSpeed(); return; }
        this.setTool(t === 'select' || this.tool === t ? null : t);
      }));
      $('toolCancel').addEventListener('click', () => this.setTool(null));
      $('btnQuests').addEventListener('click', () => { this.qOpen = !this.qOpen; VE.audio.play('click'); this.renderQuests(true); });
      $('btnUpgrades').addEventListener('click', () => this.openUpgrades());
      $('btnTrade').addEventListener('click', () => this.openTrade());
      $('foodBtn').addEventListener('click', () => this.openFood());
      $('btnMenu').addEventListener('click', () => this.openMenu());
      $('btnSound').addEventListener('click', () => {
        const on = !(VE.audio.sfxOn || VE.audio.musicOn);
        VE.audio.setSfx(on); VE.audio.setMusic(on); VE.saveSettings();
        this.syncSoundBtn(); VE.audio.play('click');
      });
      $('questPanel').addEventListener('click', e => this.onAct(e));
      $('infoPanel').addEventListener('click', e => this.onAct(e));
      $('modal').addEventListener('click', e => { if (e.target.id === 'modal') { if (!this.modalLocked) this.closeModal(); } else this.onAct(e); });
      $('tipBar').addEventListener('click', e => this.onAct(e));
      $('infoPanel').addEventListener('change', e => this.onAct(e));
    }
    syncSoundBtn() { $('btnSound').textContent = (VE.audio.sfxOn || VE.audio.musicOn) ? '🔊' : '🔇'; }
    cycleSpeed() {
      const g = this.game, sp = g.speed >= 3 ? 1 : g.speed + 1;
      g.issue({ type: 'setSpeed', speed: sp }, () => { $('speedBtn').innerHTML = '⏩<small>' + g.speed + '×</small>'; });
    }
    onAct(e) {
      const el = e.target.closest('[data-act]'); if (!el) return;
      if (e.type === 'click' && el.tagName === 'SELECT') return;
      const g = this.game, a = el.dataset.act, arg = el.dataset.arg;
      VE.audio.play('click');
      switch (a) {
        case 'close': this.select(null); this.hideInfo(); break;
        case 'qtoggle': this.qOpen = !this.qOpen; this.renderQuests(true); break;
        // alles wat de spelstatus verandert gaat als commando (js/commands.js); de interface leest alleen
        case 'claim': g.issue({ type: 'claimQuest', questId: arg }, r => { if (r.ok) { this.toast('🎁 Reward collected!'); VE.save(); } this.renderQuests(true); this.refreshHud(true); }); break;
        case 'promote': g.issue({ type: 'promote' }, r => { if (r.ok) { this.renderQuests(true); this.renderBuildBar(); VE.save(); } }); break;
        case 'upgrade': if (this.sel) { const b = this.sel; g.issue({ type: 'upgrade', buildingId: b.id }, r => { if (r.ok) { if (b.up) this.toast('🏗️ Upgrade started: carriers bring the materials, then a builder arrives'); VE.save(); } this.renderInfo(true); }); } break;
        // hek of poort naar steen: één stuk, of het hele aaneengesloten stuk in één keer
        case 'toStone': if (this.sel) { const b = this.sel; g.issue({ type: 'upgradeFence', buildingId: b.id, all: arg === 'all' }, r => { if (r.ok) { this.toast('🧱 ' + (r.pieces > 1 ? r.pieces + ' pieces are' : 'This piece is') + ' being rebuilt in stone: carriers bring the stone, then a builder arrives'); this.refreshHud(true); VE.save(); } else this.toast(r.why); this.renderInfo(true); }); } break;
        case 'cancelStone': if (this.sel) g.issue({ type: 'cancelUpgrade', buildingId: this.sel.id, all: true }, r => { if (r.ok) { this.toast('Rebuilding stopped: delivered stone returned'); VE.save(); } this.renderInfo(true); }); break;
        case 'cancelUpg': if (this.sel) g.issue({ type: 'cancelUpgrade', buildingId: this.sel.id }, r => { if (r.ok) { this.toast('Upgrade cancelled: materials and gold returned'); VE.save(); } this.renderInfo(true); }); break;
        case 'prio': if (this.sel) { const b = this.sel; g.issue({ type: 'setPriority', buildingId: b.id, on: !b.prio }, r => { if (r.ok) { this.toast(b.prio ? '◆ Priority on: carriers and builders come here first' : 'Priority off'); VE.save(); } this.renderInfo(true); }); } break;
        case 'demolish': if (this.sel && this.sel.def.fence) { g.issue({ type: 'demolish', buildingId: this.sel.id }); this.select(null); } else if (this.sel) this.confirmDemolish(this.sel); break;
        case 'toGate': if (this.sel) { const b = this.sel; g.issue({ type: 'build', buildingType: 'gate', i: b.i, j: b.j }, r => { if (r.ok) { this.select(g.bmap[r.buildingId]); VE.audio.play('place'); } else this.toast(r.why); }); } break;
        case 'doDemolish': g.issue({ type: 'demolish', buildingId: +arg }); this.closeModal(); this.select(null); break;
        case 'sell': if (this.sel) g.issue({ type: 'setMarketTrade', buildingId: this.sel.id, res: arg }, () => this.renderInfo(true)); break;
        case 'accept': if (this.sel) g.issue({ type: 'setAccept', buildingId: this.sel.id, res: arg }, () => this.renderInfo(true)); break;
        case 'acceptAll': if (this.sel) g.issue({ type: 'setAccept', buildingId: this.sel.id, res: '*', on: arg === '1' }, () => this.renderInfo(true)); break;
        case 'paccept': { const m = this.placeAcceptMap(); m[arg] = !m[arg]; if (this.tool) this.showInfoDef(this.tool); break; }
        case 'pacceptAll': { const m = this.placeAcceptMap(); for (const r of VE.RES_ORDER) m[r] = arg === '1'; if (this.tool) this.showInfoDef(this.tool); break; }
        case 'recipe': if (this.sel) { const b = this.sel; if (b.recipe === arg) break; g.issue({ type: 'setRecipe', buildingId: b.id, recipe: arg }, r => { if (r.ok) { const d = b.def; this.toast(d.icon + ' The ' + d.name.toLowerCase() + ' now makes ' + d.recipes[arg].name.toLowerCase()); VE.save(); } this.renderInfo(true); }); } break;
        case 'keep': if (this.sel && e.type === 'change') g.issue({ type: 'setMarketTrade', buildingId: this.sel.id, keep: +el.value }); break;
        case 'feed': if (this.sel) g.issue({ type: 'setMarketTrade', buildingId: this.sel.id, feed: this.sel.feed === false }, () => { this.renderInfo(true); VE.save(); }); break;
        case 'over': if (this.sel) g.issue({ type: 'setMarketTrade', buildingId: this.sel.id, over: this.sel.over === false }, () => { this.renderInfo(true); VE.save(); }); break;
        case 'goto': if (this.sel) this.view.cam.focus(this.sel.cx, this.sel.cz); break;
        case 'buyUpg': g.issue({ type: 'buyUpgrade', upgradeId: arg }, r => { if (r.ok) { VE.audio.play('coin'); this.toast('🔨 Upgrade purchased!'); VE.save(); } this.openUpgrades(); }); break;
        case 'trade': g.issue({ type: 'trade', res: arg, n: +el.dataset.n }, r => { VE.audio.play(r.ok ? 'coin' : 'error'); if (!r.ok) this.toast(r.why); this.openTrade(); }); break;
        case 'closeModal': this.closeModal(); break;
        case 'chooseVillage': VE.paused = false; this.closeModal(); if (VE.playing) VE.sdk.gameplayStart(); VE.store.choose(arg); break;
        case 'endToMenu': if (this._adOn) break; this._won = false; this.closeModal(); this._over = false; if (g.isFallen && g.isFallen()) VE.toMenu(); else if (VE.endToMenu) VE.endToMenu(); break;   // gevallen: het spel blijft bewaard
        case 'watchAd': this.watchAd(); break;
        case 'tipBuild': this.tipBuild(arg); break;
        case 'tipPrio': g.issue({ type: 'setPriority', buildingId: +arg, on: true }, r => { if (r.ok) { this.toast('◆ Priority on: carriers and builders come here first'); VE.save(); } this.tipT = 0; }); break;
        case 'tipClose': this._tipOff = g.time + 90; this.tipT = 0; $('tipBar').classList.add('hidden'); break;
        case 'save': VE.save(); this.toast('💾 Game saved'); this.closeModal(); break;
        case 'music': VE.audio.setMusic(!VE.audio.musicOn); VE.saveSettings(); this.syncSoundBtn(); this.openMenu(); break;
        case 'sfx': VE.audio.setSfx(!VE.audio.sfxOn); VE.saveSettings(); this.syncSoundBtn(); this.openMenu(); break;
        case 'help': this.openHelp(); break;
        case 'production': this.openProduction(); break;
        case 'mainmenu': this.closeModal(); VE.toMenu(); break;
        case 'newgame': this.confirmNew(); break;
        case 'doNew': this.closeModal(); VE.newGame(); break;
        default: if (this.onArmyAct) this.onArmyAct(a, arg, el, e);              // kazerne en soldaten (js/army-ui.js)
      }
    }

    /* vinkjes 'welke goederen bewaren' van een Storehouse; act = data-act voor één goed, allAct voor alles/niets */
    acceptHtml(acc, store, act, allAct) {
      const g = this.game;
      let h = '<div class="ip-sub">Store these goods:</div><div class="sellgrid accept">';
      for (const r of VE.RES_ORDER) if (VE.resVisible(g, r)) h += '<button class="sell ' + (acc[r] ? 'on' : '') + '" data-act="' + act + '" data-arg="' + r + '" title="' + esc(VE.RES[r].name) + '">' + VE.icon(r, 16) + '<small>' + ((store && store[r]) || 0) + '</small></button>';
      return h + '</div><div class="ip-row"><button class="btn small" data-act="' + allAct + '" data-arg="1">All</button><button class="btn small" data-act="' + allAct + '" data-arg="0">None</button></div>';
    }
    /* keuze bij het plaatsen (onthouden voor het volgende Storehouse in dit spel) */
    placeAcceptMap() {
      if (!this.placeAccept) { this.placeAccept = {}; for (const r of VE.RES_ORDER) this.placeAccept[r] = VE.DEFAULT_ACCEPT.indexOf(r) >= 0; }
      return this.placeAccept;
    }

    /* ---------- selection & info panel ---------- */
    select(b) {
      // gebouw van een tegenstander: alleen zeggen van wie het is (bedienen kan alleen de eigenaar)
      if (b && b.owner !== this.game.me) {
        const p = this.game.players[b.owner];
        this.toast((p ? p.name : 'Someone') + ': ' + b.def.name + (b.hp !== undefined ? ' (' + Math.max(0, Math.round(b.hp)) + ' hp)' : ''));
        b = null;
      }
      this.sel = b;
      this.selRangeShown = false;
      if (b) {
        this.selRing.visible = true;
        const r = b.size > 1 ? 1.25 : 0.62;
        this.selRing.scale.set(r / 0.58, r / 0.58, 1);
        this.selRing.position.set(b.cx, b.y + 0.06, b.cz);
        if (b.def.radius) { this.showRange(b.cx, b.cz, b.def.radius); this.selRangeShown = true; }
        else this.rangeRing.visible = false;
        this.renderInfo(true);
        VE.audio.play('open');
      } else { this.selRing.visible = false; this.rangeRing.visible = false; this.hideInfo(); }
    }
    hideInfo() { $('infoPanel').classList.add('hidden'); this.infoDef = null; }
    showInfoDef(k) {
      if (!this.tool) { this.hideInfo(); return; }
      const d = VE.DEFS[k], g = this.game;
      let h = '<div class="ip-head"><span class="ip-icon">' + VE.buildingIcon(d) + '</span><div class="ip-tt"><div class="ip-title">' + d.name + '</div><div class="ip-status">Choose a spot to build</div></div><button class="x" data-act="close">✕</button></div>';
      h += '<div class="ip-desc">' + d.desc + '</div>';
      h += this.chainHtml(d);
      const cost = Object.assign({}, d.cost || {}); if (d.gold) cost.gold = d.gold;
      h += '<div class="ip-row"><b>Cost</b> ' + costHtml(cost, g) + '</div>';
      if (d.depot) h += this.acceptHtml(this.placeAcceptMap(), null, 'paccept', 'pacceptAll');
      $('infoPanel').innerHTML = h; $('infoPanel').classList.remove('hidden');
      this.infoDef = k;
    }
    chainHtml(d, b) {
      if (d.recipes) d = (b ? this.game.rcp(b) : d.recipes[d.recipe]);
      if (d.inp) {
        let a = ''; for (const r in d.inp) a += VE.icon(r, 18) + (d.inp[r] > 1 ? d.inp[r] : '');
        let b = ''; if (d.out) for (const r in d.out) b += VE.icon(r, 18) + (d.out[r] > 1 ? '×' + d.out[r] : ''); if (d.outGold) b += VE.icon('gold', 18) + d.outGold;
        return '<div class="chain">' + a + '<span class="arr">➜</span>' + b + '</div>';
      }
      if (d.out && typeof d.out === 'string') return '<div class="chain">' + (d.gather === 'tree' ? '🌳' : d.gather === 'rock' ? '🪨' : d.gather === 'fish' ? '🌊' : d.gather === 'ore' ? '⛰️' : d.gather === 'hunt' ? '🐇🦌🐗' : '🌱') + '<span class="arr">➜</span>' + VE.icon(d.out, 18) + '</div>';
      return '';
    }
    renderInfo(force) {
      const b = this.sel, g = this.game, el = $('infoPanel');
      if (!b) return;
      if (!b.alive) { this.select(null); return; }
      const d = b.def, stone = d.stone && b.level > 1;
      let h = '<div class="ip-head"><span class="ip-icon">' + VE.buildingIcon(stone ? d.stone : d) + '</span><div class="ip-tt"><div class="ip-title">' + VE.buildingName(b) +
        (d.cost && !d.fence ? ' <span class="lvl">' + '★'.repeat(b.level) + '<i>' + '★'.repeat(3 - b.level) + '</i></span>' : '') + '</div>';
      let status = !b.built ? (b.prio ? 'Under construction · priority' : 'Under construction') : b.status || (d.pile ? 'Starting supplies: ' + g.storeTotal(b) + ' goods left' : d.depot ? 'Storing ' + g.storeTotal(b) + ' of ' + g.storeCap(b) + ' goods' : d.housing ? 'Home sweet home' : d.territory ? 'Guarding the border' : '');
      h += '<div class="ip-status">' + esc(status) + '</div></div><button class="x" data-act="close">✕</button></div>';
      if (!b.built) {
        const pct = Math.round(100 * b.used / Math.max(1, b.total));
        h += '<div class="bar"><i style="width:' + pct + '%"></i><span>' + pct + '%</span></div><div class="ip-row"><b>Materials</b>';
        for (const r in d.cost) h += '<span class="cost ' + ((b.delivered[r] || 0) >= d.cost[r] ? 'ok' : '') + '">' + VE.icon(r, 15) + (b.delivered[r] || 0) + '/' + d.cost[r] + '</span>';
        h += '</div>';
        let need = false; for (const r in d.cost) if ((b.delivered[r] || 0) + (b.incoming[r] || 0) < d.cost[r] && g.avail(r) <= 0) need = true;
        if (need) h += '<div class="warn">Not enough materials in storage — keep producing!</div>';
        h += '<div class="ip-desc small">' + (b.builder ? '🔨 A builder is at work.' : 'Carriers bring materials, then a builder arrives.') + '</div>';
        if (b.owner === g.me) h += '<div class="ip-row"><b>Priority</b> <button class="btn small prio ' + (b.prio ? 'good on' : '') + '" data-act="prio">' + (b.prio ? '◆ On' : 'Off') + '</button></div>' +
          '<div class="ip-desc small">' + (b.prio ? 'Carriers and builders come here first.' : 'Turn on to have carriers and builders come here first.') + '</div>';
        if (d.depot) h += this.acceptHtml(b.accept, null, 'accept', 'acceptAll') + '<div class="ip-desc small">Carriers start bringing these goods as soon as the Storehouse is ready.</div>';
      } else {
        if (b.up) {
          // upgrade als bouwplaats: voortgang en materialen, net als bij nieuwbouw
          const u = b.up, pct = Math.round(100 * u.used / Math.max(1, u.total));
          h += '<div class="ip-sub">🏗️ ' + (d.fence ? 'Rebuilding in stone' : 'Upgrading to level ' + u.lvl) + '</div><div class="bar up"><i style="width:' + pct + '%"></i><span>' + pct + '%</span></div><div class="ip-row"><b>Materials</b>';
          for (const r in u.cost) h += '<span class="cost ' + ((u.delivered[r] || 0) >= u.cost[r] ? 'ok' : '') + '">' + VE.icon(r, 15) + (u.delivered[r] || 0) + '/' + u.cost[r] + '</span>';
          h += '</div>';
          let need = false; for (const r in u.cost) if ((u.delivered[r] || 0) + (u.incoming[r] || 0) < u.cost[r] && g.avail(r) <= 0) need = true;
          if (need) h += '<div class="warn">Not enough materials in storage — keep producing!</div>';
          h += '<div class="ip-desc small">' + (b.builder ? d.fence ? '🔨 A builder is at work. The wood stays up until the stone is ready.' : '🔨 A builder is upgrading the building. It keeps working meanwhile.' : 'Carriers bring the materials, then a builder arrives.') + '</div>';
        }
        h += this.chainHtml(d, b);
        if (d.recipes) {
          // smelterij: kies het metaal
          h += '<div class="ip-sub">' + (d.forge ? 'Forge:' : 'Smelt:') + '</div><div class="recipes' + (d.forge ? ' forge' : '') + '">';
          for (const k in d.recipes) {
            const R = d.recipes[k], lock = R.rank && g.rank < R.rank;
            let inp = ''; for (const r in R.inp) inp += VE.icon(r, 14) + R.inp[r];
            h += '<button class="rcp ' + (b.recipe === k ? 'on' : '') + '" data-act="recipe" data-arg="' + k + '"' + (lock ? ' disabled title="Unlocks at rank ' + VE.RANKS[R.rank].name + '"' : '') + '>' +
              VE.icon(k, 20) + '<small>' + (lock ? '🔒 ' + VE.RANKS[R.rank].name : inp) + '</small></button>';
          }
          h += '</div>';
          if (b.working && b.wt0) { const pct = Math.round(100 * (1 - b.wt / b.wt0)); h += '<div class="bar"><i style="width:' + pct + '%"></i><span>' + pct + '%</span></div>'; }
        }
        if (d.gather === 'ore' && d.ore === 5) h += '<div class="ip-row"><b>Rock</b> solid mountain rock: never runs out</div>';
        else if (d.gather === 'ore' && VE.Mining) {
          const left = VE.Mining.reach(g.world, b.cx, b.cz, d.ore, d.radius + (b.level - 1) * 0.5);
          h += '<div class="ip-row"><b>Deposit</b> ' + (left ? VE.Mining.richness(left) + ', about ' + (Math.round(left / 5) * 5 || left) + ' ' + VE.RES[d.out].name.toLowerCase() + ' left' : '<span class="short">used up: slow scraping of thin veins, a new mine above another deposit is better</span>') + '</div>';
        }
        if (d.gather === 'hunt' && g.wild) {
          const r = d.radius + (b.level - 1), c = {};
          for (const a of g.wild.list) if (!a.dead && a.sp.hunt && (a.x - b.cx) ** 2 + (a.z - b.cz) ** 2 <= r * r) c[a.sp.name] = (c[a.sp.name] || 0) + 1;
          const txt = Object.keys(c).map(n => c[n] + ' ' + n.toLowerCase() + (c[n] > 1 && n !== 'Deer' && n !== 'Wild boar' ? 's' : '')).join(', ');
          h += '<div class="ip-row"><b>Game nearby</b> ' + (txt || '<span class="short">none: build closer to woods and meadows</span>') + '</div>';
        }
        if (d.worker) h += '<div class="ip-row"><b>Worker</b> ' + (b.worker ? (b.worker.mode === 'goWork' ? 'on the way' : 'at work') : '<span class="short">waiting for a free settler' + (g.popOf(g.me) >= g.popCap() ? ': build more Cottages' : '') + '</span>') + '</div>';
        if (d.inp) { const R = g.rcp(b); h += '<div class="ip-row"><b>Input</b>'; for (const r in R.inp) h += '<span class="cost">' + VE.icon(r, 15) + (b.input[r] || 0) + '/' + g.cap(b) + '</span>'; h += '</div>'; }
        const outs = Object.keys(b.output).filter(r => b.output[r] > 0);
        if (d.pigs) {
          // varkens in het hok: totaal, biggen, klaar voor de slager, en hoe ver de oudste big is
          const H = b.pigs || [], young = H.filter(p => p.gr < 1), ready = Math.ceil(b.output.pig || 0), n = g.penCount(b), max = g.penMax(b);
          h += '<div class="ip-row"><b>Pigs</b><span class="cost">' + VE.icon('pig', 15) + n + '/' + max + '</span><span class="dim">' + young.length + ' growing</span></div>';
          if (ready) h += '<div class="ip-row"><b>Full-grown</b><span class="cost ok">' + VE.icon('pig', 15) + ready + '</span><span class="dim">ready for the Butcher</span></div>';
          if (young.length) { const pct = Math.round(100 * Math.max(...young.map(p => p.gr))); h += '<div class="bar"><i style="width:' + pct + '%"></i><span>next pig ' + pct + '%</span></div>'; }
        } else if (d.out || outs.length) {
          // de limiet geldt per product: toon die van het product dat hij nu maakt
          const mo = g.mainOut(b), mn = mo ? (b.output[mo] || 0) : g.outTotal(b), full = mn >= VE.LOCAL_CAP;
          h += '<div class="ip-row"><b>Stock here</b>'; for (const r of outs) h += '<span class="cost">' + VE.icon(r, 15) + b.output[r] + '</span>'; if (!outs.length) h += '<span class="dim">—</span>';
          h += '<span class="' + (full ? 'short' : 'dim') + '">' + (mo && outs.length > 1 ? VE.icon(mo, 13) : '') + mn + '/' + VE.LOCAL_CAP + (full ? ' full' : '') + '</span></div>';
        }
        if (d.housing) h += '<div class="ip-row"><b>Homes</b> ' + (d.housing + (d.levelHousing || 0) * (b.level - 1)) + ' settlers</div>';
        if (d.gather === 'field') h += '<div class="ip-row"><b>Fields</b> ' + b.fields.filter(f => !f.dead).length + '/' + (d.maxFields + 2 * (b.level - 1)) + '</div>';
        if (b.store) {
          const tot = g.storeTotal(b), keys = VE.RES_ORDER.filter(r => b.store[r] > 0);
          if (d.depot) {
            const cap = g.storeCap(b), pct = Math.round(100 * tot / cap);
            h += '<div class="bar store"><i style="width:' + pct + '%"></i><span>' + tot + ' / ' + cap + '</span></div>';
          }
          if (keys.length || !d.vault) {
            h += '<div class="ip-row wrap"><b>' + (d.vault ? 'Kept in the hall' : 'Stock') + '</b>';
            for (const r of keys) h += '<span class="cost' + (d.depot && !b.accept[r] ? ' dim' : '') + '">' + VE.icon(r, 15) + VE.fmt(b.store[r]) + '</span>';
            if (!keys.length) h += '<span class="dim">empty</span>';
            h += '</div>';
          }
          if (d.pile) h += '<div class="ip-desc small">Nothing is ever added to this pile. Build a <b>Storehouse</b> to keep new goods.</div>';
          if (d.vault && keys.length) h += '<div class="ip-desc small">Rewards and goods from merchants wait here until they are used.</div>';
          if (d.depot) h += this.acceptHtml(b.accept, b.store, 'accept', 'acceptAll');
        }
        if (d.market) {
          h += '<div class="ip-sub">Sell automatically:</div><div class="sellgrid">';
          for (const r of VE.RES_ORDER) if (VE.resVisible(g, r)) h += '<button class="sell ' + (b.sell[r] ? 'on' : '') + '" data-act="sell" data-arg="' + r + '" title="' + esc(VE.RES[r].name) + '">' + VE.icon(r, 16) + '<small>' + g.sellPrice(r) + '</small></button>';
          h += '</div><div class="ip-row"><b>Keep in store</b> <select data-act="keep">' + [0, 5, 10, 20, 40].map(v => '<option value="' + v + '"' + (b.keep === v ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></div>';
          let pend = 0; for (const r in b.input) pend += b.input[r];
          h += '<div class="ip-row"><b>On the stalls</b> ' + pend + ' goods</div>';
          // voedsel: eerst het dorp, alleen het overschot naar de kraam
          h += '<div class="ip-row"><b>Feed the village first</b> <button class="btn small ' + (b.feed === false ? '' : 'good') + '" data-act="feed">' + (b.feed === false ? 'Off' : 'On') + '</button></div>' +
            '<div class="ip-desc small">' + (b.feed === false ? 'Food is sold even when your settlers need it.' : 'Bread, fish and meat are only sold above ' + g.foodReserve() + ' (enough for your settlers).') + '</div>' +
            '<div class="ip-row"><b>Sell surplus when full</b> <button class="btn small ' + (b.over === false ? '' : 'good') + '" data-act="over">' + (b.over === false ? 'Off' : 'On') + '</button></div>' +
            '<div class="ip-desc small">' + (b.over === false ? 'Full Storehouses stay full until you use or sell their goods.' : 'When your Storehouses are full, the market sells wood, stone and other basic goods above ' + b.keep + '.') + '</div>';
        }
        if (d.fence) { const m = VE.buildingHP(b); h += '<div class="ip-row"><b>Strength</b> ' + Math.ceil(b.hp === undefined ? m : b.hp) + ' / ' + m + '</div>'; }
        if (d.territory) h += '<div class="ip-row"><b>Border</b> radius ' + (d.territory + (b.level - 1) * 1.5) + '</div>';
      }
      if (d.barracks && b.built && this.barracksHtml) h += this.barracksHtml(b);
      let wall = '', about = stone ? d.stone.desc : d.desc;
      if (d.fence && b.owner === g.me && g.maxLevel() > 1) {
        // naar steen: het hele aaneengesloten stuk met één knop, of alleen dit stuk
        const L = g.fenceTodo(b, true), one = g.fenceTodo(b).length, c = n => costHtml({ stone: n * d.stone.cost.stone }, g);
        if (L.length > 1) wall += '<button class="btn good" data-act="toStone" data-arg="all">🧱 Whole wall to stone ' + c(L.length) + '</button>';
        if (one) wall += '<button class="btn' + (L.length > 1 ? '' : ' good') + '" data-act="toStone" data-arg="one">🧱 This piece to stone ' + c(1) + '</button>';
        // kort houden: op een telefoon moeten de knoppen in beeld passen
        if (one) about = 'Stone is ' + d.stone.hp / d.hp + '× as strong: ' + d.stone.cost.stone + ' stone for each piece' + (L.length > 1 ? ', ' + L.length + ' pieces in this wall' : '') + '.' + (g.avail('stone') < L.length * d.stone.cost.stone ? ' You have ' + g.avail('stone') + ' stone: the rest is built as more comes in.' : '');
        if (VE.fenceGroup(g, b).some(o => o.up)) wall += '<button class="btn" data-act="cancelStone">✖ Stop rebuilding</button>';
      }
      h += '<div class="ip-desc small">' + about + '</div><div class="ip-btns">' + wall;
      if (d.fence && !d.gate && b.owner === g.me) h += '<button class="btn good" data-act="toGate"' + (g.canPlace('gate', b.i, b.j).ok ? '' : ' disabled') + '>🚪 Turn into a Gate ' + costHtml(VE.DEFS.gate.cost, g) + '</button>';
      if (b.built && d.cost && !d.fence) {
        if (b.up) h += '<button class="btn" data-act="cancelUpg">✖ Cancel upgrade</button>';
        else if (b.level < 3) {
          const ml = g.maxLevel();
          if (b.level >= ml) h += '<button class="btn" disabled>⭐ Level ' + (b.level + 1) + ' at rank ' + VE.RANKS[b.level === 1 ? 1 : 3].name + '</button>';
          else { const c = VE.levelCost(d, b.level + 1); h += '<button class="btn good" data-act="upgrade" ' + (g.canAfford(c) ? '' : 'disabled') + '>⭐ Upgrade ' + costHtml(c, g) + '</button>'; }
        }
      }
      if (!d.fixed) h += '<button class="btn bad" data-act="demolish">Demolish</button>';
      h += '</div>';
      const ae = document.activeElement;
      if (!force && ae && ae.tagName === 'SELECT' && el.contains(ae)) return;
      if (!force && this.panelDown) return;                // knop wordt net ingedrukt: niet vervangen, anders valt de klik weg
      if (force || h !== this.lastInfo) { el.innerHTML = h; this.lastInfo = h; }
      el.classList.remove('hidden');
    }
    confirmDemolish(b) {
      this.openModal('<h2>Demolish ' + b.def.name + '?</h2><p>' + (b.built ? 'You get half of the building materials back.' : 'All delivered materials are returned.') + '</p>' +
        '<div class="mbtns"><button class="btn" data-act="closeModal">Keep it</button><button class="btn bad" data-act="doDemolish" data-arg="' + b.id + '">Demolish</button></div>');
    }

    /* ---------- quests ---------- */
    renderQuests(force) {
      const g = this.game, el = $('questPanel');
      const rk = VE.RANKS[g.rank], next = VE.RANKS[g.rank + 1];
      let ready = 0;
      for (const q of rk.quests) if (!g.claimed[q.id] && g.questProgress(q) >= q.n) ready++;
      const promo = g.canPromote();
      $('qBadge').textContent = ready + (promo ? 1 : 0) || '';
      $('qBadge').classList.toggle('hidden', !(ready || promo));
      el.classList.toggle('closed', !this.qOpen);
      let h = '<div class="qp-head" data-act="qtoggle">📜 Village Charter <span class="chev">' + (this.qOpen ? '▾' : '▸') + '</span></div>';
      if (this.qOpen) {
        h += '<div class="qp-body">';
        if (next) h += '<div class="qp-rank">Complete every task to become ' + (/^[AEIOU]/.test(next.name) ? 'an' : 'a') + ' <b>' + next.name + '</b></div>';
        else h += '<div class="qp-rank">👑 Your realm is a true <b>Empire</b>. Keep growing it as you wish!</div>';
        // wat nog moet (en wat je kunt ophalen) bovenaan, wat klaar is onderaan
        const rankQ = q => g.claimed[q.id] ? 2 : g.questProgress(q) >= q.n ? 0 : 1;
        for (const q of rk.quests.slice().sort((a, b) => rankQ(a) - rankQ(b))) {
          const p = Math.min(q.n, Math.floor(g.questProgress(q))), cl = g.claimed[q.id], done = p >= q.n;
          let rw = ''; for (const r in q.reward) rw += VE.icon(r, 13) + q.reward[r] + ' ';
          h += '<div class="q ' + (cl ? 'claimed' : done ? 'done' : '') + '"><div class="q-text">' + (cl ? '✔ ' : '') + q.text + '</div>';
          if (!cl) h += '<div class="q-bar"><i style="width:' + (100 * p / q.n) + '%"></i></div><div class="q-meta"><span>' + VE.fmt(p) + '/' + VE.fmt(q.n) + '</span><span class="rw">' + rw + '</span></div>';
          if (done && !cl) h += '<button class="btn good small" data-act="claim" data-arg="' + q.id + '">Collect reward</button>';
          h += '</div>';
        }
        if (promo) h += '<button class="btn promote" data-act="promote">👑 Become a ' + next.name + '!</button>';
        h += '</div>';
      }
      if (force || h !== this.lastQ) { el.innerHTML = h; this.lastQ = h; }
    }
    onPromote(rank) {
      const r = VE.RANKS[rank];
      let un = r.unlock.map(k => '<div class="unl"><span>' + VE.buildingIcon(VE.DEFS[k]) + '</span>' + VE.DEFS[k].name + '</div>').join('');
      if (rank === 1) un += '<div class="unl"><span>⭐</span>Building upgrades</div><div class="unl"><span>🔨</span>Village upgrades</div>';
      if (rank === 3) un += '<div class="unl"><span>⭐</span>Level 3 buildings</div>';
      this.openModal('<div class="celebrate">👑</div><h2>Your settlement is now a ' + r.name + '!</h2>' +
        (un ? '<p>Newly available:</p><div class="unlocks">' + un + '</div>' : '<p>Your people cheer in the streets. Long live the ' + r.name + '!</p>') +
        '<div class="mbtns"><button class="btn good" data-act="closeModal">Wonderful!</button></div>');
      VE.bus.emit('dust', { x: this.game.hq.cx, y: this.game.hq.y + 1.5, z: this.game.hq.cz, n: 24 });
      VE.sdk.happy();
    }

    /* ---------- modals ---------- */
    openModal(html) { if (this.modalLocked) return; this._foodOpen = false; $('modalBox').innerHTML = (/trow|prow|class="help"/.test(html) ? '<button class="x modal-x" data-act="closeModal" aria-label="Close">✕</button>' : '') + html; $('modalBox').scrollTop = 0; $('modal').classList.remove('hidden'); VE.audio.play('open'); }
    closeModal() {
      this.modalLocked = false; $('modal').classList.add('hidden'); $('modal').classList.remove('top'); this._foodOpen = false;
      VE.banner.screen(VE.playing ? null : 'start');
      if (this._won) { this._won = false; VE.sdk.gameplayStart(); }       // na Victory verder kijken in het dorp
    }
    /* twee opgeslagen dorpen (js/savegame.js): de speler kiest, het spel staat zolang stil */
    openVillageChoice(ch) {
      if (this.modalLocked) return;                                      // Defeat of reclame: bij de volgende keer opslaan opnieuw
      const card = (s, which, name) => {
        const n = (s.buildings || []).filter(b => (b.o || 0) === (s.me || 0) && b.b).length, d = s.saved ? new Date(s.saved).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
        return '<div class="vcard"><b>' + name + '</b><div>' + (VE.RANKS[s.rank] || VE.RANKS[0]).name + ' · ' + n + (n === 1 ? ' building' : ' buildings') + ' · played ' + Math.max(1, Math.round((s.time || 0) / 60)) + ' min</div>' +
          (d ? '<small>Saved ' + d + '</small>' : '') + '<button class="btn good" data-act="chooseVillage" data-arg="' + which + '">Keep this village</button></div>';
      };
      this.openModal('<h2>Two villages found</h2><p>Which village do you want to keep? The other one will be lost.</p><div class="vcards">' +
        card(ch.cloud, 'cloud', 'Your saved village') + card(ch.local, 'local', VE.playing ? 'The village you are playing now' : 'The village on this device') + '</div>');
      $('modal').classList.add('top'); this.modalLocked = true; VE.paused = true;
      VE.banner.screen(null); if (VE.playing) VE.sdk.gameplayStop();
    }
    openUpgrades() {
      const g = this.game;
      let h = '<h2>🔨 Village Upgrades</h2>';
      if (g.rank < 1) h += '<p class="dim">Become a <b>Village</b> to unlock upgrades for your whole realm.</p>';
      h += '<div class="ulist">';
      for (const u of VE.UPGRADES) {
        const lvl = g.upg[u.id], max = u.cost.length, c = u.cost[lvl];
        h += '<div class="urow"><div class="u-icon">' + u.icon + '</div><div class="u-txt"><b>' + u.name + '</b><div class="dots">' + '●'.repeat(lvl) + '<i>' + '●'.repeat(max - lvl) + '</i></div><small>' + u.desc + '</small></div>';
        if (lvl >= max) h += '<button class="btn" disabled>Max</button>';
        else {
          const locked = g.rank < 1, ok = !locked && g.gold >= c;
          const why = locked ? 'Unlocks at rank ' + VE.RANKS[1].name : ok ? '' : 'Needs ' + c + ' gold';
          h += '<button class="btn good" data-act="buyUpg" data-arg="' + u.id + '"' + (ok ? '' : ' disabled') + (why ? ' title="' + esc(why) + '"' : '') + '>' +
            (locked ? '🔒 ' : '') + VE.icon('gold', 15) + c + '</button>';
        }
        h += '</div>';
      }
      h += '</div><div class="mbtns"><button class="btn" data-act="closeModal">Close</button></div>';
      this.openModal(h);
    }
    openTrade() {
      const g = this.game;
      let h = '<h2>⚖️ Travelling Merchants</h2>';
      if (!g.countBuilt('market')) {
        h += '<p>Build a <b>Marketplace</b> (rank Village) to trade with travelling merchants. Sell surplus for gold or buy what you lack.</p>';
      } else {
        h += '<p class="dim">Instant trades. Merchants pay a little less than your market stalls do.</p><div class="tlist">';
        for (const r of VE.RES_ORDER) {
          if (!VE.resVisible(g, r)) continue;
          h += '<div class="trow"><span class="t-name">' + VE.icon(r, 20) + VE.RES[r].name + '</span><span class="t-stock">' + VE.fmt(g.stock[r]) + '</span>' +
            '<button class="btn small" data-act="trade" data-arg="' + r + '" data-n="-1" ' + (g.avail(r) >= 1 ? '' : 'disabled') + '>Sell +' + g.sellPrice(r) + '</button>' +
            '<button class="btn small" data-act="trade" data-arg="' + r + '" data-n="-10" ' + (g.avail(r) >= 10 ? '' : 'disabled') + '>×10</button>' +
            '<button class="btn small good" data-act="trade" data-arg="' + r + '" data-n="1" ' + (g.gold >= g.buyPrice(r) ? '' : 'disabled') + '>Buy −' + g.buyPrice(r) + '</button>' +
            '<button class="btn small good" data-act="trade" data-arg="' + r + '" data-n="10" title="Buy 10 for ' + g.buyPrice(r) * 10 + ' gold" ' + (g.gold >= g.buyPrice(r) * 10 ? '' : 'disabled') + '>×10</button></div>';
        }
        h += '</div>';
      }
      h += '<div class="mbtns"><button class="btn" data-act="closeModal">Close</button></div>';
      this.openModal(h);
    }
    /* voedsel in de HUD: voorraad, tevredenheid; waarschuwing bij tekort */
    foodHud() {
      const g = this.game, el = $('foodBtn'); if (!el || !g.foodSummary) return;
      const f = g.foodSummary(), face = f.mood >= 0.66 ? '😊' : f.mood >= 0.45 ? '🙂' : f.mood >= 0.28 ? '😟' : '😫';
      const txt = VE.icon('bread', 15) + '<span>' + VE.fmt(f.stock) + '</span><span>' + face + Math.round(f.mood * 100) + '%</span>';
      if (this._foodTxt !== txt) { this._foodTxt = txt; el.innerHTML = txt; }
      el.classList.toggle('warn', f.warn === 'starving' || f.warn === 'empty' || f.warn === 'hungry');
      el.classList.toggle('low', f.warn === 'low');
      el.title = 'Food ' + f.stock + ' · uses ≈' + f.rate.toFixed(1) + '/min · happiness ' + Math.round(f.mood * 100) + '%';
      // één melding per tekort (pas opnieuw als het weer goed ging)
      const bad = f.warn === 'starving' || f.warn === 'empty' || f.warn === 'low';
      if (bad && !this._foodWarned && g.time > 5) { this._foodWarned = true; this.toast(f.stock <= 0 ? '🍞 Your food is gone! Hungry settlers work slower and may leave.' : '🍞 Food is running low: build a Fisher, Hunter or Bakery.'); }
      if (!bad && f.stock > f.rate * 5) this._foodWarned = false;
      if (this._foodOpen && $('foodBox') && Math.floor(g.time) !== this._foodT) this.openFood(true);
    }
    openFood(refresh) {
      const g = this.game, f = g.foodSummary(), H = VE.HUNGER;
      this._foodT = Math.floor(g.time);
      const pct = v => Math.round(v * 100) + '%';
      const col = v => v >= 0.6 ? '#5aa83c' : v >= 0.35 ? '#d9a93a' : '#c8452a';
      let h = '<div id="foodBox"><h2>🍞 Food &amp; Happiness</h2>';
      if (f.warn === 'empty' || f.warn === 'starving') h += '<div class="foodwarn">Your food is gone! ' + (f.starving ? f.starving + ' settler' + (f.starving > 1 ? 's are' : ' is') + ' starving. ' : '') + 'Build a Fisher, Hunter\'s Lodge or a Bakery.</div>';
      else if (f.warn === 'low') h += '<div class="foodwarn">Food runs out in about ' + Math.max(1, Math.round(f.minutes)) + ' min. Make more food!</div>';
      h += '<table class="foodtab">';
      for (const r of VE.FOOD) h += '<tr><td>' + VE.icon(r, 18) + ' ' + VE.RES[r].name + '</td><td>' + VE.fmt(f.per[r]) + '</td></tr>';
      h += '<tr><td><b>Total food</b></td><td>' + VE.fmt(f.stock) + '</td></tr>';
      h += '<tr><td>Eaten per minute</td><td>≈ ' + f.rate.toFixed(1) + '</td></tr>';
      h += '<tr><td>Lasts</td><td>' + (f.minutes === Infinity ? '—' : f.minutes >= 60 ? '60+ min' : Math.floor(f.minutes) + ' min') + '</td></tr>';
      h += '<tr><td>Kept for the village (markets, tavern)</td><td>' + f.reserve + '</td></tr></table>';
      h += '<div>Fed on average: <b>' + pct(f.food) + '</b></div><div class="meter"><i style="width:' + pct(f.food) + ';background:' + col(f.food) + '"></i></div>';
      h += '<div>Happiness: <b>' + pct(f.mood) + '</b></div><div class="meter"><i style="width:' + pct(f.mood) + ';background:' + col(f.mood) + '"></i></div>';
      h += '<p class="dim">' + f.n + ' settlers' + (f.hungry ? ' · <b>' + f.hungry + ' hungry</b> (work slower)' : ' · nobody is hungry') + (f.idle ? ' · <b>' + f.idle + ' too hungry to work</b>' : '') + (g.stats.left ? ' · ' + g.stats.left + ' left the village' : '') + '</p>';
      h += '<p class="dim small">Every settler eats about every ' + Math.round((1 - H.hungry) / H.decay / 60 * 10) / 10 + ' min: they walk to the nearest bread, fish or meat and eat it. ' +
        'Well-fed settlers are happier and work a little faster; eating different kinds of food makes them happier still. ' +
        'Hungry settlers work slower, stop working when starving and in the end leave. Happy villages attract newcomers faster.</p>';
      h += '<div class="mbtns"><button class="btn" data-act="closeModal">Close</button></div></div>';
      if (refresh) { const box = $('modalBox'); if (box) box.innerHTML = h; return; }
      this.openModal(h);
      this._foodOpen = true;
    }
    /* einde van een potje tegen de AI */
    onGameOver(e) {
      const g = this.game; if (!g || this._over || (e.game && e.game !== g)) return;   // alleen het spel op het scherm
      this._over = true;
      const me = g.players[g.me], win = !!e.victory;
      const lines = g.players.filter(p => p.kind !== 'open').map(p => '<div class="ip-row"><b style="color:#' + p.color.toString(16).padStart(6, '0') + '">' + p.name + (p.isAI ? ' (' + VE.AI_LEVELS[p.ai.level].name + ')' : '') + '</b> ' +
        (p.defeated ? 'Defeated' : p.fallen ? 'Fallen' : 'Standing') + ' · ' + (p.stats.built ? Object.values(p.stats.built).reduce((a, b) => a + b, 0) : 0) + ' buildings · lost ' + (p.stats.lost || 0) + ' soldiers</div>').join('');
      this.openModal('<div class="celebrate">' + (win ? '🏆' : '🏳️') + '</div><h2>' + (win ? 'Victory!' : 'Defeat') + '</h2>' +
        '<p>' + (win ? 'Every rival has fallen. The island is yours, ' + me.name + '!' : 'Your Village Hall has fallen.' + (e.canContinue ? ' But your people do not give up!' : '')) + '</p>' + lines +
        (e.canContinue ? '<p class="dim">Watch a short ad to rebuild your Village Hall. You keep your whole village, and the enemy retreats for ' + Math.round(g.graceTime(me) / 60) + ' minutes.</p>' +
          '<div class="mbtns col"><button class="btn good" data-act="watchAd">📺 Watch a short ad and keep playing</button><button class="btn" data-act="endToMenu">Back to menu</button></div>'
          : '<div class="mbtns"><button class="btn good" data-act="endToMenu">Back to menu</button></div>'));
      this.modalLocked = !win;                                          // nederlaag: niet per ongeluk weg te tikken
      if (win) { this._won = true; VE.sdk.gameplayStop(); }
      VE.banner.screen('result');
      if (e.canContinue) { VE.sdk.gameplayStop(); if (VE.audio.setBattle) VE.audio.setBattle(false); setTimeout(() => VE.save(), 0); }   // na de tick opslaan
      VE.audio.play(win ? 'fanfare' : 'error');
    }
    /* reclame bekijken en daarna verder met hetzelfde dorp (js/rescue.js) */
    watchAd() {
      const g = this.game; if (this._adOn || !g.isFallen()) return;
      this._adOn = true; VE.banner.screen(null);
      $('modalBox').innerHTML = '<div class="adbox"><div class="celebrate">📺</div><h2>Ad break</h2><p>Your game continues in</p><div id="adCount">' + VE.AD.seconds + '</div></div>';
      VE.sdk.rewardedAd(n => { const c = $('adCount'); if (c && c.textContent !== String(n)) c.textContent = n; }).then(ok => {
        this._adOn = false; this._over = false; this.closeModal();
        if (g !== this.game) return;
        if (!ok) { this.onGameOver({ victory: false, canContinue: true, game: g }); return; }
        g.issue({ type: 'continueGame' }, r => {
          if (!r.ok) return;
          const hq = g.hq; this.view.cam.focus(hq.cx, hq.cz + 1);
          VE.bus.emit('dust', { x: hq.cx, y: hq.y + 1.2, z: hq.cz, n: 24 });
          VE.audio.play('fanfare');
          this.toast('🏰 Your Village Hall stands again! The enemy retreats.');
          setTimeout(() => this.toast('⚔️ Train soldiers and build Watchtowers before they return.'), 2800);
          this.refreshHud(true); VE.sdk.gameplayStart(); VE.save();
        });
      });
    }

    /* ---------- tip: de laatste planken ---------- */
    /* Wat moet de speler nu doen om planken te houden? null = niets aan de hand */
    plankTip() {
      const g = this.game, me = g.me;
      let free = g.stock.plank, saw = null, wood = false;
      for (const b of g.buildings) {
        if (!b.alive || b.owner !== me) continue;
        if (b.type === 'sawmill' && (!saw || b.built)) saw = b;
        if (b.type === 'woodcutter') wood = true;
        const S = g.site(b);                                             // planken die al voor een bouwplaats bestemd zijn
        if (S) { const c = g.siteCost(S, b).plank || 0; free -= Math.max(0, c - (S.delivered.plank || 0) - (S.incoming.plank || 0)); }
      }
      if (free > VE.PLANK_WARN) return null;
      if (!saw) return { id: 'saw', icon: '🪚', text: '<b>These are your last planks!</b> Build a Sawmill now: it turns logs into new planks.', act: 'tipBuild', arg: 'sawmill', btn: 'Build Sawmill' };
      if (!saw.built) return saw.prio ? null : { id: 'prio', icon: '🪚', text: '<b>Almost out of planks!</b> Finish your Sawmill first.', act: 'tipPrio', arg: saw.id, btn: 'Build it first' };
      if (!wood && g.stock.log <= 2) return { id: 'wood', icon: '🪓', text: '<b>Your Sawmill has no logs!</b> Build a Woodcutter close to the trees.', act: 'tipBuild', arg: 'woodcutter', btn: 'Build Woodcutter' };
      return null;
    }
    /* bakker zonder waterput, of een gesloten hek zonder poort */
    villageTip() {
      const g = this.game; let bak = false, well = false, gate = false;
      for (const b of g.buildings) {
        if (!b.alive || b.owner !== g.me) continue;
        if (b.type === 'bakery' && b.built) bak = true; else if (b.type === 'well') well = true; else if (b.def.gate) gate = true;
      }
      if (bak && !well) return { id: 'well', icon: '🪣', text: '<b>Your Bakery needs water!</b> Build a Well close to it.', act: 'tipBuild', arg: 'well', btn: 'Build Well' };
      if (!gate && g.climbT !== undefined && g.time - g.climbT < 15) return { id: 'gate', icon: '🚪', text: '<b>Your settlers climb over the palisade.</b> Add a Gate so they can walk through.', act: 'tipBuild', arg: 'gate', btn: 'Build Gate' };
      return null;
    }
    tipBuild(type) {
      this.cat = VE.DEFS[type].cat; this.renderBuildBar();
      if (this.tool !== type) this.setTool(type);
      this.showInfoDef(type); this.tipHud();
    }
    tipHud() {
      const g = this.game, el = $('tipBar'); if (!el || !g) return;
      const t = VE.playing && !g.isFallen() && !this.tool ? this.plankTip() || this.villageTip() : null;
      if (t && t.id !== this._tipId) this._tipOff = 0;                    // andere tip: weer tonen
      if (t) this._tipId = t.id;
      const show = !!t && !(g.time < (this._tipOff || 0));
      if (show && this._tipHtml !== t.id + t.arg) {
        this._tipHtml = t.id + t.arg;
        el.innerHTML = '<span class="tip-ico">' + t.icon + '</span><span class="tip-txt">' + t.text + '</span><button class="btn small good" data-act="' + t.act + '" data-arg="' + t.arg + '">' + t.btn + '</button><button class="x" data-act="tipClose" aria-label="Close">✕</button>';
      }
      if (el.classList.contains('hidden') === show) { el.classList.toggle('hidden', !show); if (show) VE.audio.play('open'); }
      $('toasts').classList.toggle('below', show);
      document.querySelectorAll('.card').forEach(c => c.classList.toggle('hint', !!t && t.act === 'tipBuild' && c.dataset.b === t.arg));
    }
    openMenu() {
      const a = VE.audio;
      this.openModal('<h2>Village Empire</h2><div class="menu-col">' +
        '<button class="btn good" data-act="closeModal">▶ Resume</button>' +
        '<button class="btn" data-act="save">💾 Save now</button>' +
        '<label class="vol-row" for="musicVol"><span>🎵 Music volume</span><b id="musicVolVal">' + Math.round(a.musicVol * 100) + '%</b>' +
        '<input type="range" id="musicVol" min="0" max="100" step="1" value="' + Math.round(a.musicVol * 100) + '" aria-label="Music volume"></label>' +
        '<label class="vol-row" for="sfxVol"><span>🔔 Sound volume</span><b id="sfxVolVal">' + Math.round((a.sfxOn ? a.sfxVol : 0) * 100) + '%</b>' +
        '<input type="range" id="sfxVol" min="0" max="100" step="1" value="' + Math.round((a.sfxOn ? a.sfxVol : 0) * 100) + '" aria-label="Sound volume"></label>' +
        '<button class="btn" data-act="sfx">🔔 Sounds: ' + (a.sfxOn ? 'on' : 'off') + '</button>' +
        '<button class="btn" data-act="production">📊 Production overview</button>' +
        '<button class="btn" data-act="help">❓ How to play</button>' +
        '<button class="btn" data-act="mainmenu">🏠 Main menu</button>' +
        '<button class="btn bad" data-act="newgame">🌱 Start a new village</button></div>' +
        '<p class="copy">© 2026 Brakeco Games · progress is saved automatically</p>' +
        '<p class="copy version">' + (VE.versionLabel ? VE.versionLabel() : '') + '</p>');
      // schuifregelaar: direct hoorbaar tijdens het slepen, bewaard bij loslaten (en kort na elke wijziging)
      const sl = $('musicVol'), val = $('musicVolVal');
      let saveT = 0;
      sl.addEventListener('input', () => {
        VE.audio.setMusicVol(sl.value / 100); val.textContent = sl.value + '%'; this.syncSoundBtn();
        clearTimeout(saveT); saveT = setTimeout(() => VE.saveSettings(), 400);
      });
      sl.addEventListener('change', () => { clearTimeout(saveT); VE.saveSettings(); });
      const s2 = $('sfxVol');
      s2.addEventListener('input', () => { VE.audio.setSfxVol(s2.value / 100); $('sfxVolVal').textContent = s2.value + '%'; this.syncSoundBtn(); clearTimeout(saveT); saveT = setTimeout(() => VE.saveSettings(), 400); });
      s2.addEventListener('change', () => { clearTimeout(saveT); VE.saveSettings(); VE.audio.play('coin'); });
    }
    /* overzicht per goed: voorraad, totaal gemaakt, en welke gebouwen het maken (aantal in je dorp) */
    openProduction() {
      const g = this.game, P = g.stats.produced || {};
      const makers = {};
      for (const k in VE.DEFS) {
        const d = VE.DEFS[k], outs = [];
        if (typeof d.out === 'string') outs.push(d.out);
        else if (d.recipes) for (const r in d.recipes) for (const o in d.recipes[r].out) outs.push(o);
        else if (d.out) for (const o in d.out) outs.push(o);
        for (const o of outs) (makers[o] = makers[o] || []).push(k);
      }
      let h = '<h2>📊 Production overview</h2><div class="plist"><div class="prow head"><span></span><span>In store</span><span>Made</span><span>Made by</span></div>';
      for (const r of VE.RES_ORDER) {
        if (!VE.resVisible(g, r)) continue;
        const by = (makers[r] || []).map(k => '<span class="pm' + (g.countBuilt(k) ? '' : ' none') + '" title="' + esc(VE.DEFS[k].name) + '">' + VE.buildingIcon(VE.DEFS[k]) + (g.countBuilt(k) ? '<small>' + g.countBuilt(k) + '</small>' : '') + '</span>').join('');
        h += '<div class="prow" title="' + esc(resTip(r)) + '"><span class="t-name">' + VE.icon(r, 20) + VE.RES[r].name + '</span><span>' + VE.fmt(g.stock[r] || 0) + '</span><span>' + VE.fmt(P[r] || 0) + '</span><span class="pby">' + (by || '—') + '</span></div>';
      }
      h += '</div><p class="dim small">Grey icons: you have not built that workshop yet.</p><div class="mbtns"><button class="btn" data-act="closeModal">Close</button></div>';
      this.openModal(h);
    }
    openHelp() {
      this.openModal('<h2>How to play</h2><div class="help">' +
        '<p>🏗️ <b>Build</b> from the bar at the bottom. Carriers bring materials and a builder raises the building.</p>' +
        '<p>⭐ <b>Upgrades</b> work the same way: the gold is paid at once, carriers bring the materials, then a builder with a hammer upgrades the building behind scaffolding. It keeps working meanwhile and reaches the next level when the work is done.</p>' +
        '<p>📦 <b>Storage</b>: your starting supplies lie next to the Village Hall and are never refilled. Producers keep at most 6 of their goods; when that is full they stop working. Build <b>Storehouses</b> (60 goods each) and tick which goods each one keeps: carriers then bring them over. Without room, goods stay at the producer.</p>' +
        '<p>🛤️ <b>Paths</b> are not built: they wear in by themselves where settlers walk back and forth a lot. A trampled trail turns into a real path, and settlers walk faster on it. Paths that nobody uses grow over again.</p>' +
        '<p>🔗 <b>Production chains</b>: trees ➜ logs ➜ planks · wheat ➜ flour + water ➜ bread · grapes ➜ wine · game ➜ meat · wheat ➜ pigs ➜ meat · ore + coal ➜ metal bars.</p>' +
        '<p>🦌 <b>Hunters</b> sneak up on rabbits, roe, deer and wild boar. They always leave enough animals to breed, so game recovers over time.</p>' +
        '<p>🐖 <b>Pig Farm</b>: carriers bring grain and the pigs grow and have piglets, up to ' + VE.PIGS.max[0] + ' in a pen. Without grain they stop growing. Full-grown pigs go to the <b>Butcher</b>, who turns each one into ' + VE.PIGS.butcher.meat + ' meat.</p>' +
        '<p>⛏️ <b>Mines</b> can only be built on the mountain, above a deposit of their ore: coal, iron, copper or gold. The ore lies underground: while you place a mine, or with <b>🔍 Survey</b> in the Mining tab, coloured stripes show what lies below explored mountains (grey = nothing found). A <b>Smelter</b> turns ore and coal into bars.</p>' +
        '<p>🪣 <b>Well</b>: a settler draws buckets of water and carriers bring them to the Bakery. One Well is enough for two Bakeries.</p>' +
        '<p>🚧 <b>Palisade</b>: choose where it starts and where it ends, and go on from there to the next corner. Your settlers walk through a <b>Gate</b>. Enemies stay outside until they have broken through. Tap a piece to rebuild the <b>whole wall in stone</b>: 2 stone for each piece, three times as strong.</p>' +
        '<p>🛡️ <b>Barracks</b>: choose which soldiers to train and how many. Carriers bring a weapon from the Weaponsmith or a Storehouse. A free settler walks over, practises on dummies, targets or the spear post, and becomes a soldier: your population stays the same. Tap a soldier to select it (double-tap: all of that type, ⚔️: all soldiers, shift-drag or <b>Drag to select</b>: a box), then tap the ground to send them there, or choose <b>Patrol</b>.</p>' +
        '<p>👥 <b>Cottages</b> give room for new settlers. They arrive much faster when you have bread, fish or meat.</p>' +
        '<p>⚖️ <b>Marketplace</b>: choose which goods to sell for gold. Gold buys upgrades and watchtowers.</p>' +
        '<p>📜 Complete the <b>Village Charter</b> to rise in rank and unlock new buildings.</p>' +
        '<p>🖱️ <b>Left- or right-drag</b> to move the view · <b>middle-drag</b>, Q/E or two fingers (twist) to rotate · two fingers up/down to tilt · scroll or pinch to zoom · click to select or build · Space: game speed</p>' +
        '<p class="credits">Builder\'s hammer: edited from “Hammer Wood Fast” by YevashenPillay (freesound.org/s/655916), licensed under CC BY 4.0 (creativecommons.org/licenses/by/4.0).</p></div>' +
        '<div class="mbtns"><button class="btn good" data-act="closeModal">Got it</button></div>');
    }
    confirmNew() {
      this.openModal('<h2>Start a new village?</h2><p>Your current village will be lost forever.</p><div class="mbtns"><button class="btn" data-act="closeModal">Cancel</button><button class="btn bad" data-act="doNew">Start fresh</button></div>');
    }

    /* ---------- HUD ---------- */
    buildResBar() {
      let h = '';
      for (const r of VE.RES_ORDER) h += '<div class="res" id="res_' + r + '" title="' + esc(resTip(r)) + '">' + VE.icon(r, 22) + '<b>0</b></div>';
      $('resBar').innerHTML = h;
      $('goldIco').innerHTML = VE.icon('gold', 24);
      $('popIco').innerHTML = VE.icon('pop', 20);
    }
    refreshHud(force) {
      const g = this.game;
      for (const r of VE.RES_ORDER) {
        const el = $('res_' + r); if (!el) continue;
        const vis = VE.resVisible(g, r);
        if (el.classList.contains('hidden') === vis) el.classList.toggle('hidden', !vis);
        const v = VE.fmt(g.stock[r]);
        const b = el.lastChild; if (b.textContent !== v) b.textContent = v;
        el.classList.toggle('zero', g.stock[r] <= 0);
      }
      $('gold').textContent = VE.fmt(g.gold);
      $('pop').textContent = g.popOf(g.me) + '/' + g.popCap();
      this.foodHud();
      $('rankName').textContent = VE.RANKS[g.rank].name;
      const sig = g.rank + '|' + Math.floor(g.gold / 5) + '|' + VE.RES_ORDER.map(r => Math.min(99, g.avail(r))).join(',') + '|' + this.cat + '|' + this.tool;
      if (force || sig !== this.lastSig.bar) {
        this.lastSig.bar = sig;
        // Only rebuild the DOM when the card set changes; otherwise update in place so a
        // click that is in progress (pointerdown → pointerup) is not lost on a replaced element.
        if (this.lastSig.barStruct !== g.rank + '|' + this.cat || !$('cards').firstChild) this.renderBuildBar();
        else this.updateBuildBar();
      }
      this.buildCounts();
      this.tipHud();
      this.renderQuests(force);
      if (this.army && this.army.size && this.renderArmy) this.renderArmy(force);
      else if (this.sel) this.renderInfo(force);
      if (this.armyHud) this.armyHud();
    }
    toast(text, img) {
      const box = $('toasts');
      if (box.children.length > 3) box.removeChild(box.firstChild);
      const t = document.createElement('div'); t.className = 'toast'; t.textContent = text;
      if (img) t.innerHTML = VE.buildingIcon(img) + ' ' + esc(text.replace(img.icon, '').trim());
      box.appendChild(t);
      setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 500); }, 2600);
    }
    floater(e) {
      if (!VE.playing || this.floaters.length > 40) return;
      const cam = this.view.cam; if (Math.hypot(e.x - cam.tx, e.z - cam.tz) > cam.dist * 1.1) return;
      const d = document.createElement('div'); d.className = 'floater';
      d.innerHTML = (e.icon ? VE.icon(e.icon, 16) : '') + '<b>' + esc(e.text) + '</b>';
      $('floaters').appendChild(d);
      this.floaters.push({ el: d, x: e.x, y: e.y, z: e.z, t: 0 });
    }
    updateFloaters(dt) {
      const cam = this.view.camera, v = new THREE.Vector3(), W = window.innerWidth, H = window.innerHeight;
      this.floaters = this.floaters.filter(f => {
        f.t += dt;
        if (f.t > 1.7) { f.el.remove(); return false; }
        v.set(f.x, f.y + f.t * 0.45, f.z).project(cam);
        f.el.style.transform = 'translate(' + ((v.x + 1) / 2 * W) + 'px,' + ((1 - v.y) / 2 * H) + 'px) translate(-50%,-50%)';
        f.el.style.opacity = f.t < 1.2 ? 1 : 1 - (f.t - 1.2) / 0.5;
        return true;
      });
    }
    update(dt) {
      this.keyPan(dt);
      this.updateFloaters(dt);
      if (this.selRing.visible) { const s = 1 + Math.sin(performance.now() * 0.005) * 0.04; this.selRing.material.opacity = 0.65 + Math.sin(performance.now() * 0.006) * 0.25; void s; }
      if (VE.Mining) {
        const mineTool = this.tool && VE.DEFS[this.tool] && VE.DEFS[this.tool].mountain, mineSel = this.sel && this.sel.def.mountain;
        VE.Mining.tick(this.game, dt, !!(mineTool || mineSel || this.survey));
      }
      this.hudT = (this.hudT || 0) - dt;
      if (this.hudT <= 0) { this.hudT = 0.3; this.refreshHud(); }
      // prioriteitsmarkering boven een bouwplaats: draait en zweeft
      const t = performance.now() * 0.001;
      for (const b of this.game.buildings) if (b.prioMesh) { b.prioMesh.rotation.y = t * 1.6; b.prioMesh.position.y = b.prioMesh.userData.y0 + Math.sin(t * 2.4) * 0.06; }
    }
  }
  VE.UI = UI;
})(window.VE);
