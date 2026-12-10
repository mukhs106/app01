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
  STEP_TEXT, PROSE_AMOUNTS, NO_SWAP_SHORT, RELATED_DISH, PUBLISHED, FORM_WORD, BUNDLE_SHORT,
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
  let lines = r.ingredients.map((ing) => ({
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
  // A change can bring in an ingredient the recipe already lists (butter → neutral oil when
  // there's oil already). List it once, with the amounts added together, so the ingredient
  // list and the method don't name it twice. Only lines a change produced are merged.
  for (const l of lines) {
    if (l.omitted || l.entries.length !== 1 || !l.changedBy.length) continue;
    const e = l.entries[0];
    const twin = lines.find((o) => o !== l && !o.mergedInto && !o.omitted && o.group === l.group && o.entries.length === 1
      && o.entries[0].itemId === e.itemId && o.entries[0].unit === e.unit);
    if (!twin) continue;
    twin.entries = [{ ...twin.entries[0], qty: twin.entries[0].qty + e.qty }];
    twin.changedBy = [...new Set([...twin.changedBy, ...l.changedBy])];
    l.mergedInto = twin;
    bySlot.set(l.slot, twin);
  }
  lines = lines.filter((l) => !l.mergedInto);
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
  // Editorial method text (STEP_TEXT) says where parallel work starts. The source text stays as `original`.
  for (const st of steps) if (STEP_TEXT[st.id]) st.template = STEP_TEXT[st.id];
  const prose = factor === 1 ? [] : PROSE_AMOUNTS[recipe.id] ?? [];
  const scaleProse = (t) => prose.reduce((acc, p) => (acc.includes(p.find) ? acc.replace(p.find, p.say(fmtQty(p.ml * factor, "ml"))) : acc), t);
  steps = steps.map((s) => ({ ...s, text: render(s.template, bySlot), cookText: scaleProse(renderAmounts(s.template, bySlot)), originalText: s.original ? render(s.original, new Map(r.ingredients.map((i) => [i.slot, { entries: [{ itemId: i.item }] }]))) : null }));

  const minutes = r.minutes + applied.reduce((n, s) => n + (s.minutesDelta ?? 0), 0);
  return { recipe, portions: state.portions, factor, lines, steps, applied: applied.map((s) => s.id), versionKey: null, minutes, label: versionLabel(recipe, state) };
}

/** "the neutral oil with the neutral oil" → "the neutral oil", after two slots became one ingredient. */
const once = (t) => t.replace(/\b((?:[\w½¼¾.\/-]+ ){0,3}[\w-]+) (?:with|and) (?:the )?\1\b/g, "$1");

function render(text, bySlot) {
  return once(text.replace(/\{([\w-]+)\}/g, (_, key) => {
    const l = bySlot.get(key);
    if (!l) return key;
    if (l.omitted || !l.entries.length) return "(left out)";
    return l.entries.map((e) => shortLabel(e.itemId)).join(" and ");
  }));
}

/**
 * Step text for the cook view: each {slot} placeholder gets its scaled amount, rounded
 * exactly as the ingredient list rounds it. Measured amounts read "480 g chickpeas"
 * (a leading "the" is dropped); bare counts read "onion (2)" so no plural is guessed.
 * A placeholder that can't be resolved shows its name without an amount. Free-text
 * amounts in the step ("about 250 ml water") are left exactly as written.
 */
function renderAmounts(text, bySlot) {
  return once(text.replace(/(\bthe )?\{([\w-]+)\}/gi, (whole, the, key) => {
    const l = bySlot.get(key);
    if (!l) return `${the ?? ""}${ITEMS[key] ? shortLabel(key) : key}`;
    if (l.omitted || !l.entries.length) return `${the ?? ""}(left out)`;
    const parts = l.entries.map((e) => amountPhrase(e));
    const counted = l.entries.every((e) => isCount(e.unit));
    return `${counted ? the ?? "" : ""}${parts.join(" and ")}`;
  }));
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
  if (bundle) return BUNDLE_SHORT[bundle.id] ?? bundle.label;
  return describeChanges(recipe, state.applied);
}

/** The applied rules named by kind, ignoring bundle labels: "Paneer and frozen peas added". */
export function describeChanges(recipe, ids) {
  const applied = (ids ?? []).map(getSwap).filter(Boolean);
  if (!applied.length) return "Original";
  // A version name reads as the state the change leaves the dish in, and says what kind
  // of change it is: "Tofu added", "Tofu instead of paneer", "Cashews left out". Rules that
  // adjust amounts keep their source label ("More dal, less rice"). See docs/EDITORIAL-NOTES.md.
  const parts = []; const added = [];
  for (const s of applied) {
    if (isAddOnly(s)) added.push(...s.add.map((a) => shortLabel(a.item)));
    else parts.push(changeState(recipe, s));
  }
  if (added.length) parts.push(`${added.join(" and ")} added`);
  return parts.map((p, i) => (i ? lower(p) : p.charAt(0).toUpperCase() + p.slice(1))).join(", ");
}

/**
 * What kind of change a rule is, from its data rather than its label:
 * "add" (only adds), "replace" (an ingredient for another), "omit" (leaves one out),
 * "adjust" (changes amounts of what's already there). A rule that adds and adjusts is "add".
 */
export function changeKind(s) {
  if (!s) return null;
  if (s.replace) return "replace";
  if (s.omit) return "omit";
  if ((s.add ?? []).length) return "add";
  return "adjust";
}
const slotItem = (recipe, slot) => recipe.raw.ingredients?.find((i) => i.slot === slot)?.item ?? null;
/** The state one rule leaves the dish in, named by kind. */
export function changeState(recipe, s) {
  const kind = changeKind(s);
  if (kind === "add" && isAddOnly(s)) return `${s.add.map((a) => shortLabel(a.item)).join(" and ")} added`;
  if (kind === "omit") return `${shortLabel(slotItem(recipe, s.omit))} left out`;
  if (kind === "replace" && !/ instead of |^half /i.test(s.label)) {
    const was = slotItem(recipe, s.replace.slot);
    const now = s.replace.with.map((w) => shortLabel(w.item));
    const old = shortLabel(was);
    const one = s.replace.with.length === 1 ? s.replace.with[0].item : null;
    if (was && !s.replace.with.some((w) => w.item === was)) {
      // Same ingredient in another form: "Canned tomatoes instead of fresh", "Fresh tomatoes instead of canned".
      if (one && now[0].endsWith(` ${old}`) && FORM_WORD[was]) return `${now[0]} instead of ${FORM_WORD[was]}`;
      if (one && old.endsWith(` ${now[0]}`) && FORM_WORD[one]) return `${FORM_WORD[one]} ${now[0]} instead of ${old.slice(0, -now[0].length - 1)}`;
      return `${now.join(" and ")} instead of ${old}`;
    }
  }
  // One amount changed: "More paneer", "Less sugar". Several keep their source label.
  if (kind === "adjust" && (s.adjust ?? []).length === 1) {
    const { slot, factor } = s.adjust[0];
    if (factor !== 1 && slotItem(recipe, slot)) return `${factor > 1 ? "More" : "Less"} ${shortLabel(slotItem(recipe, slot))}`;
  }
  return s.label;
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
      reason: `${s.label} is written for ${s.servingsRange[0]} to ${s.servingsRange[1]} servings.${portions < s.servingsRange[0] && s.servingsReason ? ` ${s.servingsReason}` : ""}`,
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
  const reasons = [...combo.blocked.map((b) => `${swapName(getSwap(b.a))} and ${lower(swapName(getSwap(b.b)))}: ${b.reason}`), ...qty.map((q) => q.reason)];
  if (reasons.length) return { status: "blocked", reasons, untested: [] };
  return { status: combo.status, reasons: [], untested: combo.untested.map((u) => `${swapName(getSwap(u.a))} and ${lower(swapName(getSwap(u.b)))}`) };
}

/** Target state for a comparison: a single rule added to the current version, an authored bundle, or an authored version. */
export function targetFor(recipe, current, option) {
  if (option.kind === "swap") return { ...current, applied: [...current.applied.filter((id) => id !== option.id && !(option.replaces ?? []).includes(id)), option.id] };
  if (option.kind === "bundle") return { ...current, applied: [...getBundle(option.id).swaps] };
  if (option.kind === "version") return { ...current, versionKey: option.id === "original" ? null : option.id };
  if (option.kind === "remove") return { ...current, applied: current.applied.filter((id) => id !== option.id) };
  // A whole version, for describing one state against another (the original against what's applied).
  if (option.kind === "state") return { ...current, applied: [...(option.applied ?? [])], versionKey: option.versionKey ?? null };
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

/** Allergen families the engine tags, as { key, label }, in the source's order. */
export const ALLERGEN_FAMILIES = Object.entries(ALLERGEN_LABEL).map(([key, label]) => ({ key, label }));
const AUTHORED_TAG = { nuts: "tree-nut", "tree-nuts": "tree-nut", peanuts: "peanut", eggs: "egg", wheat: "gluten" };

/**
 * Which of someone's flagged families a derived version lists, with the ingredients that
 * carry each. Matches only the tags in the data: an empty result never means "free from".
 * @param {object} derived
 * @param {string[]} flags family keys from ALLERGEN_FAMILIES (and, for older callers, "term:onion")
 * @param {string[]} [terms] ingredients someone typed, like ["onion"], matched by whole word
 * @returns {{ key: string, label: string, via: string[] }[]}
 */
export function flaggedIn(derived, flags, terms = []) {
  if (!flags?.length && !terms?.length) return [];
  flags ??= [];
  const hits = new Map();
  // Ingredients someone typed come as `terms` (["onion"]) or inside flags as "term:onion".
  // They match an ingredient's name, short name or alias exactly or as a whole word,
  // never as part of a word.
  const words = [...new Set([...flags.filter((f) => String(f).startsWith("term:")).map((f) => f.slice(5)), ...(terms ?? [])]
    .map(normalizeName).filter(Boolean))];
  const termHits = new Map();
  for (const l of derived.lines) for (const e of l.entries) {
    const item = derived.recipe.model === "catalogue" ? ITEMS[e.itemId] : null;
    const tags = item ? item.contains ?? [] : (e.allergens ?? []).map((t) => AUTHORED_TAG[t] ?? t);
    const name = item ? item.short ?? item.name.toLowerCase() : String(e.label ?? "").toLowerCase();
    for (const t of tags) if (flags.includes(t)) add(hits, t, name);
    if (words.length) {
      const names = [e.itemId, item?.name, item?.short, ...(item?.aliases ?? []), e.label].filter(Boolean).map(normalizeName);
      for (const w of words) if (names.some((n) => n === w || n.split(/[ ,()-]+/).includes(w) || ` ${n} `.includes(` ${w} `))) add(termHits, w, name);
    }
  }
  const families = ALLERGEN_FAMILIES.filter((f) => hits.has(f.key)).map((f) => ({ ...f, via: [...hits.get(f.key)] }));
  return [...families, ...words.filter((w) => termHits.has(w)).map((w) => ({ key: `term:${w}`, label: w, via: [...termHits.get(w)] }))];
}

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
  const s = parts.join(" and ") + " per serving";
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
  // Rows and the opportunity line use one phrase and count the rest.
  const strip = (t) => t.replace(/ to the pot\b/g, "");
  const short = phrases.length > 1 ? `${strip(phrases[0])}, plus ${phrases.length - 1} more ${phrases.length === 2 ? "change" : "changes"}` : strip(headline);

  const bits = [];
  // Changes under 2 g a serving sit inside the estimate's own range, so they aren't headlined.
  const outcome = outcomeText(c, 2);
  if (outcome) bits.push(outcome);
  const dm = (c.after.minutes ?? 0) - (c.before.minutes ?? 0);
  if (c.after.minutes != null && c.before.minutes != null && dm !== 0) bits.push(`about ${Math.abs(dm)} min ${dm > 0 ? "longer" : "shorter"}`);
  for (const s of c.newSwaps) {
    if (s.planAhead) bits.push(lower(s.planAhead.replace(/\.$/, "")));
    for (const r of s.requires ?? []) bits.push(lower(r.replace(/\.$/, "")));
  }
  const detail = bits.length ? bits.map((b, i) => (i ? b : b.charAt(0).toUpperCase() + b.slice(1))).join(" · ") : null;
  return { headline, short, detail };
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

// ------------------------------------------------------------ swap rows, focus and the one opportunity

export const FOCUS_NUTRIENTS = ["protein", "fiber"];

/**
 * Goals someone can pick in Profile, any number of them. Each reads one figure the
 * comparison already has, in the direction that helps, and counts only from a change big
 * enough to matter: about the size of the estimate's own ±15% range.
 */
export const GOALS = [
  { id: "protein", label: "More protein", key: "protein", dir: 1, min: 2, unit: "g" },
  { id: "fiber", label: "More fiber", key: "fiber", dir: 1, min: 2, unit: "g" },
  { id: "lighter", label: "Fewer calories", key: "kcal", dir: -1, min: 60, unit: "kcal" },
  { id: "less-fat", label: "Less fat", key: "fat", dir: -1, min: 3, unit: "g" },
  { id: "quicker", label: "Quicker to cook", key: "minutes", dir: -1, min: 10, unit: "min" },
];
/** Goals from ids (or one id), in GOALS order. */
export const toGoals = (focus) => { const ids = [focus ?? []].flat(); return GOALS.filter((g) => ids.includes(g.id)); };
/** One goal's figure for a derived version: per serving for nutrients, total minutes for time. */
export function goalValue(derived, portions, g) {
  if (g.key === "minutes") return derived.minutes ?? null;
  return perShare(potNutrition(derived), portions)[g.key]?.mid ?? null;
}
/** How much a comparison helps one goal (positive helps), or null when unknown. */
export function goalImprovement(c, g) {
  if (g.key === "minutes") return c.after.minutes == null || c.before.minutes == null ? null : g.dir * (c.after.minutes - c.before.minutes);
  const d = gainOf(c, g.key);
  return d == null ? null : g.dir * d;
}
/** Goals a comparison meets, with the amount: [{ goal, amount }]. */
export function goalsMet(c, focus) {
  return toGoals(focus).map((goal) => ({ goal, amount: goalImprovement(c, goal) })).filter((m) => m.amount != null && m.amount >= m.goal.min);
}
/** "+8 g protein", "120 fewer kcal", "6 g less fat", "15 min quicker". */
export function goalText({ goal, amount }) {
  const n = goal.unit === "kcal" ? Math.round(amount / 10) * 10 : Math.round(amount);
  if (goal.id === "lighter") return `${n} fewer kcal`;
  if (goal.id === "quicker") return `${n} min quicker`;
  if (goal.dir < 0) return `${n} g less ${goal.key}`;
  return `+${n} g ${goal.key}`;
}

/** A rule as a change someone makes: "Add extra-firm tofu" for add-only rules, else its source label. */
export function swapName(s) {
  if (!s) return "";
  return isAddOnly(s) ? `Add ${s.add.map((a) => displayName(a.item)).join(" and ")}` : s.label;
}

const slotOf = (s) => s.replace?.slot ?? s.omit ?? null;
function clashes(a, b) {
  if ((a.conflicts ?? []).some((c) => c.swap === b.id) || (b.conflicts ?? []).some((c) => c.swap === a.id)) return true;
  return !!slotOf(a) && slotOf(a) === slotOf(b);
}

/**
 * The option for one rule, given what's already applied. When adding it would clash with
 * an applied rule (a declared conflict or the same ingredient) and dropping that rule gives
 * a valid version, the option replaces it instead: { kind: "swap", id, replaces: [...] }.
 */
export function optionFor(recipe, current, swapId) {
  const opt = { kind: "swap", id: swapId };
  if (checkTarget(recipe, targetFor(recipe, current, opt)).status !== "blocked") return opt;
  const s = getSwap(swapId);
  const replaces = current.applied.filter((id) => id !== swapId && getSwap(id) && clashes(s, getSwap(id)));
  if (!replaces.length) return opt;
  const alt = { ...opt, replaces };
  return checkTarget(recipe, targetFor(recipe, current, alt)).status === "blocked" ? opt : alt;
}

/** Applied rules (or the authored version) a comparison takes out of the current recipe. */
export function replacedBy(c) {
  const before = c.before.applied; const after = c.target.applied ?? [];
  const names = before.filter((id) => !after.includes(id)).map((id) => swapName(getSwap(id)));
  if (c.option.kind === "remove") return [];
  if (c.before.versionKey && c.target.versionKey !== c.before.versionKey) names.push(c.before.label);
  return names;
}

/** Per-serving change for one nutrient, or null when either side is unknown. */
export function gainOf(c, n) {
  const a = c.perA[n]?.mid; const b = c.perB[n]?.mid;
  return a == null || b == null ? null : b - a;
}

/** Short name for the proposed side of a comparison: the version name ("Tofu added"), or "Without it" for a removal. */
export function proposedName(c) {
  return c.option.kind === "remove" ? "Without it" : versionLabel(c.before.recipe, c.target);
}

function ariaFor(c) {
  if (c.option.kind === "bundle") return `Preview the combination: ${lower(BUNDLE_SHORT[c.bundle.id] ?? c.bundle.label)}`;
  if (c.option.kind === "version") return `Preview ${lower(versionLabel(c.before.recipe, c.target))}`;
  if (c.option.kind === "remove") return `Preview removing ${lower(swapName(getSwap(c.option.id)))}`;
  const s = getSwap(c.option.id);
  const items = (list) => list.map((w) => displayName(w.item)).join(" and ");
  const old = replacedBy(c);
  const prev = old.length === 1 ? getSwap(c.before.applied.find((id) => !c.target.applied.includes(id))) : null;
  if (prev && isAddOnly(prev) && isAddOnly(s)) return `Preview replacing ${items(prev.add)} with ${items(s.add)}`;
  if (old.length) return `Preview ${lower(swapName(s))}, replacing ${old.map(lower).join(" and ")}`;
  if (isAddOnly(s)) return `Preview adding ${items(s.add)}`;
  if (s.replace) return `Preview using ${items(s.replace.with)} instead of ${shortLabel(c.before.recipe.raw.ingredients.find((i) => i.slot === s.replace.slot)?.item)}`;
  if (s.omit) return `Preview leaving out the ${shortLabel(c.before.recipe.raw.ingredients.find((i) => i.slot === s.omit)?.item)}`;
  return `Preview ${lower(s.label)}`;
}

function minutesText(c) {
  const dm = (c.after.minutes ?? 0) - (c.before.minutes ?? 0);
  if (c.after.minutes == null || c.before.minutes == null || dm === 0) return null;
  return `${Math.abs(dm)} min ${dm > 0 ? "longer" : "shorter"}`;
}

/**
 * One row for the swap list: the ingredient change, one useful outcome and its practical
 * cost, all from compare(). `title` is what changes in the pot for this batch.
 */
export function rowFor(recipe, current, option, focus = null) {
  const c = compare(recipe, current, option);
  const sum = changeSummary(c);
  const gain = { protein: gainOf(c, "protein"), fiber: gainOf(c, "fiber") };
  const old = replacedBy(c);
  let title = sum.short;
  if (option.kind === "bundle") title = BUNDLE_SHORT[c.bundle.id] ?? c.bundle.label;
  else if (option.kind === "version") title = versionLabel(recipe, c.target);
  else if (option.kind === "swap" && old.length) {
    const s = getSwap(option.id);
    const prev = old.length === 1 && c.before.applied.length ? getSwap(c.before.applied.find((id) => !c.target.applied.includes(id))) : null;
    title = prev && isAddOnly(prev) && isAddOnly(s)
      ? `Replace ${prev.add.map((a) => shortLabel(a.item)).join(" and ")} with ${s.add.map((a) => shortLabel(a.item)).join(" and ")}`
      : `${swapName(s)}, replacing ${old.map(lower).join(" and ")}`;
  }
  // Lead with the focus nutrient, then the nutrient the rule was written for, then the larger change.
  const own = option.kind === "swap" ? getSwap(option.id).reasons : option.kind === "bundle" ? c.bundle.swaps.flatMap((id) => getSwap(id).reasons) : [];
  const shown = (k) => gain[k] != null && Math.abs(gain[k]) >= 0.5;
  const lead = toGoals(focus).find((g) => FOCUS_NUTRIENTS.includes(g.key) && shown(g.key) && gain[g.key] > 0)?.key ?? null;
  const n = lead
    ?? FOCUS_NUTRIENTS.find((k) => own.includes(k) && shown(k))
    ?? FOCUS_NUTRIENTS.filter(shown).sort((a, b) => Math.abs(gain[b]) - Math.abs(gain[a]))[0];
  const effects = c.newSwaps.map((s) => s.effects ?? {});
  const outcome = n
    ? `About ${Math.round(Math.abs(gain[n]))} g ${gain[n] > 0 ? "more" : "less"} ${n} per serving`
    : effects.map((e) => e.texture ?? e.aroma ?? e.richness ?? e.acidity).find(Boolean) ?? (option.kind === "bundle" ? c.bundle.notes : getSwap(option.id)?.summary ?? null);
  const cost = [minutesText(c), ...c.newSwaps.map((s) => (s.planAhead ? "plan a day ahead" : null))].filter(Boolean);
  return {
    option: c.option, title, outcome, cost, gain, compare: c,
    detail: option.kind === "bundle" ? c.bundle.swaps.map((id) => swapName(getSwap(id))).join(" + ") : old.length ? sum.short : null,
    status: c.check.status, reasons: c.check.reasons, untested: c.check.untested,
    adds: c.disclosure.introduced.map((x) => x.family), replaces: old, aria: ariaFor(c),
    reasonsFor: option.kind === "swap" ? getSwap(option.id).reasons : option.kind === "bundle" ? [...new Set(c.bundle.swaps.flatMap((id) => getSwap(id).reasons))] : [],
  };
}

/**
 * Every offerable change for the current version: single rules (with replace options
 * where a clash can be resolved), authored combinations and authored versions, plus the
 * rules already in use. Development holds and the general library are never offered.
 */
export function swapRows(recipe, current, focus = null) {
  const singles = []; const bundles = []; const inUse = [];
  if (recipe.model === "catalogue") {
    for (const s of swapsFor(recipe.id)) {
      if (current.applied.includes(s.id)) { inUse.push({ id: s.id, title: versionLabel(recipe, { ...current, applied: [s.id] }), name: swapName(s), aria: `Preview removing ${lower(swapName(s))}` }); continue; }
      singles.push(rowFor(recipe, current, optionFor(recipe, current, s.id), focus));
    }
    for (const b of bundlesFor(recipe.id)) {
      if (b.swaps.length === current.applied.length && b.swaps.every((id) => current.applied.includes(id))) continue;
      bundles.push(rowFor(recipe, current, { kind: "bundle", id: b.id }, focus));
    }
  } else {
    const vars = recipe.raw.variations ?? [];
    vars.forEach((v, i) => {
      const isBase = i === 0 && JSON.stringify(v.ingredients) === JSON.stringify(recipe.raw.base_ingredients);
      if (isBase || current.versionKey === v.key) return;
      singles.push(rowFor(recipe, current, { kind: "version", id: v.key }, focus));
    });
    if (current.versionKey) inUse.push({ id: "version", title: versionLabel(recipe, current), name: versionLabel(recipe, current), aria: "Preview going back to the original" });
  }
  return { singles, bundles, inUse };
}

/**
 * Order for an optional nutrition focus. A row matches when it's usable and adds a known
 * amount of the focus nutrient (at least 2 g a serving, the size of the estimate's own
 * range). Everything else stays listed, in its authored order, under the matches.
 */
export function rankForFocus(rows, focus) {
  const goals = toGoals(focus);
  if (!goals.length) return { matches: [], others: rows };
  const met = new Map(rows.map((r) => [r, r.status === "blocked" ? [] : goalsMet(r.compare, focus)]));
  const first = (r) => met.get(r).find((m) => m.goal === goals[0])?.amount ?? 0;
  const matches = rows.filter((r) => met.get(r).length)
    .sort((a, b) => met.get(b).length - met.get(a).length || first(b) - first(a) || met.get(b)[0].amount / met.get(b)[0].goal.min - met.get(a)[0].amount / met.get(a)[0].goal.min);
  for (const r of matches) r.met = met.get(r);
  return { matches, others: rows.filter((r) => !matches.includes(r)) };
}

/**
 * The one specific opportunity shown beside the dish. No focus: the editorial lead (or
 * the largest protein + fiber change). With a focus: the single change with the largest
 * known gain for it. None while a change is applied, and none when nothing qualifies.
 */
export function opportunity(recipe, current, focus = null) {
  if (current.applied.length || current.versionKey) return null;
  if (!toGoals(focus).length) {
    const lead = leadSuggestion(recipe, current);
    return lead ? rowFor(recipe, current, lead.option, null) : null;
  }
  const { singles } = swapRows(recipe, current, focus);
  const { matches } = rankForFocus(singles.filter((r) => r.status === "supported"), focus);
  return matches[0] ?? null;
}

/**
 * Answer for "can I replace this ingredient?": the actionable rules for it, a short
 * no-substitute line, or a link to a closer published dish. Unresolved general-library
 * matches (ambiguous or unconfirmed) are never shown.
 */
export function ingredientAnswer(recipe, current, slot) {
  if (recipe.model !== "catalogue") return { rows: [], notes: [], name: slot };
  const ing = recipe.raw.ingredients.find((i) => i.slot === slot);
  const name = ing ? shortLabel(ing.item) : slot;
  const rows = swapsFor(recipe.id).filter((s) => slotOf(s) === slot && !current.applied.includes(s.id))
    .map((s) => rowFor(recipe, current, optionFor(recipe, current, s.id)));
  const notes = [];
  const reason = recipe.raw.noSwap?.[slot];
  if (reason) notes.push({ text: NO_SWAP_SHORT[ing?.item] ?? reason });
  for (const u of recipe.raw.unsupported?.[slot] ?? []) {
    const rel = RELATED_DISH[`${recipe.id}:${slot}:${u.label}`];
    const target = rel && PUBLISHED.find((r) => r.id === rel.recipe);
    notes.push(target ? { label: u.label, text: rel.short, link: { id: target.id, label: `Try ${lower(target.title)}` } } : { label: u.label, text: u.reason });
  }
  return { rows, notes, name };
}

/** Dish search over the published catalogue: every word must appear in the title, description, cuisine or an ingredient name. */
export function searchRecipes(query, list = PUBLISHED) {
  const words = normalizeName(query).split(" ").filter(Boolean);
  if (!words.length) return list;
  return list.filter((r) => {
    const names = (r.raw.ingredients ?? []).flatMap((i) => { const it = ITEMS[i.item]; return it ? [it.name, it.short ?? "", ...(it.aliases ?? [])] : [i.item]; });
    const hay = normalizeName([r.title, r.subtitle, r.raw.cuisine ?? "", ...names].join(" | "));
    return words.every((w) => hay.includes(w));
  });
}

/**
 * When the current version lists something someone flags: the supported change (single
 * rule or authored combination) with the fewest changes that lists none of it, or null.
 * This is a requirement, not a suggestion, so it's shown before any optional change.
 */
export function flagAlternative(recipe, current, flags) {
  if (!flags?.length || !flaggedIn(derive(recipe, current), flags).length) return null;
  const { singles, bundles } = swapRows(recipe, current);
  const ok = [...singles, ...bundles].filter((r) => r.status === "supported" && !flaggedIn(r.compare.after, flags).length);
  ok.sort((a, b) => (a.compare.target.applied ?? []).length - (b.compare.target.applied ?? []).length);
  return ok[0] ?? null;
}

// ------------------------------------------------------------ home recommendations

export const RECOMMEND_COUNT = 4;
/** Smallest per-serving gain worth choosing a swap for: the size of the estimate's own ±15% range. */
export const MIN_FOCUS_GAIN = 2;
const lowerFirst = (t) => String(t ?? "").replace(/^./, (c) => c.toLowerCase());
const listOf = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/**
 * Recipes for Home, worked out from what someone has set in Profile. The three inputs
 * are treated differently:
 *   flags     hard exclusion. A version that lists a flagged family is never recommended,
 *             whatever it adds. A dish whose original lists one can still be recommended
 *             through a supported swap or combination that leaves it out.
 *   focus     flexible goal. Ranks the remaining versions by the focus nutrient per serving.
 *             A swap is chosen over the dish as written only when it adds at least 2 g.
 *             Dishes without a known value for the focus are left out of the ranking.
 *   portions  preference. Every check and figure is at the size the recipe will open at.
 * With neither a focus nor flags the list is not personalised: dishes as written, in
 * catalogue order, with their own description. No optional change is pitched.
 * Drinks are left out: Home is about what to cook for a meal.
 * Flags only read the ingredient tags. An item here never means a dish is free from anything.
 *
 * @returns {{ personalised: boolean, items: object[], excluded: object[], unranked: object[] }}
 */
export function recommend({ list = PUBLISHED, focus = null, flags = [], portionsFor = (r) => r.servings, count = RECOMMEND_COUNT } = {}) {
  const goals = toGoals(focus);
  const personalised = goals.length > 0 || flags.length > 0;
  const items = []; const excluded = []; const unranked = [];
  for (const recipe of list) {
    if (recipe.course === "drink" || recipe.model !== "catalogue") continue;
    const portions = portionsFor(recipe);
    const base = { portions, applied: [], versionKey: null };
    if (checkTarget(recipe, base).status === "blocked") continue;
    const per = (d) => perShare(potNutrition(d), portions);
    const asWritten = { option: null, target: base, derived: derive(recipe, base), row: null };
    const { singles, bundles } = swapRows(recipe, base, focus);
    const versions = [asWritten, ...[...singles, ...bundles].filter((r) => r.status === "supported")
      .map((row) => ({ option: row.option, target: row.compare.target, derived: row.compare.after, row }))];
    const safe = versions.filter((v) => !flaggedIn(v.derived, flags).length);
    const originalHits = flaggedIn(asWritten.derived, flags);
    if (!safe.length) { excluded.push({ recipe, hits: originalHits }); continue; }
    const originalSafe = safe[0] === asWritten;
    const changes = (v) => (v.target.applied ?? []).length;

    let pick; let value = null; let gain = null; let met = [];
    if (goals.length) {
      // Rank dishes by the first goal. Choose a change only when it meets at least one goal
      // and sets none of the others back by as much.
      const g0 = goals[0];
      const val = (v, g = g0) => goalValue(v.derived, portions, g);
      const known = safe.filter((v) => val(v) != null);
      const metOf = (v) => (v === asWritten || !originalSafe ? [] : goals.map((goal) => ({ goal, amount: val(v, goal) == null || val(asWritten, goal) == null ? null : goal.dir * (val(v, goal) - val(asWritten, goal)) })));
      const helps = (v) => metOf(v).filter((m) => m.amount != null && m.amount >= m.goal.min);
      const hurts = (v) => metOf(v).some((m) => m.amount != null && m.amount <= -m.goal.min);
      const baseVal = originalSafe ? val(asWritten) : null;
      if (originalSafe) {
        const first = (v) => helps(v).find((m) => m.goal === g0)?.amount ?? 0;
        const better = known.filter((v) => v.option && helps(v).length && !hurts(v))
          .sort((a, b) => helps(b).length - helps(a).length || first(b) - first(a) || changes(a) - changes(b))[0];
        pick = better ?? (baseVal != null ? asWritten : null);
        met = better ? helps(better) : [];
      } else {
        pick = known.filter((v) => v.option).sort((a, b) => g0.dir * (val(b) - val(a)) || changes(a) - changes(b))[0] ?? null;
      }
      if (!pick) { unranked.push({ recipe }); continue; }
      value = val(pick);
      gain = pick.option && baseVal != null ? value - baseVal : null;
    } else {
      // Flags only, or nothing set: the dish as written when it qualifies, else the
      // qualifying version with the fewest changes, in its authored order.
      pick = originalSafe ? asWritten : safe.filter((v) => v.option).sort((a, b) => changes(a) - changes(b))[0];
    }

    const adapted = !originalSafe;
    const version = pick.option ? proposedName(pick.row.compare) : null;
    const reasons = [];
    const flagLabel = (k) => (String(k).startsWith("term:") ? k.slice(5) : ALLERGEN_FAMILIES.find((f) => f.key === k)?.label ?? k);
    if (goals.length) {
      const g0 = goals[0];
      const what = pick.option && !adapted ? ` with ${lowerFirst(describeChanges(recipe, pick.target.applied))}` : "";
      const fig = g0.unit === "kcal" ? `${Math.round(value / 10) * 10} kcal a serving` : g0.unit === "min" ? `${Math.round(value)} min in total` : `${Math.round(value)} g ${g0.key} a serving`;
      const first = met.find((m) => m.goal === g0);
      const more = gain != null && first ? (g0.key === "protein" || g0.key === "fiber" ? ` (${Math.round(gain)} g more than as written)` : ` (${goalText(first)} than as written)`) : "";
      reasons.push(`${g0.key === "minutes" ? "About" : "Estimated"} ${fig}${what}${more}`);
      const rest = met.filter((m) => m.goal !== g0).map(goalText);
      if (rest.length) reasons.push(`Also ${listOf(rest)}`);
      if (adapted) reasons.push(`No ${listOf(originalHits.map((h) => h.label))} listed, unlike the original`);
    } else if (flags.length) {
      const labels = listOf(flags.map(flagLabel));
      reasons.push(adapted
        ? `No ${listOf(originalHits.map((h) => h.label))} listed. The original uses ${listOf(originalHits.flatMap((h) => h.via))}`
        : flags.length > 2 ? "Lists none of what you avoid, as written" : `No ${labels} listed as written`);
    } else {
      // Not personalised: the dish as written, described plainly. No change is pitched.
      reasons.push(recipe.subtitle);
    }
    items.push({
      // optional: a change chosen only for the goals. It's suggested, never applied for you.
      recipe, portions, option: pick.option, target: pick.target, version, adapted, optional: !!pick.option && !adapted,
      flagged: originalHits, met,
      minutes: pick.derived.minutes ?? recipe.minutes ?? null, value, gain,
      reason: reasons.join(". "),
    });
  }
  if (goals.length) items.sort((a, b) => goals[0].dir * (b.value - a.value));
  return { personalised, items: items.slice(0, count), excluded, unranked };
}

export { getRecipe, getSwap, getBundle };
