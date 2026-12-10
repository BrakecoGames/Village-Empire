/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   Deterministische wiskunde (VE.M) voor simulatie en wereldbouw.

   Waarom: JavaScript garandeert dat + − × ÷ en Math.sqrt overal exact hetzelfde uitkomen (IEEE 754, correct
   afgerond), maar Math.sin, cos, atan2, exp, log, pow, hypot en ** mogen per browser een fractie verschillen
   (Chrome, Safari op iPhone, Firefox). In een simulatie groeit zo'n verschil uit tot een ander potje; bij
   lockstep-multiplayer loopt het spel dan uit elkaar. Deze functies gebruiken alleen + − × ÷, sqrt, floor en
   bit-bewerkingen, dus overal dezelfde bits.

   Algoritmes: ingekorte ports van fdlibm (Sun Microsystems, vrij te gebruiken), nauwkeurig tot ~1 ulp
   (sin/cos tot |x| ≈ 1e5; daarboven minder nauwkeurig maar nog steeds deterministisch).
   Gebruik: VE.M.sin(x), VE.M.cos, VE.M.atan, VE.M.atan2(y, x), VE.M.exp, VE.M.log, VE.M.pow(x, y),
   VE.M.hypot(a, b[, c]), VE.M.sq(x) (= x * x, in plaats van x ** 2). */
'use strict';
(function (VE) {
  const buf = new DataView(new ArrayBuffer(8));
  const hiWord = x => { buf.setFloat64(0, x); return buf.getInt32(0); };
  const withHi = (x, hi) => { buf.setFloat64(0, x); buf.setInt32(0, hi); return buf.getFloat64(0); };
  // 2^k exact (k geheel)
  function pow2(k) {
    if (k > 1023) return pow2(1023) * pow2(k - 1023);
    if (k < -1022) return pow2(-1022) * pow2(Math.max(k + 1022, -1074));
    buf.setInt32(0, (k + 1023) << 20); buf.setInt32(4, 0); return buf.getFloat64(0);
  }

  /* ---------- sin / cos ---------- */
  const S1 = -1.66666666666666324348e-01, S2 = 8.33333333332248946124e-03, S3 = -1.98412698298579493134e-04,
    S4 = 2.75573137070700676789e-06, S5 = -2.50507602534068634195e-08, S6 = 1.58969099521155010221e-10;
  const C1 = 4.16666666666666019037e-02, C2 = -1.38888888888741095749e-03, C3 = 2.48015872894767294178e-05,
    C4 = -2.75573143513906633035e-07, C5 = 2.08757232129817482790e-09, C6 = -1.13596475577881948265e-11;
  function ksin(x, y) {
    const z = x * x, v = z * x, r = S2 + z * (S3 + z * (S4 + z * (S5 + z * S6)));
    return x - ((z * (0.5 * y - v * r) - y) - v * S1);
  }
  function kcos(x, y) {
    const z = x * x, r = z * (C1 + z * (C2 + z * (C3 + z * (C4 + z * (C5 + z * C6))))), hz = 0.5 * z, w = 1 - hz;
    return w + (((1 - w) - hz) + (z * r - x * y));
  }
  const INV_PIO2 = 6.36619772367581382433e-01, PIO2_1 = 1.57079632673412561417e+00, PIO2_1T = 6.07710050650619224932e-11;
  let ry0 = 0, ry1 = 0;
  // x = n·π/2 + (ry0 + ry1), |ry0| ≤ π/4
  function reduce(x) {
    const n = Math.floor(x * INV_PIO2 + 0.5), r = x - n * PIO2_1, w = n * PIO2_1T;
    ry0 = r - w; ry1 = (r - ry0) - w;
    return n;
  }
  function sin(x) {
    if (!(x - x === 0)) return NaN;                                   // ±Infinity, NaN
    if (x > -0.7853981633974483 && x < 0.7853981633974483) return x === 0 ? x : ksin(x, 0);
    const n = reduce(x) & 3;
    return n === 0 ? ksin(ry0, ry1) : n === 1 ? kcos(ry0, ry1) : n === 2 ? -ksin(ry0, ry1) : -kcos(ry0, ry1);
  }
  function cos(x) {
    if (!(x - x === 0)) return NaN;
    if (x > -0.7853981633974483 && x < 0.7853981633974483) return kcos(x, 0);
    const n = reduce(x) & 3;
    return n === 0 ? kcos(ry0, ry1) : n === 1 ? -ksin(ry0, ry1) : n === 2 ? -kcos(ry0, ry1) : ksin(ry0, ry1);
  }

  /* ---------- atan / atan2 ---------- */
  const ATANHI = [4.63647609000806093515e-01, 7.85398163397448278999e-01, 9.82793723247329054082e-01, 1.57079632679489655800e+00];
  const ATANLO = [2.26987774529616870924e-17, 3.06161699786838301793e-17, 1.39033110312309984516e-17, 6.12323399573676603587e-17];
  const AT = [3.33333333333329318027e-01, -1.99999999998764832476e-01, 1.42857142725034663711e-01, -1.11111104054623557880e-01,
    9.09088713343650656196e-02, -7.69187620504482999495e-02, 6.66107313738753120669e-02, -5.83357013379057348645e-02,
    4.97687799461593236017e-02, -3.65315727442169155270e-02, 1.62858201153657823623e-02];
  function atan(x) {
    if (x !== x) return NaN;
    const neg = x < 0; let a = neg ? -x : x, id;
    if (a >= 7.378697629483821e19) return neg ? -ATANHI[3] - ATANLO[3] : ATANHI[3] + ATANLO[3];   // ≥ 2^66
    if (a < 0.4375) { if (a < 1e-29) return x; id = -1; }
    else if (a < 1.1875) { if (a < 0.6875) { id = 0; a = (2 * a - 1) / (2 + a); } else { id = 1; a = (a - 1) / (a + 1); } }
    else if (a < 2.4375) { id = 2; a = (a - 1.5) / (1 + 1.5 * a); }
    else { id = 3; a = -1 / a; }
    const z = a * a, w = z * z;
    const s1 = z * (AT[0] + w * (AT[2] + w * (AT[4] + w * (AT[6] + w * (AT[8] + w * AT[10])))));
    const s2 = w * (AT[1] + w * (AT[3] + w * (AT[5] + w * (AT[7] + w * AT[9]))));
    if (id < 0) { const r = a - a * (s1 + s2); return neg ? -r : r; }
    const r = ATANHI[id] - ((a * (s1 + s2) - ATANLO[id]) - a);
    return neg ? -r : r;
  }
  const PI = 3.1415926535897931160e+00, PI_LO = 1.2246467991473531772e-16, PIO2 = 1.57079632679489655800e+00;
  function atan2(y, x) {
    if (x !== x || y !== y) return NaN;
    if (!(x - x === 0) || !(y - y === 0)) return Math.atan2(y, x);   // oneindig: de uitkomst ligt in de standaard vast
    const yneg = y < 0 || (y === 0 && 1 / y < 0);
    if (y === 0) return (x > 0 || (x === 0 && 1 / x > 0)) ? y : (yneg ? -PI : PI);
    if (x === 0) return yneg ? -PIO2 : PIO2;
    const z = atan(Math.abs(y / x));
    if (x > 0) return yneg ? -z : z;
    const r = PI - (z - PI_LO);
    return yneg ? -r : r;
  }

  /* ---------- exp / log / pow ---------- */
  const LN2_HI = 6.93147180369123816490e-01, LN2_LO = 1.90821492927058770002e-10, INV_LN2 = 1.44269504088896338700e+00;
  const P1 = 1.66666666666666019037e-01, P2 = -2.77777777770155933842e-03, P3 = 6.61375632143793436117e-05,
    P4 = -1.65339022054652515390e-06, P5 = 4.13813679705723846039e-08;
  function exp(x) {
    if (x !== x) return NaN;
    if (x > 709.782712893384) return Infinity;
    if (x < -745.1332191019411) return 0;
    if (x > -3.725290298461914e-9 && x < 3.725290298461914e-9) return 1 + x;
    const k = Math.floor(x * INV_LN2 + 0.5), hi = x - k * LN2_HI, lo = k * LN2_LO, r = hi - lo, t = r * r;
    const c = r - t * (P1 + t * (P2 + t * (P3 + t * (P4 + t * P5))));
    const y = 1 - ((lo - (r * c) / (2 - c)) - hi);
    return k === 0 ? y : y * pow2(k);
  }
  const LG1 = 6.666666666666735130e-01, LG2 = 3.999999999940941908e-01, LG3 = 2.857142874366239149e-01,
    LG4 = 2.222219843214978396e-01, LG5 = 1.818357216161805012e-01, LG6 = 1.531383769920937332e-01, LG7 = 1.479819860511658591e-01;
  function log(x) {
    if (x !== x || x < 0) return NaN;
    if (x === 0) return -Infinity;
    if (x === Infinity) return Infinity;
    let k = 0;
    if (x < 2.2250738585072014e-308) { x *= 18014398509481984; k = -54; }   // subnormaal: ×2^54
    let hx = hiWord(x);
    k += (hx >> 20) - 1023; hx &= 0x000fffff;
    const i = (hx + 0x95f64) & 0x100000;
    x = withHi(x, hx | (i ^ 0x3ff00000));                             // x in [√2/2, √2)
    k += i >> 20;
    const f = x - 1, s = f / (2 + f), z = s * s, w = z * z;
    const t1 = w * (LG2 + w * (LG4 + w * LG6)), t2 = z * (LG1 + w * (LG3 + w * (LG5 + w * LG7))), R = t2 + t1, hfsq = 0.5 * f * f;
    return k * LN2_HI - ((hfsq - (s * (hfsq + R) + k * LN2_LO)) - f);
  }
  function pow(x, y) {
    if (y === 0) return 1;
    if (x !== x || y !== y) return NaN;
    const yi = Math.floor(y) === y;
    if (yi && y > -65 && y < 65) {                                   // gehele macht: herhaald kwadrateren
      let n = y < 0 ? -y : y, b = x, r = 1;
      while (n > 0) { if (n & 1) r *= b; b *= b; n >>= 1; }
      return y < 0 ? 1 / r : r;
    }
    if (!(x - x === 0) || !(y - y === 0)) return Math.pow(x, y);     // oneindig: ligt in de standaard vast
    if (x === 0) return y > 0 ? 0 : Infinity;
    if (x < 0) { if (!yi) return NaN; const r = exp(y * log(-x)); return (y % 2 !== 0) ? -r : r; }
    return exp(y * log(x));
  }

  /* ---------- overig ---------- */
  function hypot(a, b, c) { return c === undefined ? Math.sqrt(a * a + b * b) : Math.sqrt(a * a + b * b + c * c); }
  const sq = x => x * x;

  VE.M = { sin, cos, atan, atan2, exp, log, pow, hypot, sq, PI: Math.PI };
})(window.VE = window.VE || {});
