/* Noughts & more: Maths sprint. The questions: short enough to read at a glance, always with a whole-number answer. */
'use strict';

const MATHS_LEVELS = ['g45', 'g67', 'g89', 'high', 'uni'];
const MATHS_SUP = { 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const MATHS_SUB = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];

// One question for a level. `R` gives numbers from 0 up to 1. Returns { q: the text, a: the answer, k: the kind of question }.
function mathsQ(level, R) {
  const int = (lo, hi) => lo + Math.floor(R() * (hi - lo + 1)), pick = arr => arr[Math.floor(R() * arr.length)];
  const neg = n => (n < 0 ? `−${-n}` : String(n)), par = n => (n < 0 ? `(−${-n})` : String(n));
  const co = (c, v) => (c === 1 ? v : c === -1 ? `−${v}` : `${neg(c)}${v}`);                 // 3x, x, −x
  const plus = n => (n < 0 ? ` − ${-n}` : ` + ${n}`);                                        // … + 5, … − 5
  const sub = n => String(n).split('').map(d => MATHS_SUB[+d]).join('');
  const fact = n => (n < 2 ? 1 : n * fact(n - 1)), choose = (n, k) => fact(n) / fact(k) / fact(n - k), gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const kinds = {
    g45: {
      add() { const a = int(12, 89), b = int(11, 89); return [`${a} + ${b}`, a + b]; },
      sub() { const b = int(11, 79), a = b + int(3, 60); return [`${a} − ${b}`, a - b]; },
      mul() { const a = int(3, 12), b = int(3, 12); return [`${a} × ${b}`, a * b]; },
      div() { const b = int(3, 12), a = int(3, 12); return [`${a * b} ÷ ${b}`, a]; },
      mix() { const a = int(2, 9), b = int(2, 9), c = int(3, 30); return [`${a} × ${b} + ${c}`, a * b + c]; },
      three() { const a = int(10, 50), b = int(10, 50), c = int(5, 30); return [`${a} + ${b} − ${c}`, a + b - c]; },
      big() { const a = int(2, 9), b = pick([20, 30, 40, 50, 60, 70, 80, 90]); return [`${a} × ${b}`, a * b]; },
      half() { const a = 2 * int(13, 95); return [pick([`Half of ${a}`, `${a} ÷ 2`]), a / 2]; },
      miss() { const a = int(6, 40), b = int(6, 40); return [`${a} + ? = ${a + b}`, b]; },
    },
    g67: {
      negadd() { const a = int(3, 20), b = int(3, 25); return [`−${a} + ${b}`, b - a]; },
      negsub() { const a = int(2, 15), b = int(2, 15); return [`${a} − (−${b})`, a + b]; },
      negmul() { const a = int(2, 9), b = int(2, 9); return pick([[`(−${a}) × ${b}`, -a * b], [`(−${a}) × (−${b})`, a * b]]); },
      pct() { const p = pick([10, 20, 25, 50, 75]), n = (p === 25 || p === 75 ? 4 : p === 20 ? 5 : p === 10 ? 10 : 2) * int(2, 12); return [`${p}% of ${n}`, p * n / 100]; },
      order() { const a = int(2, 9), b = int(2, 9), c = int(2, 9); return pick([[`${a} + ${b} × ${c}`, a + b * c], [`(${a} + ${b}) × ${c}`, (a + b) * c], [`${a * b + c} − ${a} × ${b}`, c]]); },
      sq() { const a = int(4, 15); return [`${a}²`, a * a]; },
      eq1() { const x = int(2, 15), a = int(2, 9), b = int(1, 20); return [`${a}x + ${b} = ${a * x + b},  x = ?`, x]; },
      eq2() { const x = int(3, 20), a = int(2, 15); return pick([[`x − ${a} = ${neg(x - a)},  x = ?`, x], [`x ÷ ${a} = ${x},  x = ?`, a * x]]); },
      frac() { const d = pick([3, 4, 5, 6, 8]), n = int(1, d - 1), m = d * int(2, 9); return [`${n}/${d} of ${m}`, n * m / d]; },
      ratio() { const a = int(2, 9), k = int(2, 9), b = int(2, 9); return [`${a} : ${b} = ${a * k} : ?`, b * k]; },
    },
    g89: {
      lin() { const x = int(-9, 12) || 4, a = int(3, 9), c = int(1, a - 1), b = int(-15, 15) || 2, d = (a - c) * x + b; return [`${a}x${plus(b)} = ${co(c, 'x')}${plus(d)},  x = ?`, x]; },
      pow() { const [b, n] = pick([[2, 5], [2, 6], [2, 7], [2, 8], [3, 3], [3, 4], [5, 3], [4, 3], [10, 3], [2, 10]]); return [`${b}${n < 10 ? MATHS_SUP[n] : '¹⁰'}`, b ** n]; },
      root() { const a = int(6, 25); return [`√${a * a}`, a]; },
      cbrt() { const a = int(2, 6); return [`∛${a ** 3}`, a]; },
      dsq() { const b = int(3, 12), a = b + int(1, 6); return [`${a}² − ${b}²`, a * a - b * b]; },
      quad() { const p = int(-6, 5) || -2, q = p + int(1, 7), s = p + q, m = p * q; return [`x² ${s < 0 ? '+' : '−'} ${Math.abs(s)}x ${m < 0 ? '−' : '+'} ${Math.abs(m)} = 0,  larger x = ?`.replace('− 0x ', '').replace('+ 0x ', '').replace(' + 0 =', ' ='), q]; },
      sys() { const x = int(2, 15), y = int(1, x - 1); return [`x + y = ${x + y},  x − y = ${x - y},  x = ?`, x]; },
      fn() { const a = int(-6, 9) || 3, b = int(-9, 12), k = int(-5, 8); return [`f(x) = ${co(a, 'x')}${plus(b)},  f(${neg(k)}) = ?`, a * k + b]; },
      slope() { const m = int(-5, 6) || 2, x1 = int(-4, 4), y1 = int(-6, 6), dx = int(1, 4); return [`Slope through (${neg(x1)}, ${neg(y1)}) and (${neg(x1 + dx)}, ${neg(y1 + m * dx)})`, m]; },
      pyth() { const [a, b, c] = pick([[3, 4, 5], [6, 8, 10], [5, 12, 13], [8, 15, 17], [9, 12, 15], [7, 24, 25]]); return [`Right triangle, legs ${a} and ${b}. Hypotenuse?`, c]; },
      abs() { const a = int(2, 12), b = a + int(2, 15); return [`|${a} − ${b}| + |−${a}|`, b]; },
    },
    high: {
      log() { const b = pick([2, 3, 5, 10]), k = b === 2 ? int(3, 10) : b === 10 ? int(2, 6) : int(2, 4); return [`log${sub(b)} ${b ** k}`, k]; },
      expo() { const b = pick([2, 3, 5]), k = b === 2 ? int(4, 10) : int(2, 5); return [`${b}ˣ = ${b ** k},  x = ?`, k]; },
      deriv() { const a = int(1, 5), b = int(1, 6), k = int(1, 4); return [`f(x) = ${co(a, 'x³')} + ${co(b, 'x²')},  f′(${k}) = ?`, 3 * a * k * k + 2 * b * k]; },
      deriv2() { const a = int(2, 9), b = int(2, 12), k = int(-3, 5); return [`f(x) = ${co(a, 'x²')} − ${co(b, 'x')},  f′(${neg(k)}) = ?`, 2 * a * k - b]; },
      comb() { const n = int(5, 9), k = int(2, 3); return [`C(${n}, ${k})`, choose(n, k)]; },
      fact() { const n = int(3, 6); return pick([[`${n}!`, fact(n)], [`${n + 2}! ÷ ${n}!`, (n + 2) * (n + 1)]]); },
      series() { const n = pick([10, 12, 15, 20, 24, 30, 40, 50, 100]); return [`1 + 2 + 3 + … + ${n}`, n * (n + 1) / 2]; },
      arith() { const a = int(2, 12), d = int(2, 9), n = int(8, 25); return [`Sequence ${a}, ${a + d}, ${a + 2 * d}, …  term ${n} = ?`, a + (n - 1) * d]; },
      geo() { const a = int(1, 4), r = pick([2, 3]), n = r === 2 ? int(5, 9) : int(4, 6); return [`Sequence ${a}, ${a * r}, ${a * r * r}, …  term ${n} = ?`, a * r ** (n - 1)]; },
      vertex() { const h = int(-6, 7) || 3, k = int(-9, 9); return [`Least value of (x ${h < 0 ? '+' : '−'} ${Math.abs(h)})²${plus(k)}`, k]; },
      cmod() { const [a, b, c] = pick([[3, 4, 5], [5, 12, 13], [8, 6, 10], [8, 15, 17], [12, 9, 15], [24, 7, 25]]); return [`|${a} ${R() < 0.5 ? '+' : '−'} ${b}i|`, c]; },
      trig() { const [q, a] = pick([['sin 90°', 1], ['cos 0°', 1], ['cos 180°', -1], ['tan 45°', 1], ['sin 270°', -1], ['cos 90°', 0], ['2 sin 30°', 1], ['4 cos 60°', 2], ['sin² 40° + cos² 40°', 1]]); return [q, a]; },
    },
    uni: {
      det() { const a = int(-5, 7), b = int(-5, 7), c = int(-5, 7), d = int(-5, 7); return [`det [[${neg(a)}, ${neg(b)}], [${neg(c)}, ${neg(d)}]]`, a * d - b * c]; },
      trace() { const a = int(-6, 9), b = int(1, 7), c = int(1, 7), d = int(-6, 9); return [`Sum of eigenvalues of [[${neg(a)}, ${b}], [${c}, ${neg(d)}]]`, a + d]; },
      eprod() { const a = int(1, 6), b = int(1, 5), c = int(1, 5), d = int(1, 6); return [`Product of eigenvalues of [[${a}, ${b}], [${c}, ${d}]]`, a * d - b * c]; },
      int1() { const a = int(2, 8), k = 2 * int(1, 5); return [`∫${sub(0)}${String(a).split('').map(d => ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'][+d]).join('')} ${co(k, 'x')} dx`, k * a * a / 2]; },
      int2() { const a = int(2, 5); return pick([[`∫${sub(0)}${['⁰', '¹', '²', '³', '⁴', '⁵'][a]} 3x² dx`, a ** 3], [`∫${sub(0)}${['⁰', '¹', '²', '³', '⁴', '⁵'][a]} 4x³ dx`, a ** 4]]); },
      lim1() { const k = int(2, 12); return pick([[`lim x→0  sin(${k}x) ÷ x`, k], [`lim x→0  (e^(${k}x) − 1) ÷ x`, k], [`lim x→0  tan(${k}x) ÷ x`, k]]); },
      lim2() { const a = int(2, 9), b = int(1, 9), c = int(1, 9); return [`lim x→∞  (${a}x² + ${b}x) ÷ (x² + ${c})`, a]; },
      mod() { const m = pick([5, 7, 11, 13]), b = int(2, m - 1), n = int(3, 12); let v = 1; for (let i = 0; i < n; i++) v = v * b % m; return [`${b}^${n} mod ${m}`, v]; },
      gcd() { const g = pick([6, 8, 9, 12, 14, 15, 18, 21]), a = g * int(2, 7), b = g * int(2, 7); return a === b ? null : [`gcd(${a}, ${b})`, gcd(a, b)]; },
      dexp() { const k = int(2, 9), a = int(2, 6); return pick([[`d/dx e^(${k}x) at x = 0`, k], [`d/dx ln(x^${k}) at x = 1`, k], [`d/dx (x · eˣ) at x = 0`, 1], [`d/dx (${a}x² · eˣ) at x = 0`, 0], [`d/dx sin(${k}x) at x = 0`, k]]); },
      dot() { const a = int(-5, 6), b = int(-5, 6), c = int(-5, 6), d = int(-5, 6), e = int(-4, 4), f = int(-4, 4); return [`(${neg(a)}, ${neg(b)}, ${neg(e)}) · (${neg(c)}, ${neg(d)}, ${neg(f)})`, a * c + b * d + e * f]; },
      sumsq() { const n = int(3, 7); return [`Σ k² for k = 1 … ${n}`, n * (n + 1) * (2 * n + 1) / 6]; },
      sets() { const n = int(3, 10); return pick([[`Subsets of a set with ${n} elements`, 2 ** n], [`Order of the group S${sub(Math.min(n, 6))}`, fact(Math.min(n, 6))]]); },
      partial() { const a = int(2, 6), b = int(2, 6), x = int(1, 4), y = int(1, 4); return [`f = ${a}x²y + ${b}y,  ∂f/∂x at (${x}, ${y})`, 2 * a * x * y]; },
      taylor() { const k = int(2, 6); return pick([[`Coefficient of x² in (1 + x)^${k + 2}`, choose(k + 2, 2)], [`Coefficient of x in e^(${k}x)`, k]]); },
    },
  };
  const set = kinds[level] || kinds.g45, names = Object.keys(set);
  for (let tries = 0; tries < 40; tries++) {
    const k = pick(names), out = set[k]();
    if (!out || out[1] === null || !Number.isInteger(out[1]) || Math.abs(out[1]) > 99999 || Object.is(out[1], -0)) continue;
    return { q: out[0], a: out[1], k };
  }
  return { q: '7 × 8', a: 56, k: 'mul' };
}
