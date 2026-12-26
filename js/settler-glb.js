/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Dorpelingen uit Blender (public/models/settler.glb): gedeeld rig + losse delen + animatieclips.

   Rendering: elk deel (lichaam, gezicht, kapsel, hoed, arm, been, easter egg …) is één InstancedMesh
   voor ALLE bewoners, met het gedeelde vertex-color-materiaal. Per bewoner wordt de Blender-animatie
   op de CPU gesampled (10 rig-nodes) en in de instance-matrices verwerkt. Zo blijft het aantal draw
   calls klein en vast, ook met honderden bewoners. Kleuren per bewoner via instanceColor ('Tint').

   Gedrag: dezelfde spelstatus als de oude renderer (s.act / s.ap, s.carry, s.moving / s.wp, s.mode,
   s.role, s.tool, s.hidden). De ritmes van de werkclips volgen de vaste periodes uit de simulatie,
   zodat de klap en het geluid samenvallen.

   Fallback: laadt de GLB niet, dan blijft VE.SettlerRender (procedureel) in gebruik. */
'use strict';
(function (VE) {
  const URL = 'public/models/settler.glb' + (VE.VERSION ? '?v=' + VE.VERSION : '');
  const S = 1.28;                     // zelfde schaal als de oude dorpelingen
  const TAU = Math.PI * 2;
  // perioden (s) van de werkbewegingen in de simulatie (zie oude SettlerRender.toolAngle / sim.js)
  const ACT_PERIOD = { hoe: 0.65, chop: 0.75, pick: 0.6, hammer: 0.45, harvest: TAU / 6, dig: TAU / 5, sow: TAU / 5, fish: TAU / 1.4, hunt: 1.8,
    slash: 0.9, cleave: 1.35, stab: 0.5, thrust: 1.05, shoot: 1.9, xbow: 2.6,           // oefenen in de kazerne (VE.DRILL_PERIOD)
    saw: 1 };                                                                             // zagen: s.ap is de slagfase zelf (js/sawmill-fx.js)
  /* Soldaten: kleur van het lijf per type, helm of kap (vervangt de hoed) en uitrusting (vaste kleuren).
     Wapens komen uit items.glb: in de rechterhand ('tool'), boog en tweede dolk links ('toolL').
     HOLD: f = greep als deel van de lengte (vanaf het handvat), s = schaal in de hand. */
  const KIT = {
    swordsman: { col: 0x3d63b0, helm: 'helm_nasal', torso: ['mail', 'tabard'], armL: 'shield_round' },
    archer: { col: 0x4f7d34, helm: 'hood_archer', torso: ['quiver'], bracer: true },
    spearman: { col: 0xb0503a, helm: 'helm_plume', torso: ['mail', 'tabard'], armL: 'shield_kite' },
    dagger: { col: 0x5a4670, helm: 'hood_rogue', torso: ['sheaths'], bracer: true },
    axeman: { col: 0x9a6a32, helm: 'helm_fur', torso: ['fur'], bracer: true },
    crossbowman: { col: 0x2f7f86, helm: 'helm_brim', torso: ['tabard', 'boltcase'] },
    arquebusier: { col: 0x8a3a2a, helm: 'helm_brim', torso: ['tabard', 'boltcase'], bracer: true },   // ketelhoed en kruittas
    cannon: { col: 0x4a4f58, helm: 'hood_archer', torso: ['fur'] }                                       // kanonnier: leren schort en kap
  };
  for (const t in KIT) KIT[t].c = new THREE.Color(KIT[t].col);
  VE.SOLDIER_KIT = KIT;
  const HOLD = { sword: { f: 0.14, s: 0.95 }, dagger: { f: 0.16, s: 1.0 }, spear: { f: 0.36, s: 1.6 }, battleaxe: { f: 0.1, s: 1.15 },
    bow: { f: 0.5, s: 1.2, left: true }, crossbow: { f: 0.28, s: 1.1, xbow: true },
    arquebus: { f: 0.3, s: 1.1, xbow: true }, cannon: { none: true } };   // het kanon staat naast de kanonnier (js/cannon.js)
  // werkclip die (nog) niet in settler.glb zit: een clip die erop lijkt
  const ACT_ALIAS = { hunt: 'sow' };
  const BLEND = 0.18;                 // overvloeitijd tussen clips (s)
  const CORPSE_T = 5.5;               // zo lang blijft een gevallen soldaat liggen (s), de laatste 1.2 s zakt hij weg
  const LOD_FAR = 24;                 // verder dan dit (camera-afstand): geen eggs/baarden, halve animatie-update

  // kleuren (wit 'Tint'-materiaal × deze kleuren)
  const C = h => new THREE.Color(h);
  const SKIN = [0xf6d2b0, 0xeec29a, 0xe2b089, 0xd9a47e, 0xb98563, 0x8d5f43].map(C);
  const HAIR = [0x6b4423, 0x2e2018, 0xd9a441, 0xb8582a, 0xb3aea6, 0x4a2e1a, 0xe8d8b0].map(C);
  const PANTS = [0x5a4030, 0x4a566c, 0x6e5c3a, 0x44503a, 0x6a3a3a].map(C);
  const BOOTS = [0x4a3020, 0x3a2a1e, 0x5e3c24].map(C);
  const SOCK_FUN = [0xd8402f, 0x3f7fbf, 0x6aaa3e, 0xf2c230].map(C);
  const WHITE = new THREE.Color(1, 1, 1);

  // hoed per beroep (deelnaam zonder 'head__')
  const HAT = {
    carrier: 'hat_straw', builder: 'hat_hood', woodcutter: 'hat_beanie', forester: 'hat_feather', mason: 'hat_helmet',
    farmer: 'hat_wide', miller: 'hat_floppy', baker: 'hat_toque', fisher: 'hat_souwester', vintner: 'hat_beret',
    merchant: 'hat_bycocket', innkeeper: 'hat_bandana', sawyer: 'hat_flatcap', guard: 'hat_kettle', hunter: 'hat_feather', swineherd: 'hat_straw', butcher: 'hat_flatcap', miner: 'hat_helmet', smelter: 'hat_bandana', blacksmith: 'hat_bandana',
    recruit: 'hat_beanie', soldier: 'hat_kettle'
  };
  const APRON = new Set(['baker', 'butcher', 'miller', 'innkeeper', 'sawyer', 'smelter', 'blacksmith']);
  /* Easter eggs: ~13% van de bewoners krijgt er één (vast per bewoner en beroep).
     part: extra deel; hat/beard: vervangt hoed/baard; fx: speciaal effect. roles: alleen voor die beroepen. */
  const EGGS = [
    { id: 'socks', fx: 'socks' },                                         // twee verschillende sokken/laarzen
    { id: 'bigmustache', beard: 'egg_bigmustache', roles: ['woodcutter'] },
    { id: 'carrot', part: 'head__egg_carrot', roles: ['farmer'] },
    { id: 'duck', part: 'head__egg_duck' },
    { id: 'pencil', part: 'head__egg_pencil', roles: ['builder', 'sawyer'] },
    { id: 'tilt', fx: 'tilt', roles: ['mason'] },                         // scheef hangende helm
    { id: 'teddy', part: 'torso__egg_teddy' },
    { id: 'toque', hat: 'egg_tall_toque', roles: ['baker'] },
    { id: 'logo', part: 'torso__egg_logo' },                              // verstopt Brakeco-logo
    { id: 'monocle', part: 'head__egg_monocle', roles: ['merchant', 'carrier', 'innkeeper', 'vintner'] },
    // eigen vondsten
    { id: 'bee', part: 'head__egg_bee', fx: 'bee' },                      // bijtje dat rond het hoofd zoemt
    { id: 'snail', part: 'head__egg_snail' },                             // slakje lift mee op de hoed
    { id: 'nest', part: 'head__egg_nest' },                               // vogelnestje met eitjes op de hoed
    { id: 'frog', part: 'torso__egg_frog' },                              // kikker op de schouder
    { id: 'eyepatch', part: 'head__egg_eyepatch', roles: ['fisher', 'carrier'] },
    { id: 'bandaid', part: 'head__egg_bandaid', roles: ['woodcutter', 'builder', 'mason'] },   // pleister op de neus
    { id: 'flower', part: 'head__egg_flower' },                           // bloemetje in de hoedband
    { id: 'spoon', part: 'head__egg_spoon', roles: ['innkeeper', 'baker', 'carrier'] },        // lepel in de hoed
    { id: 'quill', part: 'head__egg_quill', roles: ['merchant', 'guard'] },                    // ganzenveer achter het oor
    { id: 'nightcap', hat: 'egg_nightcap', roles: ['carrier'] },          // vergeten de slaapmuts af te zetten
    { id: 'braid', beard: 'egg_braid' },                                  // gevlochten baard met strikje
    { id: 'lantern', part: 'torso__egg_lantern', roles: ['guard', 'miller', 'carrier'] },
    { id: 'horseshoe', part: 'torso__egg_horseshoe' },                    // gelukshoefijzer aan de riem
    { id: 'apple', part: 'torso__egg_apple' },                            // appeltje voor onderweg
    { id: 'cheese', part: 'torso__egg_cheese', roles: ['miller', 'farmer', 'carrier'] },
    { id: 'leek', part: 'torso__egg_leek', roles: ['carrier', 'farmer'] },                     // prei uit de rugzak
    { id: 'patch', part: 'legR__egg_patch' }                              // roze lap op de knie
  ];
  const EGG_RATE = 13;                // procent
  /* Visser: eigen gezicht, baard, muts, tuniek, opgerolde mouwen, laarzen en een hengel in drie delen
     (settler.glb, delen *_fisher, tool__rod_a/b/c, tool__fist, toolL__fist). Broek: bruin. */
  const FISHER_PANTS = C(0x5a4030);
  const FISH_CLIP = { cast: 'fish_cast', wait: 'fish_wait', bite: 'fish_wait', strike: 'fish_strike', reel: 'fish_reel', land: 'fish_land' };

  const hash = (a, b) => { let h = Math.imul((a + 1) ^ Math.imul(b + 7, 0x9e3779b1), 2654435761) >>> 0; h ^= h >>> 15; return Math.imul(h, 0x85ebca6b) >>> 0; };

  /* ---------------- laden en voorbereiden ---------------- */
  function prepare(gltf) {
    const scene = gltf.scene;
    scene.updateMatrixWorld(true);
    // rig-nodes: ouders eerst
    const nodes = [], idx = {};
    const walk = o => {
      if (o.name && o.name.indexOf('rig_') === 0) {
        const name = o.name.slice(4);
        idx[name] = nodes.length;
        let p = o.parent; while (p && !(p.name && p.name.indexOf('rig_') === 0)) p = p.parent;
        nodes.push({ name: name, parent: p ? idx[p.name.slice(4)] : -1, pos: o.position.clone(), quat: o.quaternion.clone(),
          restWorld: o.matrixWorld.clone() });
      }
      for (const c of o.children) walk(c);
    };
    walk(scene);
    if (!nodes.length) throw new Error('geen rig_-nodes in settler.glb');
    /* Rustpose zelf bepalen: de exporter laat de rig-nodes in de pose van de laatst geëvalueerde
       NLA-track staan (niet in rust). De delen zijn in rust gemodelleerd: geen rotatie, posities
       uit de idle-clip op t = 0 (of de nodepositie als die ontbreekt). */
    const idleClip = gltf.animations.find(a => a.name === 'idle');
    for (const n of nodes) {
      const tr = idleClip && idleClip.tracks.find(t => t.name === 'rig_' + n.name + '.position');
      if (tr) n.pos.set(tr.values[0], tr.values[1], tr.values[2]);
      n.quat.identity();
    }
    for (const n of nodes) {
      const local = new THREE.Matrix4().compose(n.pos, n.quat, new THREE.Vector3(1, 1, 1));
      n.restWorld = n.parent < 0 ? local : new THREE.Matrix4().multiplyMatrices(nodes[n.parent].restWorld, local);
    }
    // delen: '<node>__<naam>' → geometrie in de lokale ruimte van die rig-node
    const parts = {};
    const inv = new THREE.Matrix4();
    scene.traverse(o => {
      // alleen hele delen: direct onder de scène of onder de armature (bij meerdere materialen maakt GLTFLoader
      // kind-meshes aan; die zitten in het deel zelf). Skinned delen staan in bindpose = rustpose.
      const par = o.parent;
      if (!par || par.isBone || (par !== scene && par.name && par.name.indexOf('__') >= 0)) return;
      if (!o.name || o.name.indexOf('__') < 0 || o.name.indexOf('rig_') === 0 || o.isBone) return;
      const [node, name] = o.name.split('__');
      if (idx[node] === undefined || parts[o.name]) return;
      const geo = VE.bakeGlbNode(o, 90 + Object.keys(parts).length);
      if (!geo) return;
      inv.copy(nodes[idx[node]].restWorld).invert();
      geo.applyMatrix4(inv);
      geo.computeBoundingSphere();
      parts[o.name] = { node: idx[node], geo: geo, name: name };
    });
    // clips: per node een interpolant voor positie en rotatie
    const clips = {};
    addClips(clips, gltf.animations, idx, nodes.length);
    for (const name in SYNTH) if (!clips[name]) clips[name] = synthClip(SYNTH[name], nodes, idx);
    return { nodes: nodes, idx: idx, parts: parts, clips: clips };
  }
  /* Werkclips die (nog) niet in settler.glb zitten: zelfde opbouw als clip() in tools/blender/lib/ve_rig.py
     (hoeken rx/ry/rz in game-assen, volgorde R = Ry·Rz·Rx; dy = extra hoogte; 'tool' als hoek t.o.v. het lijf).
     Komt er later een clip met dezelfde naam in de GLB, dan wint die. */
  const SYNTH = {
    // zager met handzaag (js/sawmill-fx.js): t = 0 arm achter (eind van de trek), t = 0.5 arm voor (eind van de duw).
    // Linkerhand op de stam, gebukt over de zaagbok, blik op de snede.
    saw: { frames: 20, keys: [
      [0.0, { armR: { rx: -0.38, rz: 0.12 }, tool: { rx: 1.5 }, armL: { rx: -0.85, rz: -0.32 }, torso: { rx: 0.16, ry: 0.1 },
        head: { rx: 0.22, ry: -0.1 }, hips: { dy: -0.006 }, legR: { rx: -0.3 }, legL: { rx: 0.22 } }],
      [0.5, { armR: { rx: -1.3, rz: 0.05 }, tool: { rx: 1.95 }, armL: { rx: -0.85, rz: -0.32 }, torso: { rx: 0.27, ry: -0.04 },
        head: { rx: 0.26, ry: -0.06 }, hips: { dy: -0.01 }, legR: { rx: -0.34 }, legL: { rx: 0.26 } }],
      [1.0, null]                                                                         // = t 0 (cyclisch)
    ] }
  };
  function synthClip(def, nodes, idx) {
    const keys = def.keys.map(k => [k[0], k[1] || def.keys[0][1]]), dur = def.frames / 24;
    const e = new THREE.Euler(), q = new THREE.Quaternion(), per = nodes.map(() => ({ p: null, q: null }));
    for (const name in idx) {
      const n = nodes[idx[name]], times = [], qv = [], pv = [];
      let used = false;
      for (const [t, d] of keys) {
        let v = d[name] || {};
        if (v.rx !== undefined || v.ry !== undefined || v.rz !== undefined || v.dy) used = true;
        if (name === 'tool' && d.armR) v = Object.assign({}, v, { rx: (v.rx || 0) - (d.armR.rx || 0) });
        if (name === 'toolL' && d.armL) v = Object.assign({}, v, { rx: (v.rx || 0) - (d.armL.rx || 0) });
        e.set(v.rx || 0, v.ry || 0, v.rz || 0, 'YZX'); q.setFromEuler(e);
        times.push(t * dur); qv.push(q.x, q.y, q.z, q.w); pv.push(n.pos.x, n.pos.y + (v.dy || 0), n.pos.z);
      }
      if (!used) continue;
      per[idx[name]] = { q: new THREE.QuaternionKeyframeTrack('q', times, qv).createInterpolant(), p: new THREE.VectorKeyframeTrack('p', times, pv).createInterpolant() };
    }
    return { dur: dur, per: per, synth: true };
  }
  /* clips (ook uit combat.glb: zelfde skelet, alleen animaties) op botnaam koppelen */
  function addClips(clips, anims, idx, nn) {
    for (const clip of anims) {
      const per = []; for (let i = 0; i < nn; i++) per.push({ p: null, q: null });
      for (const tr of clip.tracks) {
        const dot = tr.name.lastIndexOf('.'), nodeName = tr.name.slice(0, dot), prop = tr.name.slice(dot + 1);
        const id = idx[nodeName.replace(/^rig_/, '')];
        if (id === undefined) continue;
        if (prop === 'quaternion') per[id].q = tr.createInterpolant();
        else if (prop === 'position') per[id].p = tr.createInterpolant();
      }
      clips[clip.name] = { dur: clip.duration, per: per };
    }
  }

  /* ---------------- renderer ---------------- */
  const _m = new THREE.Matrix4(), _l = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(),
    _p = new THREE.Vector3(), _s = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler(),
    _cam = new THREE.Vector3(), _rz = new THREE.Matrix4(), _ry = new THREE.Matrix4(), _sv = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const _ma = new THREE.Matrix4(), _mb = new THREE.Matrix4(), _mc = new THREE.Matrix4(), _mt = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _fistL = new THREE.Matrix4(),
    _sh = new THREE.Vector3(), _ho = new THREE.Vector3(), _r0 = new THREE.Vector3(), _rd = new THREE.Vector3(), _tg = new THREE.Vector3(), _dir = new THREE.Vector3(),
    _tip = new THREE.Vector3(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _fx = new THREE.Vector3(), _fz = new THREE.Vector3(), _fy = new THREE.Vector3();
  const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere(new THREE.Vector3(), 2.5);   // 2.5: ruim, ook voor speren en schaduwen aan de rand

  const SANTA_RED = new THREE.Color(0xe0242c);
  class SettlerRenderGLB {
    constructor(root, A, cap) {
      // grote wereld: plek voor drie volle dorpen
      cap = cap || (VE.N > 64 ? 520 : 200); this.cap = cap; this.root = root; this.A = A;
      this.mat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 6, specular: 0x141414 });
      this.meshes = [];
      const mk = (geo, n, shadow) => {
        const m = new THREE.InstancedMesh(geo, this.mat, n);
        // alle meshes met dit materiaal krijgen instanceColor (three.js r128, zie VE-001)
        m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
        m.count = 0; m.castShadow = shadow; m.receiveShadow = false; m.frustumCulled = false; m.visible = false;
        root.add(m); this.meshes.push(m);
        return m;
      };
      const SHADOW = /^(torso__body|torso__tunic|head__face|head__hat|head__hair_long|legR__leg|armR__sleeve|head__egg_tall|head__egg_night|tool__rod_a)/;
      this.part = {};
      for (const k in A.parts) {
        const pairs = /^(legR__leg|legR__boot|legR__boot_tall|armR__sleeve|armR__sleeve_rolled|armR__forearm|armR__hand|armR__bracer)$/.test(k);   // links + rechts
        this.part[k] = { mesh: mk(A.parts[k].geo, pairs ? cap * 2 : cap, SHADOW.test(k)), node: A.parts[k].node, n: 0 };
      }
      this.tools = {};
      for (const t of ['axe', 'hammer', 'pick', 'spade', 'hoe', 'scythe', 'sickle', 'rod', 'net', 'saw', 'cleaver']) this.tools[t] = { mesh: mk(VE.toolGeo(t), 100, true), n: 0 };
      this.items = {};
      for (const r of VE.RES_ORDER) this.items[r] = { mesh: mk(VE.itemGeo(r), 140, true), n: 0 };
      // vis in de hand of bij dragers: vier soorten (0 = karper = items.fish)
      this.fishSp = [null, 1, 2, 3].map(i => i ? { mesh: mk(VE.fishGeo(i), 60, true), n: 0 } : this.items.fish);
      // visser met hengel, lijn en dobber (js/fishing.js); alleen als settler.glb de visserdelen heeft
      this.fisherOK = !!(A.parts.tool__rod_a && A.parts.tool__rod_c && A.parts.head__face_fisher && A.clips.fish_wait && VE.FishingRender);
      if (this.fisherOK) {
        const bb = k => { const g = A.parts[k].geo; g.computeBoundingBox(); return g.boundingBox; };
        this.rodJ1 = bb('tool__rod_b').min.y + 0.002; this.rodJ2 = bb('tool__rod_c').min.y + 0.002; this.rodTip = bb('tool__rod_c').max.y - 0.001;
        this.fr = new VE.FishingRender(root, this.mat);
      }
      // wapens in de hand van rekruten en soldaten (dolkvechters dragen er twee)
      this.weapons = {};
      for (const r of VE.WEAPONS || []) this.weapons[r] = { mesh: mk(VE.itemGeo(r), r === 'dagger' ? cap * 2 : cap, true), n: 0 };
      this.gv = VE.itemGeoVer || 0; this.grips = {};
      this._oc = {};
      this.ownerCol = pid => this._oc[pid] || (this._oc[pid] = new THREE.Color(VE.game && VE.game.players[pid] ? VE.game.players[pid].color : 0xffffff));
      this.roleCol = {};
      for (const r in VE.ROLES) this.roleCol[r] = [C(VE.ROLES[r][0]), C(VE.ROLES[r][1])];
      const N = A.nodes.length;
      this.N = N;
      this.world = []; for (let i = 0; i < N; i++) this.world.push(new THREE.Matrix4());
      this.frame = 0; this.quality = 1; this.ft = 16; this.lastT = 0; this.slowT = 0; this.fastT = 0;
      this.stats = { settlers: 0, instances: 0, drawn: 0 };
      this.corpses = []; this.ghosts = [];
    }
    /* een gevallen soldaat (uit combatTick → killSoldier): een kopie die alleen nog in beeld is */
    addCorpse(s) {
      if (this.corpses.length >= 60) this.corpses.shift();
      const c = { id: s.id, x: s.x, z: s.z, y: s.y || 0, rot: s.rot, owner: s.owner, mode: 'soldier', role: s.role, weapon: s.weapon,
        sol: { t: s.sol.t, hp: 0 }, _look: s._look, _pose: s._pose, _from: s._from, _blend: 0, _clip: s._clip, _dead: 0, wp: 0 };
      this.corpses.push(c);
    }
    dispose() { for (const m of this.meshes) this.root.remove(m); if (this.fr) this.fr.dispose(); }

    /* vast uiterlijk per bewoner (beroep kan wisselen: hoed/eggs volgen het huidige beroep) */
    look(s) {
      if (s._look) return s._look;
      const h = hash(s.id, 11);
      return (s._look = {
        body: (h % 5 < 2) ? 'round' : 'slim',
        face: ['face_a', 'face_b', 'face_c'][(h >>> 3) % 3],
        hair: [null, 'hair_short', 'hair_short', 'hair_long', 'hair_curly', 'hair_ponytail'][(h >>> 5) % 6],
        beard: [null, null, null, 'beard_mustache', 'beard_full', 'beard_goatee'][(h >>> 8) % 6],
        skin: SKIN[(h >>> 11) % SKIN.length], hairC: HAIR[(h >>> 14) % HAIR.length],
        pants: PANTS[(h >>> 17) % PANTS.length], boots: BOOTS[(h >>> 19) % BOOTS.length],
        sx: 0.93 + ((h >>> 21) % 8) * 0.02, sy: 0.94 + ((h >>> 24) % 6) * 0.025,
        apronLike: (h >>> 27) % 7 === 0, h2: hash(s.id, 97)
      });
    }
    egg(s, look, role) {
      if (s._eggForce) return EGGS.find(e => e.id === s._eggForce) || null;   // alleen voor tests/screenshots
      if (look.h2 % 100 >= EGG_RATE) return null;
      const ok = EGGS.filter(e => !e.roles || e.roles.indexOf(role) >= 0);
      return ok[(look.h2 >>> 8) % ok.length];
    }

    /* clip + tijd voor deze bewoner, volgens de spelstatus */
    choose(s, T) {
      const clips = this.A.clips;
      // soldaten in gevecht: gevechtsclips uit combat.glb (gaan voor de oefenbewegingen)
      if (s.mode === 'soldier' && s.sol && clips.c_stance) {
        const o = s.sol, st = VE.COMBAT_STYLE && VE.COMBAT_STYLE[o.t];
        if (s._dead !== undefined) return ['c_death', Math.min(s._dead, clips.c_death.dur - 0.001)];
        if (o.swc && clips[o.swc]) return [o.swc, Math.min(o.sw / o.swd, 0.999) * clips[o.swc].dur];        // aanval: klap op het juiste moment
        if (o.rxc && clips[o.rxc]) return [o.rxc, Math.min(o.rxt, clips[o.rxc].dur - 0.001)];                 // geraakt, schild, pareren
        if (o.vic > 0) return ['c_victory', Math.min(1.25 - o.vic, 1.249) / 1.25 * clips.c_victory.dur];
        if ((o.eng || (o.ord === 'attack' && o.tb && !s.moving)) && st) {
          if (s.moving) return ['c_run', (((s.wp / TAU) % 1) + 1) % 1 * clips.c_run.dur];
          const sc = clips[st.stance] ? st.stance : 'c_stance';
          return [sc, (T + s.id * 0.71) % clips[sc].dur];
        }
      }
      // visser: een clip per fase van de visbeurt, lopen met de hengel (en de vangst in de linkerhand)
      if (this.fisherOK && s.role === 'fisher' && s.mode !== 'soldier') {
        if (s.act === 'fish') {
          const ph = s._fph = VE.fishPhase(s, s._fph), c = FISH_CLIP[ph.ph], d = clips[c].dur;
          if (ph.ph === 'wait' || ph.ph === 'bite') return [c, (ph.t + s.id * 1.37) % d];
          if (ph.ph === 'reel') return [c, (ph.t * 1.7) % d];
          return [c, Math.min(ph.k, 0.999) * d];
        }
        s._fph = null;
        if (s.tool === 'rod') {
          const c = s.carry === 'fish' ? 'fish_walk_fish' : 'fish_walk';
          if (s.moving) return [c, (((s.wp / TAU) % 1) + 1) % 1 * clips[c].dur];
          if (s.carry === 'fish') return [c, clips[c].dur * 0.25];
        }
      }
      const act = s.act && !clips[s.act] ? ACT_ALIAS[s.act] : s.act;
      if (act && clips[act]) {
        const P = ACT_PERIOD[s.act] || clips[act].dur;
        return [act, ((s.ap % P) / P) * clips[act].dur];
      }
      if (s.carry) {
        if (s.moving) return ['carry', ((s.wp / TAU) % 1) * clips.carry.dur];
        return ['carry_idle', (T + s.id * 0.37) % clips.carry_idle.dur];
      }
      if (s.mode === 'soldier' && clips.march) {
        if (s.moving) return ['march', (((s.wp / TAU) % 1) + 1) % 1 * clips.march.dur];
        return ['guard', (T + s.id * 1.37) % clips.guard.dur];
      }
      if (s.moving) return ['walk', (((s.wp / TAU) % 1) + 1) % 1 * clips.walk.dur];
      // stilstaan: rustig ademen en rondkijken, af en toe een eigen gebaar
      const tt = T + s.id * 3.1, win = Math.floor(tt / 7), into = tt - win * 7, r = hash(win, s.id) % 100;
      let v = null;
      if (s.mode === 'idle' && !s.tool) v = r < 12 ? 'idle_hat' : r < 22 ? 'wave' : r < 29 ? 'cheer' : null;
      else if (r < 10) v = 'idle_hat';
      if (v && clips[v] && into < clips[v].dur) return [v, into];
      return ['idle', (T + s.id * 1.37) % clips.idle.dur];
    }

    /* greep van een wapen: item ligt langs x (punt +x); in de hand wijst het langs de y van de handnode */
    grip(r) {
      const g0 = this.grips[r]; if (g0) return g0;
      const H = HOLD[r] || { f: 0.2, s: 1 }, geo = VE.itemGeo(r);
      geo.computeBoundingBox();
      const bb = geo.boundingBox, gx = bb.min.x + (bb.max.x - bb.min.x) * H.f;
      const M = new THREE.Matrix4(), T = new THREE.Matrix4().makeTranslation(-gx, 0, 0), Sc = new THREE.Matrix4().makeScale(H.s, H.s, H.s);
      if (H.xbow) M.makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0));   // kolf langs de arm, boog dwars
      else M.makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1));            // kling omhoog, plat opzij
      M.multiply(Sc).multiply(T);
      return (this.grips[r] = M);
    }
    putWeapon(r, node) {
      const w = this.weapons[r]; if (!w || !node || w.n >= w.mesh.instanceMatrix.count) return;
      _ry.multiplyMatrices(node, this.grip(r)); w.mesh.setMatrixAt(w.n++, _ry);
    }

    /* linkerarm naar een punt (hengel of vis) richten: de arm is één star deel, dus zoeken we op de hengel het
       punt op armlengte van de schouder (bol ∩ lijn). Geeft de matrix voor de linkervuist, of null (onbereikbaar:
       de arm blijft in de clip-houding). rod = wereldmatrix van de rechterhand (hengel langs y). */
    ikArmL(s, W, I, target, rod) {
      const P = s._pose, iA = I.armL, iT = I.toolL;
      if (iA === undefined || iT === undefined) return null;
      _inv.copy(W[I.torso]).invert();
      const oA = iA * 7, oT = iT * 7;
      _sh.set(P[oA], P[oA + 1], P[oA + 2]);
      _ho.set(P[oT], P[oT + 1], P[oT + 2]);
      const L = _ho.length();
      let stretch = 1;
      if (rod) {
        _r0.setFromMatrixPosition(rod).applyMatrix4(_inv);
        _rd.set(0, 1, 0).transformDirection(rod).transformDirection(_inv);
        _dir.subVectors(_r0, _sh);
        const b = _dir.dot(_rd), c = _dir.lengthSq() - L * L, disc = b * b - c, lo = 0.035, hi = 0.16, pref = 0.085;
        let t = -1;
        if (disc >= 0) {
          const q = Math.sqrt(disc), t1 = -b - q, t2 = -b + q;
          const ok1 = t1 >= lo && t1 <= hi, ok2 = t2 >= lo && t2 <= hi;
          if (ok1 || ok2) t = ok1 && ok2 ? (Math.abs(t1 - pref) < Math.abs(t2 - pref) ? t1 : t2) : ok1 ? t1 : t2;
        }
        if (t < 0) {
          // net buiten bereik: dichtstbijzijnde punt op de hengel nemen en de arm iets oprekken (max. 40%)
          t = Math.min(hi, Math.max(lo, -b));
          _tg.copy(_rd).multiplyScalar(t).add(_r0);
          stretch = Math.max(1, _tg.distanceTo(_sh) / L);
          if (stretch > 1.4) return null;
        }
        _tg.copy(_rd).multiplyScalar(t).add(_r0);
      } else {
        _tg.copy(target).applyMatrix4(_inv);
        const d = _tg.distanceTo(_sh);
        if (d > L * 1.06 || d < L * 0.4) return null;
        if (d > L) _tg.sub(_sh).multiplyScalar(L / d).add(_sh);
      }
      _dir.subVectors(_tg, _sh).normalize();
      _qa.setFromUnitVectors(_fy.copy(_ho).normalize(), _dir);
      _l.compose(_sh, _qa, _sv.set(1, stretch, 1)); W[iA].multiplyMatrices(W[I.torso], _l);
      s._ikS = stretch;
      _qb.set(P[oT + 3], P[oT + 4], P[oT + 5], P[oT + 6]);
      _l.compose(_ho, _qb, _one); W[iT].multiplyMatrices(W[iA], _l);
      if (!rod) return W[iT];
      _qa.setFromUnitVectors(UP, _rd);                         // vuist om de hengel
      _l.compose(_tg, _qa, _one);
      return _fistL.multiplyMatrices(W[I.torso], _l);
    }

    sample(name, t, out) {
      const c = this.A.clips[name], nodes = this.A.nodes;
      for (let i = 0; i < this.N; i++) {
        const o = i * 7, pc = c.per[i];
        if (pc.p) { const v = pc.p.evaluate(t); out[o] = v[0]; out[o + 1] = v[1]; out[o + 2] = v[2]; }
        else { out[o] = nodes[i].pos.x; out[o + 1] = nodes[i].pos.y; out[o + 2] = nodes[i].pos.z; }
        if (pc.q) { const v = pc.q.evaluate(t); out[o + 3] = v[0]; out[o + 4] = v[1]; out[o + 5] = v[2]; out[o + 6] = v[3]; }
        else { const q = nodes[i].quat; out[o + 3] = q.x; out[o + 4] = q.y; out[o + 5] = q.z; out[o + 6] = q.w; }
      }
    }

    /* de vangst in de linkerhand van de visser (matrix in _mt) */
    fishPose(s, W, I, look, T) {
      _fx.set(0, 0, 1).transformDirection(W[I.torso]); _fy.set(0, 1, 0).transformDirection(W[I.torso]);
      _fz.crossVectors(_fx, _fy).normalize(); _fy.crossVectors(_fz, _fx).normalize();
      _mt.makeBasis(_fx, _fy, _fz); _l.makeRotationY(-0.5); _mt.multiply(_l); _l.makeRotationZ(-0.35 + Math.sin(T * 9 + s.id) * 0.06); _mt.multiply(_l);
      const sc = VE.ITEM_SCALE * 0.85 * S * look.sx; _mt.scale(_sv.set(sc, sc, sc));
      _mt.setPosition(_sv.setFromMatrixPosition(W[I.toolL]));
    }

    put(key, M, col) {
      const p = this.part[key]; if (!p) return;
      if (p.n >= p.mesh.instanceMatrix.count) return;
      p.mesh.setMatrixAt(p.n, M); p.mesh.setColorAt(p.n, col || WHITE); p.n++;
    }

    render(settlers) {
      const A = this.A, nodes = A.nodes, N = this.N, T = VE.uTime.value;
      const now = performance.now();
      let fdt = 1 / 60;
      if (this.lastT) { const dt = now - this.lastT; fdt = Math.min(dt, 100) / 1000; this.ft += (Math.min(dt, 100) - this.ft) * 0.05; this.adapt(dt); }
      this.lastT = now; this.frame++;
      for (const k in this.part) this.part[k].n = 0;
      for (const k in this.tools) this.tools[k].n = 0;
      for (const k in this.items) this.items[k].n = 0;
      for (const k in this.weapons) this.weapons[k].n = 0;
      for (let i = 1; i < 4; i++) this.fishSp[i].n = 0;
      if (this.fr) this.fr.begin();
      if ((VE.itemGeoVer || 0) !== this.gv) {                           // goederen uit Blender later binnen
        this.gv = VE.itemGeoVer || 0; this.grips = {};
        for (const k in this.items) this.items[k].mesh.geometry = VE.itemGeo(k);
        for (const k in this.weapons) this.weapons[k].mesh.geometry = VE.itemGeo(k);
        for (let i = 1; i < 4; i++) this.fishSp[i].mesh.geometry = VE.fishGeo(i);
      }
      const cam = VE.view && VE.view.camera; if (cam) _cam.copy(cam.position);
      // buiten beeld: niet sampelen en niet tekenen (scheelt veel bij grote legers)
      const cull = !!(cam && this.cull !== false);
      if (cull) { _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm); }
      let count = 0, culled = 0;
      // gevallen soldaten: c_death afspelen, even blijven liggen, dan wegzakken (alleen beeld)
      let list = settlers;
      if (this.corpses.length) {
        this.corpses = this.corpses.filter(c => (c._dead += fdt) < CORPSE_T);
        list = settlers.concat(this.corpses);
      }
      for (const s of list) {
        if (s.hidden || count >= this.cap) continue;
        count++;
        if (cull) { _sph.center.set(s.x, (s.y || 0) + 0.4, s.z); if (!_fr.intersectsSphere(_sph)) { culled++; continue; } }
        const look = this.look(s);
        const role = s.mode === 'build' ? 'builder' : (s.mode === 'work' || s.mode === 'goWork' || s.mode === 'train' || s.mode === 'soldier') ? s.role : 'carrier';
        const kit = s.mode === 'soldier' && s.sol ? KIT[s.sol.t] : null;
        // tegenstanders: soldaten in hun spelerskleur, dorpelingen met een hoed in die kleur (eigen volk: zoals altijd)
        const g0 = VE.game, oc = g0 && g0.skirmish && s.owner !== g0.me ? this.ownerCol(s.owner) : null;
        const base = this.roleCol[role] || this.roleCol.carrier;
        const rc = kit ? (oc ? [oc, oc] : [kit.c, kit.c]) : oc ? [base[0], oc] : base;
        const far = cam ? (s.x - _cam.x) ** 2 + (s.z - _cam.z) ** 2 > LOD_FAR * LOD_FAR : false;
        // ---- pose: clip kiezen, sampelen, overvloeien
        if (!s._pose) { s._pose = new Float32Array(N * 7); s._from = new Float32Array(N * 7); s._blend = 0; s._clip = null; }
        const pick = this.choose(s, T);
        if (pick[0] !== s._clip) {
          if (s._clip) { s._from.set(s._hb ? s._base : s._pose); s._blend = BLEND; }
          s._clip = pick[0];
        }
        const skip = far && this.quality < 1 && ((this.frame + s.id) & 1) && !s._blend && !s.h;   // verre bewoners: halve update
        if (!skip) {
          this.sample(pick[0], pick[1], s._pose);
          if (s._blend > 0) {
            const w = 1 - s._blend / BLEND;
            for (let i = 0; i < N; i++) {
              const o = i * 7, P = s._pose, F = s._from;
              for (let k = 0; k < 3; k++) P[o + k] = F[o + k] + (P[o + k] - F[o + k]) * w;
              _q.set(F[o + 3], F[o + 4], F[o + 5], F[o + 6]); _q2.set(P[o + 3], P[o + 4], P[o + 5], P[o + 6]);
              _q.slerp(_q2, w); P[o + 3] = _q.x; P[o + 4] = _q.y; P[o + 5] = _q.z; P[o + 6] = _q.w;
            }
            s._blend = Math.max(0, s._blend - fdt);          // in echte tijd, ook bij lage framerate
          }
        }
        if (s.h) { (s._base || (s._base = new Float32Array(N * 7))).set(s._pose); s._hb = true; this.handPose(s); } else s._hb = false;                       // oppakken en neerleggen (js/handling-fx.js)
        // ---- wereldmatrices van de rig-nodes
        let lean = 0; if (s.act === 'sow') lean = 0.12;
        _q.setFromAxisAngle(UP, VE.irot(s));
        const sink = s._dead !== undefined ? Math.max(0, s._dead - (CORPSE_T - 1.2)) * 0.22 : 0;
        _m.compose(_p.set(VE.ipos(s, 'x'), VE.ipos(s, 'y') - sink, VE.ipos(s, 'z')), _q, _s.set(S * look.sx, S * look.sy, S * look.sx));
        if (lean) { _l.makeRotationX(lean); _m.multiply(_l); }
        const P = s._pose;
        for (let i = 0; i < N; i++) {
          const o = i * 7;
          _l.compose(_p.set(P[o], P[o + 1], P[o + 2]), _q.set(P[o + 3], P[o + 4], P[o + 5], P[o + 6]), _one);
          this.world[i].multiplyMatrices(nodes[i].parent < 0 ? _m : this.world[nodes[i].parent], _l);
        }
        const W = this.world, I = A.idx;
        // ---- delen plaatsen
        const egg = this.egg(s, look, role);
        const fisher = this.fisherOK && role === 'fisher' && !kit;
        this.put('torso__' + (fisher ? 'tunic_' : 'body_') + look.body, W[I.torso], rc[0]);
        this.put('torso__' + (fisher ? 'beltf_' : 'belt_') + look.body, W[I.torso], WHITE);
        if (!fisher && (APRON.has(role) || (role === 'carrier' && look.apronLike))) this.put('torso__apron', W[I.torso], WHITE);
        this.put('head__' + (fisher ? 'face_fisher' : look.face), W[I.head], look.skin);
        if (fisher) this.put('head__brows_fisher', W[I.head], look.hairC);
        const hair = fisher ? (look.hair || 'hair_short') : look.hair;
        if (hair) this.put('head__' + hair, W[I.head], look.hairC);
        const beard = egg && egg.beard ? egg.beard : fisher ? 'beard_fisher' : look.beard;
        if (beard && !far) this.put('head__' + beard, W[I.head], look.hairC);
        let hat = egg && egg.hat ? egg.hat : fisher ? 'hat_fisher' : (HAT[role] || 'hat_straw');
        const santa = VE.Xmas && VE.Xmas.on && !fisher && !(egg && egg.hat) && (role === 'carrier' || s.id % 3 === 0);   // kerstmuts
        if (santa) hat = 'egg_nightcap';
        if (kit) {
          // soldaat: helm of kap in plaats van de hoed, uitrusting over het lijf, schild aan de linkerarm
          this.put('head__' + kit.helm, W[I.head], WHITE);
          for (const p of kit.torso) this.put('torso__' + p, W[I.torso], WHITE);
          if (kit.armL) this.put('armL__' + kit.armL, W[I.armL], WHITE);
          hat = null;
        } else if (egg && egg.fx === 'tilt') { _rz.makeRotationZ(0.32); _ry.multiplyMatrices(W[I.head], _rz); this.put('head__' + hat, _ry, rc[1]); }
        else this.put('head__' + hat, W[I.head], santa ? SANTA_RED : hat === 'egg_nightcap' ? SOCK_FUN[1] : rc[1]);
        // ---- visser: hengel (drie delen die doorbuigen), lijn en dobber, tweehandige greep
        let fistL = null, holdFish = false;
        if (fisher && s.tool === 'rod') {
          const ph = s.act === 'fish' ? s._fph : null;
          const bend = this.fr.bend(s, ph) + (ph ? 0 : 0.03);
          _ma.copy(W[I.tool]);
          _mt.makeTranslation(0, this.rodJ1, 0); _mb.multiplyMatrices(_ma, _mt); _l.makeRotationX(bend * 0.4); _mb.multiply(_l); _mt.makeTranslation(0, -this.rodJ1, 0); _mb.multiply(_mt);
          _mt.makeTranslation(0, this.rodJ2, 0); _mc.multiplyMatrices(_mb, _mt); _l.makeRotationX(bend * 0.75); _mc.multiply(_l); _mt.makeTranslation(0, -this.rodJ2, 0); _mc.multiply(_mt);
          this.put('tool__rod_a', _ma, WHITE); this.put('tool__rod_b', _mb, WHITE); this.put('tool__rod_c', _mc, WHITE);
          this.put('tool__fist', W[I.tool], look.skin);
          let grab = null;
          if (ph) { _tip.set(0, this.rodTip, 0).applyMatrix4(_mc); grab = this.fr.fisher(s, ph, _tip, W[I.torso], far, fdt); }
          if (grab) fistL = this.ikArmL(s, W, I, grab, null);
          else if (s.carry === 'fish') holdFish = true;
          else if (!s.moving && !(ph && ph.ph === 'cast' && ph.k > 0.12 && ph.k < 0.8)) fistL = this.ikArmL(s, W, I, null, W[I.tool]);
        }
        const inHand = s.carry || (s.h && s.h.r), rodFish = holdFish || (fisher && s.tool === 'rod' && inHand === 'fish');
        if (inHand && !rodFish) this.handItem(s, null);
        else if (rodFish && s.h) { this.fishPose(s, W, I, look, T); if (this.handItem(s, _mt.clone())) holdFish = true; }
        for (const side of ['R', 'L']) {
          if (fisher) {
            this.put('armR__sleeve_rolled', W[I['arm' + side]], rc[0]);
            this.put('armR__forearm', W[I['arm' + side]], look.skin);
            if (side === 'R' && s.tool !== 'rod') this.put('armR__hand', W[I.armR], look.skin);
            if (side === 'L') {
              if (fistL) this.put('toolL__fist', fistL, look.skin);
              else if (holdFish && I.toolL !== undefined) this.put('toolL__fist', W[I.toolL], look.skin);
              else this.put('armR__hand', W[I.armL], look.skin);
            }
            this.put('legR__leg', W[I['leg' + side]], FISHER_PANTS);
            this.put('legR__boot_tall', W[I['leg' + side]], WHITE);
            continue;
          }
          this.put('armR__sleeve', W[I['arm' + side]], rc[0]);
          this.put('armR__hand', W[I['arm' + side]], look.skin);
          if (kit && kit.bracer) this.put('armR__bracer', W[I['arm' + side]], WHITE);
          this.put('legR__leg', W[I['leg' + side]], look.pants);
          const sock = egg && egg.fx === 'socks' ? SOCK_FUN[(side === 'R' ? 0 : 2 + (look.h2 >>> 3) % 2)] : look.boots;
          this.put('legR__boot', W[I['leg' + side]], sock);
        }
        if (egg && egg.part && !far) {
          if (egg.fx === 'bee') { _ry.makeRotationY(T * 2.4 + s.id); _rz.multiplyMatrices(W[I.head], _ry); this.put(egg.part, _rz, WHITE); }
          else this.put(egg.part, W[egg.part.indexOf('legR') === 0 ? I.legR : egg.part.indexOf('torso') === 0 ? I.torso : I.head], WHITE);
        }
        // ---- gereedschap en vracht
        if (s.tool && this.tools[s.tool] && !(fisher && s.tool === 'rod')) {
          const tl = this.tools[s.tool];
          if (tl.n < tl.mesh.instanceMatrix.count) { tl.mesh.setMatrixAt(tl.n++, W[I.tool]); }
        }
        if (s.weapon && this.weapons[s.weapon] && !(HOLD[s.weapon] && HOLD[s.weapon].none)) {
          const left = I.toolL !== undefined ? W[I.toolL] : W[I.tool];
          this.putWeapon(s.weapon, HOLD[s.weapon] && HOLD[s.weapon].left ? left : W[I.tool]);
          if (s.weapon === 'dagger') this.putWeapon('dagger', left);
        }
        if (s.carry && rodFish && !s.h) {
          let it = this.items[s.carry];
          if (s.carry === 'fish') it = this.fishSp[s._fsp !== undefined ? s._fsp : hash(s.id, 5) % 4];
          if (holdFish && I.toolL !== undefined) {
            // de vangst in de linkerhand: kop iets omlaag, langs de kijkrichting, naar buiten gedraaid
            if (it.n < it.mesh.instanceMatrix.count) {
              this.fishPose(s, W, I, look, T);
              it.mesh.setMatrixAt(it.n++, _mt);
            }
          }
        }
      }
      this.drawGhosts(fdt);
      let inst = 0, drawn = 0;
      const fin = o => { const m = o.mesh; m.count = o.n; m.visible = o.n > 0; inst += o.n; if (o.n) { drawn++; VE.upInst(m, o.n); } };
      for (const k in this.part) fin(this.part[k]);
      for (const k in this.tools) fin(this.tools[k]);
      for (const k in this.items) fin(this.items[k]);
      for (const k in this.weapons) fin(this.weapons[k]);
      for (let i = 1; i < 4; i++) fin(this.fishSp[i]);
      if (this.fr) this.fr.end(fdt);
      this.stats = { settlers: count, culled: culled, instances: inst, drawn: drawn, quality: this.quality, frameMs: +this.ft.toFixed(1) };
    }

    /* kwaliteit dynamisch aanpassen: lange tijd traag → verre bewoners halve animatie-update en
       minder schaduw; weer snel → terug naar vol */
    adapt(dt) {
      if (dt > 30) { this.slowT += dt; this.fastT = 0; } else if (dt < 20) { this.fastT += dt; this.slowT = 0; }
      if (this.quality === 1 && this.slowT > 3000) { this.quality = 0; this.setShadows(false); this.slowT = 0; }
      if (this.quality === 0 && this.fastT > 6000) { this.quality = 1; this.setShadows(true); this.fastT = 0; }
    }
    setShadows(on) {
      for (const k in this.part) if (/^(head__hat|head__hair|legR__leg|armR__sleeve)/.test(k)) this.part[k].mesh.castShadow = on;
    }
  }
  VE.SettlerRenderGLB = SettlerRenderGLB;

  /* ---------------- laden; renderer kiezen ---------------- */
  VE.settlerAssets = null;
  VE.settlerSource = 'loading';
  VE.makeSettlerRender = root => VE.settlerAssets ? new SettlerRenderGLB(root, VE.settlerAssets) : new VE.SettlerRender(root);
  const COMBAT_URL = 'public/models/combat.glb' + (VE.VERSION ? '?v=' + VE.VERSION : '');
  const combat = VE.loadGlb ? VE.loadGlb(COMBAT_URL).catch(e => { console.warn('[Village Empire] gevechtsanimaties niet geladen', e && e.message || e); return null; }) : Promise.resolve(null);
  const load = (VE.loadGlb ? VE.loadGlb(URL) : Promise.reject(new Error('GLTFLoader niet beschikbaar')))
    .then(gltf => combat.then(cg => {
      const A = prepare(gltf);
      if (cg) addClips(A.clips, cg.animations, A.idx, A.nodes.length);
      VE.settlerAssets = A;
      VE.settlerSource = 'glb';
      // al een spel bezig met de oude bewoners? dan live wisselen
      const g = VE.game;
      if (g && g.sr && !(g.sr instanceof SettlerRenderGLB)) { if (g.sr.dispose) g.sr.dispose(); g.sr = new SettlerRenderGLB(g.root, VE.settlerAssets); }
    }))
    .catch(e => {
      VE.settlerSource = 'procedural';
      console.warn('[Village Empire] bewoners: GLB niet geladen, oorspronkelijke bewoners worden gebruikt.', e && e.message || e);
    });
  VE.bus.on('fallen', e => {
    const g = VE.game, s = e.s;
    if (g && g.sr && g.sr.addCorpse && g.sr.A.clips.c_death) g.sr.addCorpse(s);
    else VE.bus.emit('poof', { x: s.x, y: (s.y || 0) + 0.2, z: s.z });
    VE.bus.emit('dust', { x: s.x, y: (s.y || 0) + 0.02, z: s.z, n: 4, small: true });
  });
  // opstarten wacht ook hierop (met dezelfde time-out als de gebouwen)
  const prev = VE.glbReady || Promise.resolve();
  VE.glbReady = Promise.race([Promise.all([prev, load]), new Promise(r => setTimeout(r, 10000))]);
})(window.VE);
