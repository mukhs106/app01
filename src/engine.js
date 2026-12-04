// Pure logic, no DOM. Derives a version of a recipe from the untouched source plus
// { portions, applied (MiseMatch rule IDs), versionKey (Base44 prototype authored version) }.
//
// Calculation contract (from the brief):
//   factor = requested portions / base yield, applied to every quantity.
//   Nutrition totals come from the unrounded scaled quantities, then are divided by
//   planned portions or by the actual number of equal containers. Rounding happens
//   only in format.js, for display.

import {
  ITEMS, AMBIGUOUS, ALLERGEN_LABEL, SWAP_LIBRARY, DEVELOPMENT_HOLDS, DEMO_EDITORIAL,
  getRecipe, getSwap, getBundle, swapsFor, bundlesFor,
} from "./catalogue.js";
import { qty as fmtQty } from "./format.js";

export const MIN_PORTIONS = 1;
export const MAX_PORTIONS = 12; // the source app's setServings clamp
export const MAX_CONTAINERS = 24;
export const NUTRIENTS = ["protein", "fiber", "kcal", "carbs", "fat"];
const SPREAD = 0.15; // MiseMatch's ±15% band, carried forward for its fixture values

const UNIT = { g: ["mass", 1], kg: ["mass", 1000], ml: ["volume", 1], l: ["volume", 1000], tsp: ["volume", 4.93], tbsp: ["volume", 14.79], cup: ["volume", 240] };

// ------------------------------------------------------------ input validation

/** Parse a portions or containers field. Returns { ok, value } or { ok:false, error }. */
export function parseCount(raw, { min = 1, max = MAX_PORTIONS, noun = "portions" } = {}) {
  const text = String(raw ?? "").trim();
  if (text === "") return { ok: false, error: `Enter the number of ${noun}.` };
  if (!/^\d+$/.test(text)) return { ok: false, error: `Use a whole number of ${noun}.` };
  const value = Number(text);
  if (value === 0) return { ok: false, error: `The number of ${noun} can't be zero.` };
  if (value < min) return { ok: false, error: `Use at least ${min}.` };
  if (value > max) return { ok: false, error: `Use ${max} or fewer.` };
  return { ok: true, value };
}

// ------------------------------------------------------------ matching

export const normalizeName = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

/**
 * Exact matching only: a term matches an ingredient when it equals the catalogue ID,
 * its name, its short name or a confirmed alias, after normalisation. No substrings,
 * so "potato" never matches "sweet potato" and "egg" never matches "eggplant".
 * Ambiguous terms (dal, mutton, methi, rice, chana) need confirmation.
 * @returns {"exact" | "ambiguous" | "none"}
 */
export function matchTerm(term, ingredient) {
  const t = normalizeName(term);
  if (!t) return "none";
  const names = new Set();
  if (typeof ingredient === "string") names.add(normalizeName(ingredient));
  else {
    if (ingredient.itemId) {
      const item = ITEMS[ingredient.itemId];
      names.add(normalizeName(ingredient.itemId));
      if (item) {
        names.add(normalizeName(item.name));
        if (item.short) names.add(normalizeName(item.short));
        for (const a of item.aliases ?? []) names.add(normalizeName(a));
      }
    }
    if (ingredient.label) names.add(normalizeName(ingredient.label));
  }
  if (names.has(t)) return "exact";
  const amb = AMBIGUOUS[t];
  if (amb && ingredient.itemId && amb.candidates.includes(ingredient.itemId)) return "ambiguous";
  return "none";
}

// ------------------------------------------------------------ derivation

export function defaultState(recipe) {
  return { portions: recipe.servings, applied: [], versionKey: null };
}

export function derive(recipe, state) {
  const portions = state.portions;
  const factor = portions / recipe.servings;
  return recipe.model === "catalogue" ? deriveCatalogue(recipe, state, factor) : deriveAuthored(recipe, state, factor);
}

function deriveCatalogue(recipe, state, factor) {
  const r = recipe.raw;
  const applied = (state.applied ?? []).map(getSwap).filter((s) => s && s.recipe === recipe.id);
  const lines = r.ingredients.map((ing) => ({
    slot: ing.slot, group: ing.group, scaling: ing.scaling ?? "linear", optional: !!ing.optional,
    entries: [{ itemId: ing.item, qty: ing.qty, unit: ing.unit, prep: ing.prep, state: ing.state }],
    changedBy: [], addedBy: null, omitted: false,
  }));
  const bySlot = new Map(lines.map((l) => [l.slot, l]));
  for (const s of applied) {
    if (s.replace) {
      const l = bySlot.get(s.replace.slot);
      l.entries = s.replace.with.map((w) => ({ itemId: w.item, qty: w.qty, unit: w.unit, prep: w.prep }));
      l.changedBy.push(s.id);
    }
    if (s.omit) {
      const l = bySlot.get(s.omit);
      l.entries = []; l.omitted = true; l.changedBy.push(s.id);
    }
    for (const a of s.add ?? []) {
      const l = { slot: a.item, group: a.group ?? "main", scaling: "linear", optional: false, entries: [{ itemId: a.item, qty: a.qty, unit: a.unit, prep: a.prep }], changedBy: [s.id], addedBy: s.id, omitted: false };
      lines.push(l); bySlot.set(l.slot, l);
    }
  }
  for (const s of applied) for (const adj of s.adjust ?? []) {
    const l = bySlot.get(adj.slot);
    if (!l) continue;
    l.entries = l.entries.map((e) => ({ ...e, qty: e.qty * adj.factor }));
    l.changedBy.push(s.id);
  }
  // Linear scaling for every line (see contract above). The source's "pan" and
  // "taste" hints are kept as cooking notes, not as different arithmetic.
  for (const l of lines) l.entries = l.entries.map((e) => ({ ...e, qty: e.qty * factor, label: itemLabel(e.itemId) }));

  let steps = r.steps.map((s) => ({ id: s.id, template: s.text, original: s.text, changedBy: [], added: false }));
  for (const s of applied) {
    for (const [id, text] of Object.entries(s.steps ?? {})) {
      const st = steps.find((x) => x.id === id);
      if (st) { st.template = text; st.changedBy.push(s.id); }
    }
    for (const ins of s.addSteps ?? []) {
      const st = { id: ins.id, template: ins.text, original: null, changedBy: [s.id], added: true };
      const at = steps.findIndex((x) => x.id === ins.after);
      steps.splice(ins.after === "start" ? 0 : at === -1 ? steps.length : at + 1, 0, st);
    }
  }
  steps = steps.map((s) => ({ ...s, text: render(s.template, bySlot), cookText: renderAmounts(s.template, bySlot), originalText: s.original ? render(s.original, new Map(r.ingredients.map((i) => [i.slot, { entries: [{ itemId: i.item }] }]))) : null }));

  const minutes = r.minutes + applied.reduce((n, s) => n + (s.minutesDelta ?? 0), 0);
  return { recipe, portions: state.portions, factor, lines, steps, applied: applied.map((s) => s.id), versionKey: null, minutes, label: versionLabel(recipe, state) };
}

function render(text, bySlot) {
  return text.replace(/\{([\w-]+)\}/g, (_, key) => {
    const l = bySlot.get(key);
    if (!l) return key;
    if (l.omitted || !l.entries.length) return "(left out)";
    return l.entries.map((e) => shortLabel(e.itemId)).join(" and ");
  });
}

/**
 * Step text for the cook view: each {slot} placeholder gets its scaled amount, rounded
 * exactly as the ingredient list rounds it. Measured amounts read "480 g chickpeas"
 * (a leading "the" is dropped); bare counts read "onion (2)" so no plural is guessed.
 * A placeholder that can't be resolved shows its name without an amount. Free-text
 * amounts in the step ("about 250 ml water") are left exactly as written.
 */
function renderAmounts(text, bySlot) {
  return text.replace(/(\bthe )?\{([\w-]+)\}/gi, (whole, the, key) => {
    const l = bySlot.get(key);
    if (!l) return `${the ?? ""}${ITEMS[key] ? shortLabel(key) : key}`;
    if (l.omitted || !l.entries.length) return `${the ?? ""}(left out)`;
    const parts = l.entries.map((e) => amountPhrase(e));
    const counted = l.entries.every((e) => isCount(e.unit));
    return `${counted ? the ?? "" : ""}${parts.join(" and ")}`;
  });
}
const isCount = (unit) => unit === "" || unit === "piece" || unit == null;
function amountPhrase(e) {
  const name = shortLabel(e.itemId);
  if (e.qty == null) return name;
  const amount = fmtQty(e.qty, e.unit);
  return isCount(e.unit) ? `${name} (${amount})` : `${amount} ${name}`;
}

export const itemLabel = (id) => ITEMS[id]?.name ?? id;
export const shortLabel = (id) => (ITEMS[id] ? ITEMS[id].short ?? ITEMS[id].name.toLowerCase() : id);

function deriveAuthored(recipe, state, factor) {
  const r = recipe.raw;
  const version = state.versionKey ? (r.variations ?? []).find((v) => v.key === state.versionKey) : null;
  const ings = version?.ingredients ?? r.base_ingredients;
  const instr = version?.instructions ?? r.base_instructions;
  const lines = ings.map((i, n) => ({
    slot: `i${n}:${normalizeName(i.name)}`, group: "main", scaling: "linear", optional: false,
    entries: [{ label: i.name, qty: i.qty * factor, unit: i.unit, prep: i.note, allergens: i.allergens ?? [] }],
    changedBy: [], addedBy: null, omitted: false,
  }));
  if (version) {
    const baseNames = new Set(r.base_ingredients.map((i) => i.name));
    for (const l of lines) if (!baseNames.has(l.entries[0].label)) l.changedBy.push(version.key);
  }
  const baseSteps = r.base_instructions;
  const steps = instr.map((text, n) => ({ id: `s${n + 1}`, text, cookText: text, originalText: null, changedBy: version && !baseSteps.includes(text) ? [version.key] : [], added: false }));
  return { recipe, portions: state.portions, factor, lines, steps, applied: [], versionKey: version?.key ?? null, minutes: recipe.minutes, label: versionLabel(recipe, state), authoredNutrition: version?.nutrition ?? r.nutrition };
}

export function versionLabel(recipe, state) {
  if (recipe.model === "authored") {
    const v = state.versionKey ? (recipe.raw.variations ?? []).find((x) => x.key === state.versionKey) : null;
    return v ? v.name : "Original";
  }
  const applied = (state.applied ?? []).map(getSwap).filter(Boolean);
  if (!applied.length) return "Original";
  const bundle = bundlesFor(recipe.id).find((b) => b.swaps.length === applied.length && b.swaps.every((id) => state.applied.includes(id)));
  if (bundle) return bundle.label;
  // A rule that only adds ingredients reads as the state it leaves the dish in, named
  // from the catalogue item ("With extra-firm tofu"), not as the instruction in its
  // source label ("Add firm tofu"). See docs/EDITORIAL-NOTES.md.
  const parts = []; const withItems = [];
  for (const s of applied) {
    if (isAddOnly(s)) withItems.push(...s.add.map((a) => displayName(a.item)));
    else parts.push(s.label);
  }
  if (withItems.length) parts.push(`with ${withItems.join(" and ")}`);
  return parts.map((p, i) => (i ? lower(p) : p.charAt(0).toUpperCase() + p.slice(1))).join(", ");
}
const isAddOnly = (s) => (s.add ?? []).length > 0 && !s.replace && !s.omit && !(s.adjust ?? []).length && !Object.keys(s.steps ?? {}).length;
/** Catalogue display name in running text: "Extra-firm tofu" → "extra-firm tofu", "Eggs, large" → "eggs". */
export const displayName = (id) => (ITEMS[id] ? lower(ITEMS[id].name.split(",")[0]) : id);
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);

// ------------------------------------------------------------ nutrition

function grams(entry) {
  const item = ITEMS[entry.itemId];
  if (!item || entry.qty == null) return null;
  const u = UNIT[entry.unit];
  if (u?.[0] === "mass") return entry.qty * u[1];
  if (u?.[0] === "volume" && item.gPerMl) return entry.qty * u[1] * item.gPerMl;
  if (entry.unit === "" && item.gPerUnit) return entry.qty * item.gPerUnit;
  return null;
}

/**
 * Whole-pot totals. A nutrient with any missing contribution is unknown, never zero.
 * @returns {{ kind, nutrients: { [n]: { total: number|null, missing: string[] } }, includes: string, basis: string }}
 */
export function potNutrition(derived) {
  const recipe = derived.recipe;
  const nutrients = {};
  if (recipe.model === "catalogue") {
    for (const n of NUTRIENTS) nutrients[n] = { total: 0, missing: [] };
    for (const l of derived.lines) for (const e of l.entries) {
      const item = ITEMS[e.itemId];
      if (!item) { for (const n of NUTRIENTS) nutrients[n].missing.push(e.label ?? e.itemId); continue; }
      if (item.negligible) continue;
      const g = grams(e);
      for (const n of NUTRIENTS) {
        const per100 = item.nutrition?.[n];
        if (per100 == null || g == null) { if (!nutrients[n].missing.includes(item.name)) nutrients[n].missing.push(item.name); continue; }
        nutrients[n].total += (g * per100) / 100;
      }
    }
    for (const n of NUTRIENTS) if (nutrients[n].missing.length) nutrients[n].total = null;
    return { kind: "fixture", nutrients, includes: includesText(derived), basis: "Computed from MiseMatch fixture values per 100 g (rounded typical figures, not checked against a database record). Shown with the source's ±15% range." };
  }
  const per = derived.authoredNutrition ?? {};
  const base = recipe.servings;
  for (const n of NUTRIENTS) {
    const v = n === "fiber" ? per.fiber ?? per.fibre : per[n];
    nutrients[n] = v == null ? { total: null, missing: ["not in the source record"] } : { total: v * base * derived.factor, missing: [] };
  }
  return { kind: "authored", nutrients, includes: includesText(derived), basis: "Authored per-serving estimate from the Base44 prototype record, multiplied by its base yield. Not a measurement. No range is recorded." };
}

function includesText(derived) {
  const r = derived.recipe;
  if (r.model === "catalogue") {
    const serve = derived.lines.filter((l) => l.group === "serve" && l.entries.length);
    const sides = serve.map((l) => l.entries.map((e) => `${shortLabel(e.itemId)}${e.state === "dry" ? " (weighed uncooked)" : ""}`).join(" and "));
    return sides.length ? `${r.title} with ${sides.join(" and ")}, as in the source serving: "${r.servingDef}"` : `${r.title} only. Source serving: "${r.servingDef}"`;
  }
  return `${r.title} only. The source record doesn't say whether rice or roti is included, so assume it isn't.`;
}

/** One share of the pot. `shares` is planned portions or actual equal containers. */
export function perShare(pot, shares) {
  const out = {};
  for (const n of NUTRIENTS) {
    const { total, missing } = pot.nutrients[n];
    if (total == null || !shares) { out[n] = { mid: null, missing }; continue; }
    const mid = total / shares;
    out[n] = pot.kind === "fixture" ? { mid, low: mid * (1 - SPREAD), high: mid * (1 + SPREAD), missing } : { mid, missing };
  }
  return out;
}

// ------------------------------------------------------------ rule validity

/** Supported, untested or blocked for a set of MiseMatch rules (source semantics). */
export function comboStatus(recipeId, applied) {
  const swaps = applied.map(getSwap).filter(Boolean);
  const bundles = bundlesFor(recipeId);
  const blocked = [];
  const untested = [];
  for (let i = 0; i < swaps.length; i++) for (let j = i + 1; j < swaps.length; j++) {
    const a = swaps[i]; const b = swaps[j];
    const slotA = a.replace?.slot ?? a.omit; const slotB = b.replace?.slot ?? b.omit;
    const declared = (a.conflicts ?? []).find((c) => c.swap === b.id) ?? (b.conflicts ?? []).find((c) => c.swap === a.id);
    if (declared) blocked.push({ a: a.id, b: b.id, reason: declared.reason });
    else if (slotA && slotA === slotB) blocked.push({ a: a.id, b: b.id, reason: "Both change the same ingredient. Only one rule per ingredient at a time." });
    else if (!((a.combinesWith ?? []).includes(b.id) || (b.combinesWith ?? []).includes(a.id) || bundles.some((x) => x.swaps.includes(a.id) && x.swaps.includes(b.id)))) untested.push({ a: a.id, b: b.id });
  }
  return { status: blocked.length ? "blocked" : untested.length ? "untested" : "supported", blocked, untested };
}

export function servingIssues(applied, portions) {
  return applied.map(getSwap).filter((s) => s?.servingsRange && (portions < s.servingsRange[0] || portions > s.servingsRange[1]))
    .map((s) => ({
      swap: s.id,
      reason: `${s.label} is written for ${s.servingsRange[0]} to ${s.servingsRange[1]} portions.${portions < s.servingsRange[0] && s.servingsReason ? ` ${s.servingsReason}` : ""}`,
    }));
}

/**
 * Check a proposed target state. Never changes anything.
 * @returns {{ status: "supported"|"untested"|"blocked", reasons: string[], untested: string[] }}
 */
export function checkTarget(recipe, target) {
  if (recipe.model === "authored") {
    const ok = !target.versionKey || (recipe.raw.variations ?? []).some((v) => v.key === target.versionKey);
    return ok ? { status: "supported", reasons: [], untested: [] } : { status: "blocked", reasons: ["This version isn't in the recipe record."], untested: [] };
  }
  const unknown = target.applied.filter((id) => getSwap(id)?.recipe !== recipe.id);
  if (unknown.length) return { status: "blocked", reasons: ["This change isn't available for this recipe."], untested: [] };
  const combo = comboStatus(recipe.id, target.applied);
  const qty = servingIssues(target.applied, target.portions);
  const reasons = [...combo.blocked.map((b) => `${getSwap(b.a).label} and ${lower(getSwap(b.b).label)}: ${b.reason}`), ...qty.map((q) => q.reason)];
  if (reasons.length) return { status: "blocked", reasons, untested: [] };
  return { status: combo.status, reasons: [], untested: combo.untested.map((u) => `${getSwap(u.a).label} with ${lower(getSwap(u.b).label)}`) };
}

/** Target state for a comparison: a single rule added to the current version, an authored bundle, or an authored version. */
export function targetFor(recipe, current, option) {
  if (option.kind === "swap") return { ...current, applied: [...current.applied.filter((id) => id !== option.id), option.id] };
  if (option.kind === "bundle") return { ...current, applied: [...getBundle(option.id).swaps] };
  if (option.kind === "version") return { ...current, versionKey: option.id === "original" ? null : option.id };
  if (option.kind === "remove") return { ...current, applied: current.applied.filter((id) => id !== option.id) };
  throw new Error(`Unknown option kind ${option.kind}`);
}

// ------------------------------------------------------------ disclosures

/**
 * Allergen families, label checks and unknowns for a derived version. No diner is
 * needed. Nothing here says a dish is safe.
 */
export function disclosures(derived) {
  const contains = new Map(); // family -> Set(ingredient)
  const labelChecks = [];
  const unknown = [];
  for (const l of derived.lines) for (const e of l.entries) {
    if (derived.recipe.model === "catalogue") {
      const item = ITEMS[e.itemId];
      if (!item) { unknown.push(e.label ?? e.itemId); continue; }
      for (const t of item.contains ?? []) add(contains, ALLERGEN_LABEL[t] ?? t, item.short ?? item.name.toLowerCase());
      if (item.labelCheck) labelChecks.push({ ingredient: item.short ?? item.name.toLowerCase(), text: item.labelCheck });
    } else {
      for (const t of e.allergens ?? []) add(contains, t === "nuts" ? "tree nuts" : t, e.label.toLowerCase());
    }
  }
  return { contains, labelChecks, unknown, authoredOnly: derived.recipe.model === "authored" };
}
const add = (m, k, v) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(v); };

/** What a change introduces or removes, so it can be shown in the preview and on the applied recipe. */
export function disclosureDiff(before, after) {
  const a = disclosures(before); const b = disclosures(after);
  const introduced = [...b.contains.keys()].filter((k) => !a.contains.has(k)).map((k) => ({ family: k, via: [...b.contains.get(k)] }));
  const removed = [...a.contains.keys()].filter((k) => !b.contains.has(k));
  const seen = new Set(a.labelChecks.map((x) => x.ingredient));
  const newChecks = b.labelChecks.filter((x) => !seen.has(x.ingredient));
  const newUnknown = b.unknown.filter((x) => !a.unknown.includes(x));
  return { introduced, removed, labelChecks: newChecks, unknown: newUnknown };
}

// ------------------------------------------------------------ the comparison

export function compare(recipe, current, option) {
  const target = targetFor(recipe, current, option);
  const check = checkTarget(recipe, target);
  const before = derive(recipe, current);
  const after = derive(recipe, target);
  const potA = potNutrition(before); const potB = potNutrition(after);
  const perA = perShare(potA, current.portions); const perB = perShare(potB, target.portions);

  const key = (l) => l.slot;
  const mapA = new Map(before.lines.map((l) => [key(l), l]));
  const mapB = new Map(after.lines.map((l) => [key(l), l]));
  const slots = [...new Set([...mapA.keys(), ...mapB.keys()])];
  const rows = [];
  for (const s of slots) {
    const la = mapA.get(s); const lb = mapB.get(s);
    const sig = (l) => (l ? l.entries.map((e) => `${e.itemId ?? e.label}:${e.qty.toFixed(4)}${e.unit}`).join("|") : "");
    if (sig(la) !== sig(lb)) rows.push({ slot: s, before: la ?? null, after: lb ?? null });
  }
  const newSwaps = after.applied.filter((id) => !before.applied.includes(id)).map(getSwap);
  const steps = after.steps.filter((st) => {
    const old = before.steps.find((x) => x.id === st.id);
    return !old || old.text !== st.text;
  }).map((st) => ({ ...st, previous: before.steps.find((x) => x.id === st.id)?.text ?? null }));
  const droppedSteps = before.steps.filter((st) => !after.steps.some((x) => x.id === st.id));
  return {
    option, target, check, before, after, potA, potB, perA, perB, rows, steps, droppedSteps, newSwaps,
    bundle: option.kind === "bundle" ? getBundle(option.id) : null,
    disclosure: disclosureDiff(before, after),
  };
}

// ------------------------------------------------------------ the one suggestion

/**
 * At most one optional suggestion for the selected batch, shown at the portions
 * decision. No goal is assumed: the candidate must be authored with a protein or
 * fiber reason, valid for this batch, and describe a concrete per-portion change.
 * Ranking (no preference or pantry input in the demo, so those signals are omitted):
 * a recipe's editorial lead if valid, else the largest protein + fiber change per
 * portion, then fewer changes, then less time.
 */
export function leadSuggestion(recipe, state) {
  if (recipe.model === "authored") {
    if (state.versionKey) return null;
    const base = derive(recipe, state);
    const opts = (recipe.raw.variations ?? []).filter((v) => v.nutrition && v.key !== recipe.raw.variations[0]?.key);
    for (const v of opts) {
      const c = compare(recipe, state, { kind: "version", id: v.key });
      const gain = (c.perB.protein.mid ?? 0) - (c.perA.protein.mid ?? 0);
      if (c.check.status === "supported" && gain >= 2) return { option: { kind: "version", id: v.key }, label: v.name, outcome: outcomeText(c), reason: "An authored version of this dish in the Base44 prototype record.", compare: c, base };
    }
    return null;
  }
  if (state.applied.length) return null;
  const pool = swapsFor(recipe.id).filter((s) => s.reasons.some((r) => r === "protein" || r === "fiber"));
  const scored = [];
  for (const s of pool) {
    const c = compare(recipe, state, { kind: "swap", id: s.id });
    if (c.check.status !== "supported") continue;
    const d = (n) => (c.perB[n].mid ?? 0) - (c.perA[n].mid ?? 0);
    const gain = d("protein") + d("fiber");
    if (gain < 2) continue;
    scored.push({ s, c, gain });
  }
  const lead = DEMO_EDITORIAL.leadSuggestion[recipe.id];
  scored.sort((a, b) => Number(b.s.id === lead?.swap) - Number(a.s.id === lead?.swap) || b.gain - a.gain || (a.s.minutesDelta ?? 0) - (b.s.minutesDelta ?? 0));
  const top = scored[0];
  if (!top) return null;
  return { option: { kind: "swap", id: top.s.id }, label: top.s.label, outcome: outcomeText(top.c), reason: top.s.summary, compare: top.c, editorial: top.s.id === lead?.swap ? lead.why : null };
}

function outcomeText(c, min = 1) {
  const parts = [];
  for (const n of ["protein", "fiber"]) {
    const a = c.perA[n].mid; const b = c.perB[n].mid;
    if (a == null || b == null) continue;
    const d = b - a;
    if (Math.abs(d) >= min) parts.push(`about ${Math.round(Math.abs(d))} g ${d > 0 ? "more" : "less"} ${n}`);
  }
  if (!parts.length) return null;
  const s = parts.join(" and ") + " per portion";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Benefit and cost of a comparison in two short lines, built only from the compare
 * result: what goes into the pot (scaled to this batch, named from the catalogue),
 * then the per-portion change, the extra time and any new preparation.
 * @returns {{ headline: string, detail: string|null }}
 */
export function changeSummary(c) {
  const name = (e) => (e.itemId ? displayName(e.itemId) : lower(e.label));
  const amount = (l) => l.entries.map((e) => `${fmtQty(e.qty, e.unit)} ${name(e)}`).join(" and ");
  const where = (l) => (l.group === "serve" ? "to serve" : "to the pot");
  const added = c.rows.filter((r) => !r.before && r.after?.entries.length);
  const removed = c.rows.filter((r) => r.before?.entries.length && (!r.after || !r.after.entries.length));
  const changed = c.rows.filter((r) => r.before?.entries.length && r.after?.entries.length);
  const phrases = [];
  // Authored versions have no shared slots: one out and one in reads as a replacement.
  if (added.length === 1 && removed.length === 1 && !changed.length) phrases.push(`Use ${amount(added[0].after)} instead of ${amount(removed[0].before)}`);
  else {
    for (const r of changed) {
      const same = r.before.entries.map(name).join() === r.after.entries.map(name).join();
      phrases.push(same ? `Use ${amount(r.after)} instead of ${r.before.entries.map((e) => fmtQty(e.qty, e.unit)).join(" and ")}` : `Use ${amount(r.after)} instead of ${amount(r.before)}`);
    }
    for (const r of added) phrases.push(`Add ${amount(r.after)} ${where(r.after)}`);
    for (const r of removed) phrases.push(`Leave out the ${r.before.entries.map(name).join(" and ")}`);
  }
  const shown = phrases.length > 2 ? [...phrases.slice(0, 2), `${phrases.length - 2} more ingredient ${phrases.length - 2 === 1 ? "change" : "changes"}`] : phrases;
  const headline = shown.length ? shown.map((p, i) => (i ? lower(p) : p)).join("; ") : "Same ingredients, different method";

  const bits = [];
  // Changes under 2 g a portion sit inside the estimate's own range, so they aren't headlined.
  const outcome = outcomeText(c, 2);
  if (outcome) bits.push(outcome);
  const dm = (c.after.minutes ?? 0) - (c.before.minutes ?? 0);
  if (c.after.minutes != null && c.before.minutes != null && dm !== 0) bits.push(`about ${Math.abs(dm)} min ${dm > 0 ? "longer" : "shorter"}`);
  for (const s of c.newSwaps) {
    if (s.planAhead) bits.push(lower(s.planAhead.replace(/\.$/, "")));
    for (const r of s.requires ?? []) bits.push(lower(r.replace(/\.$/, "")));
  }
  const detail = bits.length ? bits.map((b, i) => (i ? b : b.charAt(0).toUpperCase() + b.slice(1))).join(" · ") : null;
  return { headline, detail };
}

/**
 * Everything the cook will do differently, merged into one list in the order they'll
 * meet it: the day before, before starting, prep, the method steps in cooking order,
 * adjustments, then what they'll notice when eating. Built from the compare result.
 */
export function differences(c) {
  const out = [];
  const multi = c.newSwaps.length > 1;
  const who = (s) => (multi ? s.label : null);
  for (const s of c.newSwaps) if (s.planAhead) out.push({ kind: "Day before", text: s.planAhead, who: who(s) });
  for (const s of c.newSwaps) for (const r of s.requires ?? []) out.push({ kind: "Before you start", text: r, who: who(s) });
  for (const s of c.newSwaps) if (s.effects?.cooking) out.push({ kind: "Prep and cooking", text: s.effects.cooking, who: who(s) });
  const order = c.after.steps.map((x) => x.id);
  // Authored versions rewrite the whole method, so their steps don't pair up by position:
  // no "Was" text for them.
  for (const st of c.steps) out.push({ kind: st.previous ? "Changed step" : "New step", text: st.cookText ?? st.text, was: st.previous && c.before.recipe.model === "catalogue" ? c.before.steps.find((x) => x.id === st.id)?.cookText ?? st.previous : null, at: order.indexOf(st.id) });
  for (const st of c.droppedSteps) out.push({ kind: "Removed step", text: st.cookText ?? st.text });
  for (const s of c.newSwaps) for (const b of s.balance ?? []) out.push({ kind: "Adjust", text: `${b.change}. ${b.why}`, who: who(s) });
  const EAT = [["texture", "Texture"], ["aroma", "Taste"], ["richness", "Richness"], ["acidity", "Acidity"]];
  for (const [k, label] of EAT) for (const s of c.newSwaps) if (s.effects?.[k]) out.push({ kind: label, text: s.effects[k], who: who(s) });
  for (const s of c.newSwaps) if (s.effects?.unchanged) out.push({ kind: "Stays the same", text: s.effects.unchanged, who: who(s) });
  return out;
}

// ------------------------------------------------------------ the "All swaps" list

/**
 * Every authored option for a recipe, each with its current state and, when it
 * can't be used, the reason. Nothing is dropped, including ineligible rules.
 */
export function allOptions(recipe, state) {
  const out = { versions: [], singles: [], bundles: [], explained: [], general: [], holds: [] };
  if (recipe.model === "catalogue") {
    for (const s of swapsFor(recipe.id)) {
      const inUse = state.applied.includes(s.id);
      const check = inUse ? checkTarget(recipe, state) : checkTarget(recipe, targetFor(recipe, state, { kind: "swap", id: s.id }));
      out.singles.push({ kind: "swap", id: s.id, label: s.label, summary: s.summary, inUse, check, evidence: "Suggested" });
    }
    for (const b of bundlesFor(recipe.id)) {
      const inUse = b.swaps.length === state.applied.length && b.swaps.every((id) => state.applied.includes(id));
      out.bundles.push({ kind: "bundle", id: b.id, label: b.label, summary: b.notes, members: b.swaps.map((id) => getSwap(id).label), inUse, check: checkTarget(recipe, targetFor(recipe, state, { kind: "bundle", id: b.id })), evidence: "Suggested" });
    }
    for (const [slot, list] of Object.entries(recipe.raw.unsupported ?? {})) for (const u of list) out.explained.push({ label: u.label, slot, reason: u.reason, kind: "unsupported" });
    for (const [slot, reason] of Object.entries(recipe.raw.noSwap ?? {})) out.explained.push({ label: `No swap for ${shortLabel(recipe.raw.ingredients.find((i) => i.slot === slot)?.item ?? slot)}`, slot, reason, kind: "no-swap" });
  } else {
    const vars = recipe.raw.variations ?? [];
    for (const v of vars) {
      const isBase = v === vars[0] && sameIngredients(v.ingredients, recipe.raw.base_ingredients);
      const key = isBase ? "original" : v.key;
      const inUse = isBase ? !state.versionKey : state.versionKey === v.key;
      out.versions.push({ kind: "version", id: key, sourceKey: v.key, label: v.name, inUse, check: { status: "supported", reasons: [], untested: [] }, evidence: "Authored version" });
    }
    for (const sw of recipe.raw.swaps ?? []) if (!DEVELOPMENT_HOLDS.some((h) => h.id === sw.key)) out.explained.push({ label: `${sw.from} to ${sw.to}`, reason: "Recipe swap in the source record with no quantity rule the demo can apply.", kind: "unsupported" });
  }
  out.general = generalRules(recipe, state);
  out.holds = DEVELOPMENT_HOLDS.filter((h) => h.recipeIds.includes(recipe.id));
  return out;
}
const sameIngredients = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The Base44 prototype's 21 general swaps, preserved and checked against this recipe by exact
 * ingredient match. None is eligible: the source records no ingredient role,
 * preparation, serving bounds or combination constraints for them.
 */
export function generalRules(recipe, state) {
  const derived = derive(recipe, { ...state, applied: [], versionKey: null });
  const entries = derived.lines.flatMap((l) => l.entries.map((e) => ({ slot: l.slot, e })));
  const out = [];
  for (const rule of SWAP_LIBRARY) {
    let hit = null; let ambiguous = null;
    for (const { slot, e } of entries) {
      const m = matchTerm(rule.from, { itemId: e.itemId, label: e.label });
      if (m === "exact") { hit = { slot, e }; break; }
      if (m === "ambiguous") ambiguous = { slot, e };
    }
    if (!hit && !ambiguous) continue;
    const ing = hit ?? ambiguous;
    const name = ing.e.itemId ? shortLabel(ing.e.itemId) : ing.e.label.toLowerCase();
    if ((rule.exclude ?? []).some((w) => normalizeName(name).includes(w))) continue; // the source's own exclusion
    let reason;
    const specific = recipe.model === "catalogue" ? swapsFor(recipe.id).find((s) => s.replace?.slot === ing.slot || s.omit === ing.slot) : null;
    if (!hit) reason = `"${rule.from}" is ambiguous here (${AMBIGUOUS[normalizeName(rule.from)]?.why ?? "more than one ingredient"}). Needs confirmation before it can apply.`;
    else if (specific) reason = `A recipe rule covers the ${name}: "${specific.label}". Recipe rules take priority.`;
    else reason = `General rule. Its role, preparation, quantity and serving range aren't confirmed for the ${name} in this dish, so it isn't offered.`;
    const adds = (rule.adds ?? []).map((t) => (t === "nuts" ? "tree nuts" : t));
    out.push({ id: rule.key, label: `${rule.from.charAt(0).toUpperCase() + rule.from.slice(1)} to ${lower(rule.to)}`, reason, adds, matched: name });
  }
  return out;
}

export { getRecipe, getSwap, getBundle };
