/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Dorpelingen en soldaten: KayKit-figuren (Kay Lousberg, CC0) uit public/models/settler.glb.

   Rendering: elk figuur (en elk accessoire: berenmuts, helm, koker …) is één InstancedMesh voor ALLE bewoners.
   De animatie wordt per bewoner op de CPU gesampled (17 rig-nodes); de botmatrices gaan in een float-textuur en de
   vertexshader buigt het figuur met de gewichten van het model. Zo zijn ellebogen, knieën en capes vloeiend en
   blijft het aantal draw calls klein en vast. Dichtbij het volle figuur, op speelafstand de lichte versie ('_lo').
   Stof (cape, sjaal, tuniek) krijgt per bewoner de beroeps- of spelerskleur; gezicht, haar, leer en metaal blijven
   zoals KayKit ze maakte. Eigen kleine delen (easter eggs, schilden, hengel) zitten star aan één bot.

   Gedrag: dezelfde spelstatus als de oude renderer (s.act / s.ap, s.carry, s.moving / s.wp, s.mode,
   s.role, s.tool, s.hidden). De ritmes van de werkclips volgen de vaste periodes uit de simulatie,
   zodat de klap en het geluid samenvallen.

   Fallback: laadt de GLB niet of is er geen WebGL2, dan blijft VE.SettlerRender (procedureel) in gebruik. */
'use strict';
(function (VE) {
  const URL = 'public/models/settler.glb' + (VE.VERSION ? '?v=' + VE.VERSION : '');
  const S = 1.28;                     // zelfde schaal als de oude dorpelingen
  const TAU = Math.PI * 2;
  // perioden (s) van de werkbewegingen in de simulatie (zie oude SettlerRender.toolAngle / sim.js)
  const ACT_PERIOD = { hoe: 0.65, chop: 0.75, pick: 0.6, hammer: 0.45, harvest: TAU / 6, dig: TAU / 5, sow: TAU / 5, fish: TAU / 1.4, hunt: 1.8,
    slash: 0.9, cleave: 1.35, stab: 0.5, thrust: 1.05, shoot: 1.9, xbow: 2.6,           // oefenen in de kazerne (VE.DRILL_PERIOD)
    saw: 1 };                                                                             // zagen: s.ap is de slagfase zelf (js/sawmill-fx.js)
  /* Soldaten: figuur, kleur van de stof per type, accessoires en schild. Wapens komen uit items.glb: in de
     rechterhand ('tool'), boog en tweede dolk links ('toolL').
     HOLD: f = greep als deel van de lengte (vanaf het handvat), s = schaal in de hand. */
  const KIT = {
    swordsman: { col: 0x3d63b0, fig: 'knight', acc: ['helmet'], shield: 'shield_round' },
    archer: { col: 0x4f7d34, fig: 'rogue_hooded', acc: ['quiver'] },
    spearman: { col: 0xb0503a, fig: 'knight', acc: ['helmet', 'visor'], shield: 'shield_kite' },
    dagger: { col: 0x5a4670, fig: 'rogue_hooded', acc: ['mask'] },
    axeman: { col: 0x9a6a32, fig: 'barbarian', acc: ['bearhat'] },
    crossbowman: { col: 0x2f7f86, fig: 'ranger', acc: ['quiver'] },
    arquebusier: { col: 0x8a3a2a, fig: 'rogue', acc: [] },
    cannon: { col: 0x4a4f58, fig: 'mage', acc: [] }
  };
  /* figuur en accessoires per beroep; dragers krijgen een vast figuur per bewoner */
  const MIXED = ['rogue', 'ranger', 'barbarian', 'mage', 'rogue_hooded'];
  const FIG = {
    builder: ['rogue_hooded'], woodcutter: ['barbarian', 'bearhat'], forester: ['ranger'], mason: ['barbarian'], farmer: ['rogue'],
    miller: ['mage'], baker: ['ranger'], fisher: ['rogue_hooded'], vintner: ['mage'], merchant: ['mage', 'magehat'], innkeeper: ['rogue'],
    sawyer: ['ranger'], guard: ['knight', 'helmet'], hunter: ['ranger', 'quiver'], swineherd: ['rogue'], butcher: ['barbarian'],
    miner: ['rogue_hooded'], smelter: ['barbarian'], blacksmith: ['barbarian'], recruit: ['rogue'], soldier: ['knight', 'helmet']
  };
  for (const t in KIT) KIT[t].c = new THREE.Color(KIT[t].col);
  VE.SOLDIER_KIT = KIT;
  const HOLD = { sword: { f: 0.14, s: 0.95 }, dagger: { f: 0.16, s: 1.0 }, spear: { f: 0.36, s: 1.6 }, battleaxe: { f: 0.1, s: 1.15 },
    bow: { f: 0.5, s: 1.2, left: true }, crossbow: { f: 0.28, s: 1.1, xbow: true },
    arquebus: { f: 0.3, s: 1.1, xbow: true }, cannon: { none: true } };   // het kanon staat naast de kanonnier (js/cannon.js)
  // werkclip die (nog) niet in settler.glb zit: een clip die erop lijkt
  const ACT_ALIAS = { hunt: 'sow' };
  /* In 'Pickaxing' van KayKit draait het lijf zelf opzij: de punt komt 49° naast de kijkrichting neer. Zoveel draait het
     figuur terug, zodat het houweel de steen raakt waar de bewoner naar kijkt. */
  const PICK_YAW = 0.86;
  const BLEND = 0.18;                 // overvloeitijd tussen clips (s)
  const CORPSE_T = 5.5;               // zo lang blijft een gevallen soldaat liggen (s), de laatste 1.2 s zakt hij weg
  const LOD_FAR = 24;                 // verder dan dit (camera-afstand): geen easter eggs, halve animatie-update
  const LOD_NEAR = 13;                // dichterbij: het volle figuur, anders '_lo'
  const CYCLE = 1.4;                  // loopcycli per wp-omloop, zodat de standvoet met de grond meegaat (VE-STRIDE in ve_kaykit.py)

  const C = h => new THREE.Color(h);
  const SOCK_FUN = [0xd8402f, 0x3f7fbf, 0x6aaa3e, 0xf2c230].map(C);
  const WHITE = new THREE.Color(1, 1, 1);
  const HAIR = { barbarian: C(0xc8692e), knight: C(0xd9a441), mage: C(0x4a2e1a), ranger: C(0x8a4a24), rogue: C(0x6b4423), rogue_hooded: C(0x6b4423) };   // baard-easter-eggs
  /* Easter eggs: ~13% van de bewoners krijgt er één (vast per bewoner en beroep).
     part: extra deel; hat/beard: vervangt hoed/baard; fx: speciaal effect. roles: alleen voor die beroepen. */
  const EGGS = [
    { id: 'socks', fx: 'socks' },                                         // twee verschillende sokken
    { id: 'bigmustache', beard: 'egg_bigmustache', roles: ['woodcutter'] },
    { id: 'carrot', part: 'head__egg_carrot', roles: ['farmer'] },
    { id: 'duck', part: 'head__egg_duck' },
    { id: 'pencil', part: 'head__egg_pencil', roles: ['builder', 'sawyer'] },
    { id: 'tilt', fx: 'tilt', roles: ['mason'] },                         // geleende ridderhelm, scheef op het hoofd
    { id: 'teddy', part: 'torso__egg_teddy' },
    { id: 'toque', hat: 'egg_tall_toque', roles: ['baker'] },
    { id: 'logo', part: 'torso__egg_logo' },                              // verstopt Brakeco-logo
    { id: 'monocle', part: 'head__egg_monocle', roles: ['merchant', 'carrier', 'innkeeper', 'vintner'] },
    // eigen vondsten
    { id: 'bee', part: 'head__egg_bee', fx: 'bee' },                      // bijtje dat rond het hoofd zoemt
    { id: 'snail', part: 'head__egg_snail' },                             // slakje lift mee op de hoed
    { id: 'nest', part: 'head__egg_nest' },                               // vogelnestje met eitjes op de hoed
    { id: 'frog', part: 'head__egg_frog' },                               // kikker op het hoofd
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
  const ON_TOP = /egg_(duck|frog|snail|nest|flower|spoon)$/, HEAD_TOP = 0.378;
  // Visser: hengel in drie delen (tool__rod_a/b/c), een clip per fase van de visbeurt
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
    const figs = {};
    scene.traverse(o => {
      const m = /^(fig|acc)__(.+)$/.exec(o.name || ''); if (!m || figs[m[2]]) return;
      const src = o.isMesh ? o : o.children.find(c => c.isMesh); if (src) figs[m[2]] = figGeo(src);
    });
    for (const k of MIXED.concat('knight')) if (!figs[k] || !figs[k + '_lo']) throw new Error('figuur ontbreekt: ' + k);
    // clips: per node een interpolant voor positie en rotatie
    const clips = {};
    addClips(clips, gltf.animations, idx, nodes.length);
    return { nodes: nodes, idx: idx, parts: parts, figs: figs, clips: clips, bind: bindMats(nodes, idx), limbs: limbs(nodes, idx) };
  }
  /* KayKit-figuur uit de GLB: kleur, stof en botgewichten staan in de UV-lagen (tools/blender/lib/ve_kaykit.py) */
  function figGeo(mesh) {
    const g = mesh.geometry, a = g.attributes, n = a.position.count, geo = new THREE.BufferGeometry();
    const col = new Uint8Array(n * 4), bone = new Uint8Array(n * 4), b8 = v => Math.max(0, Math.min(255, Math.round(v * 255)));
    let top = 0;
    for (let i = 0; i < n; i++) {
      const cloth = a.uv2.getY(i) > 0.5, k = cloth ? 0.8 : 1;                    // stof mag iets lichter dan wit: schaal 0.8, in de shader terug
      col[i * 4] = b8(a.uv.getX(i) * k); col[i * 4 + 1] = b8(a.uv.getY(i) * k); col[i * 4 + 2] = b8(a.uv2.getX(i) * k); col[i * 4 + 3] = cloth ? 255 : 0;
      const bb = Math.round(a.texcoord_2.getX(i)), b0 = bb & 31;
      bone[i * 4] = SKIN_OF[b0]; bone[i * 4 + 1] = SKIN_OF[bb >> 5]; bone[i * 4 + 2] = b8(a.texcoord_2.getY(i));
      if (RIG[b0] === 'head') top = Math.max(top, a.position.getY(i));
    }
    geo.setIndex(g.index); geo.setAttribute('position', a.position); geo.setAttribute('normal', a.normal);
    geo.setAttribute('aCol', new THREE.BufferAttribute(col, 4, true)); geo.setAttribute('aBone', new THREE.BufferAttribute(bone, 4));
    geo.userData.top = top;
    return geo;
  }
  // volgorde van de botten zoals in ve_rig.py; alleen deze buigen het figuur
  const RIG = ['root', 'hips', 'legR', 'legL', 'shinR', 'shinL', 'footR', 'footL', 'torso', 'head', 'armR', 'armL', 'foreR', 'foreL', 'tool', 'toolL', 'carry'];
  const SKIN = ['hips', 'legR', 'legL', 'shinR', 'shinL', 'footR', 'footL', 'torso', 'head', 'armR', 'armL', 'foreR', 'foreL'];
  const SKIN_OF = RIG.map(n => Math.max(0, SKIN.indexOf(n)));
  /* T-houding van het model → rusthouding van het rig, per buigend bot (armen hangen in rust schuin omlaag) */
  function bindMats(nodes, idx) {
    const at = n => new THREE.Vector3().setFromMatrixPosition(nodes[idx[n]].restWorld);
    return SKIN.map(n => {
      const M = new THREE.Matrix4(), arm = /^(arm|fore)(R|L)$/.exec(n);
      if (!arm) { const p = at(n); return { i: idx[n], M: M.makeTranslation(-p.x, -p.y, -p.z) }; }
      const s = arm[2] === 'R' ? 1 : -1, sh = at('arm' + arm[2]), el = at('fore' + arm[2]), L = sh.distanceTo(el);
      const a = Math.atan2(sh.y - el.y, Math.abs(el.x - sh.x)), x = sh.x + (arm[1] === 'fore' ? s * L : 0);
      M.makeRotationZ(-s * a); return { i: idx[n], M: M.multiply(new THREE.Matrix4().makeTranslation(-x, -sh.y, 0)) };
    });
  }
  /* armen en benen voor twee-botten-IK: rusttrekken en het vaste deel van de draaiing */
  const frame = (d, n, out) => { d = d.clone().normalize(); n = n.clone().addScaledVector(d, -n.dot(d)).normalize(); return out.makeBasis(d, n, new THREE.Vector3().crossVectors(d, n)); };
  function limbs(nodes, idx) {
    const L = {};
    for (const [k, up, lo, end, pole0, pole] of [['armR', 'armR', 'foreR', 'tool', [0, 0, -1], [0.75, -0.45, -0.55]], ['armL', 'armL', 'foreL', 'toolL', [0, 0, -1], [-0.75, -0.45, -0.55]],
      ['legR', 'legR', 'shinR', 'footR', [0, 0, 1], [0.12, 0, 1]], ['legL', 'legL', 'shinL', 'footL', [0, 0, 1], [-0.12, 0, 1]]]) {
      const a = nodes[idx[lo]].pos.clone(), b = nodes[idx[end]].pos.clone(), n0 = new THREE.Vector3(...pole0).cross(a.clone().add(b).normalize());
      L[k] = { par: nodes[idx[up]].parent, up: idx[up], lo: idx[lo], end: idx[end], la: a.length(), lb: b.length(), pole: new THREE.Vector3(...pole),
        A: frame(a, n0, new THREE.Matrix4()).transpose(), B: frame(b, n0, new THREE.Matrix4()).transpose() };
    }
    return L;
  }
  const VERT = `
uniform highp sampler2D uBones;
attribute vec4 aCol; attribute vec4 aBone; attribute float aRow;
mat4 veBone(float b){ int x = int(b + 0.5) * 3, y = int(aRow + 0.5);
  vec4 r0 = texelFetch(uBones, ivec2(x, y), 0), r1 = texelFetch(uBones, ivec2(x + 1, y), 0), r2 = texelFetch(uBones, ivec2(x + 2, y), 0);
  return mat4(r0.x, r1.x, r2.x, 0., r0.y, r1.y, r2.y, 0., r0.z, r1.z, r2.z, 0., r0.w, r1.w, r2.w, 1.); }
mat4 veSkin(){ float w = aBone.z / 255.; mat4 m = veBone(aBone.x); return w > .995 ? m : m * w + veBone(aBone.y) * (1. - w); }
`;
  const bend = u => sh => {
    sh.uniforms.uBones = u;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT)
      .replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\nvColor.rgb = aCol.rgb * mix(vec3(1.), instanceColor * 1.25, aCol.a);\n#endif')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize(mat3(veSkin()) * objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = (veSkin() * vec4(position, 1.)).xyz;');
  };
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
  const _ax = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _zz = new THREE.Vector3();
  const axes = (d, n) => { _x.copy(d).normalize(); _y.copy(n).addScaledVector(_x, -n.dot(_x)).normalize(); return _ax.makeBasis(_x, _y, _zz.crossVectors(_x, _y)); };
  const _ma = new THREE.Matrix4(), _mb = new THREE.Matrix4(), _mc = new THREE.Matrix4(), _mt = new THREE.Matrix4(), _inv = new THREE.Matrix4(),
    _sh = new THREE.Vector3(), _ho = new THREE.Vector3(), _r0 = new THREE.Vector3(), _tg = new THREE.Vector3(), _dir = new THREE.Vector3(),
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
      this.part = {};
      for (const k in A.parts) this.part[k] = { mesh: mk(A.parts[k].geo, cap, /rod_a|shield|egg_night|egg_tall/.test(k)), node: A.parts[k].node, n: 0 };
      // figuren en accessoires: botmatrices per bewoner in een textuur (rij = bewoner); klein als er weinig in beeld zijn
      this.rows = [32, 128, cap + 40].map(h => { const d = new Float32Array(SKIN.length * 3 * 4 * h), t = new THREE.DataTexture(d, SKIN.length * 3, h, THREE.RGBAFormat, THREE.FloatType); return { d: d, t: t, h: h }; });
      this.bones = this.rows[2].d; this.uBones = { value: this.rows[2].t };
      this.figMat = new THREE.MeshPhongMaterial({ vertexColors: false, shininess: 6, specular: 0x141414 });
      this.figMat.onBeforeCompile = bend(this.uBones); this.figMat.customProgramCacheKey = () => 've-fig';
      this.figDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      this.figDepth.onBeforeCompile = bend(this.uBones); this.figDepth.customProgramCacheKey = () => 've-fig-d';
      this.fig = {};
      const I0 = new THREE.Matrix4();
      for (const k in A.figs) {
        const lo = /_lo$/.test(k), n = lo ? cap + 40 : 160, geo = A.figs[k], m = new THREE.InstancedMesh(geo, this.figMat, n);   // dichtbij passen er nooit meer in beeld
        for (let i = 0; i < n; i++) m.setMatrixAt(i, I0);                                                                          // de botmatrices zijn al wereldmatrices
        m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
        const g = new THREE.BufferGeometry(); g.setIndex(geo.index); for (const a in geo.attributes) g.setAttribute(a, geo.attributes[a]);
        const row = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); row.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aRow', row); m.geometry = g;
        m.customDepthMaterial = this.figDepth; m.count = 0; m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false; m.visible = false;
        root.add(m); this.meshes.push(m); this.fig[k] = { mesh: m, row: row, n: 0 };
      }
      this.tools = {};
      for (const t of ['axe', 'hammer', 'pick', 'spade', 'hoe', 'scythe', 'sickle', 'rod', 'net', 'saw', 'cleaver']) this.tools[t] = { mesh: mk(t === 'spade' ? VE.toolGeo(t).clone().rotateX(Math.PI).translate(0, 0.09, 0) : VE.toolGeo(t), 100, true), n: 0 };   // spade: blad aan het eind van de steel
      this.items = {};
      for (const r of VE.RES_ORDER) this.items[r] = { mesh: mk(VE.itemGeo(r), 140, true), n: 0 };
      // vis in de hand of bij dragers: vier soorten (0 = karper = items.fish)
      this.fishSp = [null, 1, 2, 3].map(i => i ? { mesh: mk(VE.fishGeo(i), 60, true), n: 0 } : this.items.fish);
      // visser met hengel, lijn en dobber (js/fishing.js); alleen als settler.glb de visserdelen heeft
      this.fisherOK = !!(A.parts.tool__rod_a && A.parts.tool__rod_c && A.clips.fish_wait && VE.FishingRender);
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
    dispose() { for (const m of this.meshes) this.root.remove(m); for (const r of this.rows) r.t.dispose(); if (this.fr) this.fr.dispose(); }

    /* vast uiterlijk per bewoner: bouw, en welk figuur iemand als drager is */
    look(s) {
      if (s._look) return s._look;
      const h = hash(s.id, 11);
      return (s._look = { fig: MIXED[(h >>> 5) % MIXED.length], sx: 0.94 + ((h >>> 21) % 8) * 0.018, sy: 0.93 + ((h >>> 24) % 6) * 0.027, h2: hash(s.id, 97) });
    }
    egg(s, look, role) {
      if (s._eggForce) return EGGS.find(e => e.id === s._eggForce) || null;   // alleen voor tests/screenshots
      if (look.h2 % 100 >= EGG_RATE) return null;
      const ok = EGGS.filter(e => !e.roles || e.roles.indexOf(role) >= 0);
      return ok[(look.h2 >>> 8) % ok.length];
    }

    step(s) { return (((s.wp / TAU * CYCLE) % 1) + 1) % 1; }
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
          if (s.moving) return ['c_run', this.step(s) * clips.c_run.dur];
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
          if (s.moving) return [c, this.step(s) * clips[c].dur];
          if (s.carry === 'fish') return [c, clips[c].dur * 0.25];
        }
      }
      const act = s.act && !clips[s.act] ? ACT_ALIAS[s.act] : s.act;
      if (act && clips[act]) {
        const P = ACT_PERIOD[s.act] || clips[act].dur;
        return [act, ((s.ap % P) / P) * clips[act].dur];
      }
      if (s.carry) {
        if (s.moving) return ['carry', this.step(s) * clips.carry.dur];
        return ['carry_idle', (T + s.id * 0.37) % clips.carry_idle.dur];
      }
      if (s.mode === 'soldier' && clips.march) {
        if (s.moving) return ['march', this.step(s) * clips.march.dur];
        return ['guard', (T + s.id * 1.37) % clips.guard.dur];
      }
      if (s.moving) return ['walk', this.step(s) * clips.walk.dur];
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

    /* arm of been met twee botten naar een doel (in de ruimte van het ouderbot, zonder schaal): elleboog of knie buigt.
       w = hoeveel van de houding uit de clip wordt vervangen; reikt het net niet, dan rekt het hooguit max. */
    ik(s, key, tg, w, max) {
      const L = this.A.limbs[key], P = s._pose, W = this.world, u = L.up * 7, l = L.lo * 7, e = L.end * 7;
      _sh.set(P[u], P[u + 1], P[u + 2]); _dir.subVectors(tg, _sh);
      const D = _dir.length() || 1e-6, st = VE.clamp(D / ((L.la + L.lb) * 0.995), 1, max || 1), la = L.la * st, lb = L.lb * st;
      const d = VE.clamp(D, Math.abs(la - lb) + 1e-4, (la + lb) * 0.997); _dir.multiplyScalar(1 / D);
      _fz.crossVectors(L.pole, _dir); if (_fz.lengthSq() < 1e-6) _fz.set(1, 0, 0); _fz.normalize();
      const ca = VE.clamp((la * la + d * d - lb * lb) / (2 * la * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
      _fx.crossVectors(_dir, _fz); if (_fx.dot(L.pole) < 0) _fx.negate();                    // kant van de elleboog of knie
      _ho.copy(_dir).multiplyScalar(la * ca).addScaledVector(_fx, la * sa);                  // schouder → elleboog
      _tg.copy(_dir).multiplyScalar(d).sub(_ho);                                             // elleboog → hand
      _l.multiplyMatrices(axes(_ho, _fz), L.A); _qa.setFromRotationMatrix(_l);
      _l.multiplyMatrices(axes(_tg, _fz), L.B); _qb.setFromRotationMatrix(_l); _qb.premultiply(_q2.copy(_qa).invert());
      _q.set(P[u + 3], P[u + 4], P[u + 5], P[u + 6]).slerp(_qa, w); const k = 1 + (st - 1) * w;
      _l.compose(_sh, _q, _one); W[L.up].multiplyMatrices(W[L.par], _l);
      _q.set(P[l + 3], P[l + 4], P[l + 5], P[l + 6]).slerp(_qb, w);
      _l.compose(_p.set(P[l] * k, P[l + 1] * k, P[l + 2] * k), _q, _one); W[L.lo].multiplyMatrices(W[L.up], _l);
      _l.compose(_p.set(P[e] * k, P[e + 1] * k, P[e + 2] * k), _q.set(P[e + 3], P[e + 4], P[e + 5], P[e + 6]), _one); W[L.end].multiplyMatrices(W[L.lo], _l);
      return D / (L.la + L.lb);                                                              // nodige rek: boven max raakt de hand het doel niet
    }
    /* linkerhand aan de hengel (rod = rechterhand, hengel langs y) of naar de vis (target, wereld) */
    ikArmL(s, W, I, target, rod) {
      const L = this.A.limbs.armL, u = L.up * 7, P = s._pose, R = (L.la + L.lb) * 1.05;
      _inv.copy(W[I.torso]).invert();
      for (let y = 0.075; y > 0.02; y -= 0.0125) {                                           // zo ver boven de rechterhand als de arm reikt
        if (rod) _r0.set(0, y, 0).applyMatrix4(rod); else _r0.copy(target);
        _r0.applyMatrix4(_inv);
        if (!rod || Math.hypot(_r0.x - P[u], _r0.y - P[u + 1], _r0.z - P[u + 2]) < R) break;
      }
      s._ikS = this.ik(s, 'armL', _r0, 1, 1.12);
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

    /* botmatrices van deze bewoner in de textuur; geeft de rij */
    addRow(W) {
      const r = this.nRow++; if (r >= this.rows[2].h) return -1;
      let o = r * SKIN.length * 12; const d = this.bones;
      for (const b of this.A.bind) {
        const e = _l.multiplyMatrices(W[b.i], b.M).elements;
        for (let i = 0; i < 3; i++) { d[o++] = e[i]; d[o++] = e[i + 4]; d[o++] = e[i + 8]; d[o++] = e[i + 12]; }
      }
      return r;
    }
    putFig(key, near, row, col) {
      let f = this.fig[near ? key : key + '_lo']; if (near && f && f.n >= f.row.count) f = this.fig[key + '_lo'];
      if (!f || row < 0 || f.n >= f.row.count) return;
      f.row.array[f.n] = row; f.mesh.setColorAt(f.n, col || WHITE); f.n++;
    }
    /* deel op het hoofd: de hoofden zijn niet allemaal even hoog */
    onHead(key, M, top, col) { _ry.makeTranslation(0, top - HEAD_TOP, 0); _rz.multiplyMatrices(M, _ry); this.put(key, _rz, col); }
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
      for (const k in this.fig) this.fig[k].n = 0; this.nRow = 0;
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
        // tegenstanders: de stof in hun spelerskleur; eigen volk in de kleur van het beroep
        const g0 = VE.game, oc = g0 && g0.skirmish && s.owner !== g0.me ? this.ownerCol(s.owner) : null;
        const base = this.roleCol[role] || this.roleCol.carrier;
        const cloth = oc || (kit ? kit.c : base[0]);
        const cd = cam ? (s.x - _cam.x) ** 2 + (s.z - _cam.z) ** 2 + _cam.y ** 2 : 0, far = cd > LOD_FAR * LOD_FAR, near = cd < LOD_NEAR * LOD_NEAR;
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
        const py = s.act === 'pick' ? PICK_YAW : 0;
        if (s._py === undefined) s._py = py; else s._py += VE.clamp(py - s._py, -fdt * PICK_YAW / BLEND, fdt * PICK_YAW / BLEND);
        _q.setFromAxisAngle(UP, VE.irot(s) + s._py);
        const sink = s._dead !== undefined ? Math.max(0, s._dead - (CORPSE_T - 1.2)) * 0.22 : 0;
        _m.compose(_p.set(VE.ipos(s, 'x'), VE.ipos(s, 'y') - sink, VE.ipos(s, 'z')), _q, _s.set(S * look.sx, S * look.sy, S * look.sx));
        if (lean) { _l.makeRotationX(lean); _m.multiply(_l); }
        const P = s._pose;
        for (let i = 0; i < N; i++) {
          const o = i * 7;
          _l.compose(_p.set(P[o], P[o + 1], P[o + 2]), _q.set(P[o + 3], P[o + 4], P[o + 5], P[o + 6]), _one);
          this.world[i].multiplyMatrices(nodes[i].parent < 0 ? _m : this.world[nodes[i].parent], _l);
        }
        const W = this.world, I = A.idx; if (s._hb) this.handFeet(s);
        // ---- figuur, accessoires en easter egg
        const egg = kit ? null : this.egg(s, look, role), fisher = this.fisherOK && role === 'fisher' && !kit;
        const def = kit ? [kit.fig].concat(kit.acc) : FIG[role] || [look.fig], fig = def[0], top = A.figs[fig].userData.top;
        // ---- visser: hengel (drie delen die doorbuigen), lijn en dobber, tweehandige greep
        let holdFish = false;
        if (fisher && s.tool === 'rod') {
          const ph = s.act === 'fish' ? s._fph : null;
          const bend = this.fr.bend(s, ph) + (ph ? 0 : 0.03);
          _ma.copy(W[I.tool]);
          _mt.makeTranslation(0, this.rodJ1, 0); _mb.multiplyMatrices(_ma, _mt); _l.makeRotationX(bend * 0.4); _mb.multiply(_l); _mt.makeTranslation(0, -this.rodJ1, 0); _mb.multiply(_mt);
          _mt.makeTranslation(0, this.rodJ2, 0); _mc.multiplyMatrices(_mb, _mt); _l.makeRotationX(bend * 0.75); _mc.multiply(_l); _mt.makeTranslation(0, -this.rodJ2, 0); _mc.multiply(_mt);
          this.put('tool__rod_a', _ma, WHITE); this.put('tool__rod_b', _mb, WHITE); this.put('tool__rod_c', _mc, WHITE);
          let grab = null;
          if (ph) { _tip.set(0, this.rodTip, 0).applyMatrix4(_mc); grab = this.fr.fisher(s, ph, _tip, W[I.torso], far, fdt); }
          if (grab) this.ikArmL(s, W, I, grab, null);
          else if (s.carry === 'fish') holdFish = true;
          else if (!s.moving && !(ph && ph.ph === 'cast' && ph.k > 0.12 && ph.k < 0.8)) this.ikArmL(s, W, I, null, W[I.tool]);
        }
        const inHand = s.carry || (s.h && s.h.r), rodFish = holdFish || (fisher && s.tool === 'rod' && inHand === 'fish');
        if (inHand && !rodFish) this.handItem(s, null);
        else if (rodFish && s.h) { this.fishPose(s, W, I, look, T); if (this.handItem(s, _mt.clone())) holdFish = true; }
        // de armen staan nu goed: figuur tekenen
        const row = this.addRow(W);
        this.putFig(fig, near, row, cloth);
        const santa = !kit && VE.Xmas && VE.Xmas.on && (role === 'carrier' || s.id % 3 === 0), cap = santa ? 'head__egg_nightcap' : egg && egg.hat ? 'head__' + egg.hat : null;
        if (!cap) for (let i = 1; i < def.length; i++) this.putFig(def[i], near, row, cloth);
        else { this.onHead(cap, W[I.head], top, santa ? SANTA_RED : cap === 'head__egg_nightcap' ? SOCK_FUN[1] : WHITE); if (cap === 'head__egg_nightcap') this.onHead('head__egg_caprim', W[I.head], top, WHITE); }
        if (kit && kit.shield) this.put('toolL__' + kit.shield, W[I.toolL], cloth);
        if (egg && !far) {
          if (egg.beard) this.put('head__' + egg.beard, W[I.head], HAIR[fig]);
          if (egg.fx === 'socks') { this.put('shinR__sock', W[I.shinR], SOCK_FUN[0]); this.put('shinR__sock', W[I.shinL], SOCK_FUN[2 + (look.h2 >>> 3) % 2]); }
          if (egg.fx === 'tilt' && !cap) { _mt.copy(W[I.head]); W[I.head].multiply(_rz.makeRotationZ(0.3)); this.putFig('helmet', near, this.addRow(W), cloth); W[I.head].copy(_mt); }
        }
        if (egg && egg.part && !far) {
          if (egg.fx === 'bee') { _ry.makeRotationY(T * 2.4 + s.id); _rz.multiplyMatrices(W[I.head], _ry); this.put(egg.part, _rz, WHITE); }
          else if (ON_TOP.test(egg.part)) this.onHead(egg.part, W[I.head], cap ? top + 0.02 : top, WHITE);
          else this.put(egg.part, W[I[egg.part.split('__')[0]]], WHITE);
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
      const rows = this.rows.find(r => this.nRow <= r.h) || this.rows[2], used = Math.min(this.nRow, rows.h) * SKIN.length * 12;
      if (rows !== this.rows[2]) rows.d.set(this.bones.subarray(0, used));
      if (this.nRow) rows.t.needsUpdate = true; this.uBones.value = rows.t;
      for (const k in this.fig) {
        const f = this.fig[k], m = f.mesh; m.count = f.n; m.visible = f.n > 0; if (!f.n) continue;
        inst += f.n; drawn++; for (const a of [f.row, m.instanceColor]) { a.updateRange.offset = 0; a.updateRange.count = f.n * a.itemSize; a.needsUpdate = true; }
      }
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
      for (const k in this.fig) if (/_lo$/.test(k)) this.fig[k].mesh.castShadow = on;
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
      const R = VE.view && VE.view.renderer;
      if (R && !R.capabilities.isWebGL2) throw new Error('geen WebGL2: botmatrices in een textuur kunnen niet');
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
