// Display rounding only. Calculations always use unrounded values.
// Practical rounding follows MiseMatch's units.js.

const MEASURE = new Set(["g", "kg", "ml", "l", "tsp", "tbsp", "cup"]);
const FRACTIONS = [[0.25, "¼"], [0.5, "½"], [0.75, "¾"]];
const COUNT_WORDS = { piece: ["", ""], leaf: ["leaf", "leaves"], stick: ["stick", "sticks"], cloves: ["clove", "cloves"] };

const roundTo = (v, step) => Math.round(v / step) * step;

export function practical(qty, unit) {
  if (qty <= 0) return 0;
  if (MEASURE.has(unit)) {
    if (unit === "tsp" || unit === "tbsp" || unit === "cup") return Math.max(0.25, roundTo(qty, 0.25));
    if (qty < 20) return Math.max(1, Math.round(qty));
    if (qty < 200) return roundTo(qty, 5);
    return roundTo(qty, 10);
  }
  return Math.max(0.25, roundTo(qty, unit === "" || unit === "piece" ? 0.5 : 1));
}

function fraction(value) {
  const whole = Math.floor(value + 1e-9);
  const rest = value - whole;
  if (rest < 0.01) return String(whole);
  const f = FRACTIONS.find(([v]) => Math.abs(v - rest) < 0.01);
  if (f) return whole ? `${whole}${f[1]}` : f[1];
  return String(Number(value.toFixed(2)));
}

export function qty(q, unit) {
  const v = practical(q, unit);
  if (unit === "g" && v >= 1000) return `${Number((v / 1000).toFixed(2))} kg`;
  if (unit === "ml" && v >= 1000) return `${Number((v / 1000).toFixed(2))} l`;
  if (unit === "g" || unit === "ml") return `${v} ${unit}`;
  const num = fraction(v);
  if (MEASURE.has(unit)) return `${num} ${unit}`;
  const w = COUNT_WORDS[unit];
  if (w) return w[0] ? `${num} ${v > 1 ? w[1] : w[0]}` : num;
  return unit ? `${num} ${unit}` : num;
}

const UNIT = { protein: "g", fiber: "g", carbs: "g", fat: "g", kcal: "kcal" };
export const NUTRIENT_LABEL = { protein: "Protein", fiber: "Fiber", kcal: "Energy", carbs: "Carbs", fat: "Fat" };

/** "about 21 g (18–25)", "about 300 kcal", or "Unavailable". */
export function nutrient(v, n) {
  if (!v || v.mid == null) return "Unavailable";
  const u = UNIT[n];
  const r = n === "kcal" ? (x) => Math.round(x / 10) * 10 : (x) => Math.round(x);
  const mid = r(v.mid);
  if (v.low == null) return `about ${mid} ${u}`;
  const lo = n === "kcal" ? r(v.low) : Math.floor(v.low); const hi = n === "kcal" ? r(v.high) : Math.ceil(v.high);
  return lo === hi ? `about ${mid} ${u}` : `about ${mid} ${u} (${lo}–${hi})`;
}

export function shareText(n) {
  const words = { 1: "the whole pot", 2: "half the pot", 3: "a third of the pot", 4: "a quarter of the pot" };
  return words[n] ?? `1/${n} of the pot`;
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function date(iso) {
  try { return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }); } catch { return iso; }
}
