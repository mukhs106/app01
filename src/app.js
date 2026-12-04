import { RECIPE_LIST, ITEMS, getRecipe, getSwap, EDITORIAL_RECORD } from "./catalogue.js";
import {
  derive, potNutrition, perShare, compare, checkTarget, leadSuggestion, allOptions, disclosures,
  parseCount, MAX_PORTIONS, versionLabel, changeSummary, differences,
} from "./engine.js";
import { migrateBatch, saveVersion, againFrom } from "./batches.js";
import { qty, nutrient, NUTRIENT_LABEL, esc, date } from "./format.js";
import { load, save, storageMode } from "./store.js";
import { photo, dishPhoto, STORY_PHOTOS, PHOTO_CREDIT } from "./images.js";

// ------------------------------------------------------------ journeys

const JOURNEYS = [
  { id: "start", label: "Get started", seed: () => ({ screen: "onboard", onboardStep: 0 }) },
  { id: "plan", label: "Plan a few lunches", seed: () => ({ screen: "library" }) },
  { id: "adjust", label: "Adjust a recipe", seed: () => ({ screen: "recipe", recipeId: "chana-masala", portions: 4, applied: [] }) },
  { id: "cook", label: "Cook it", seed: () => ({ screen: "cook", recipeId: "chana-masala", portions: 4, applied: ["cm-tofu"], suggestion: { "chana-masala": "applied" } }) },
  { id: "again", label: "Make it again", seed: () => ({ screen: "batches" }) },
];

const SAMPLE_BATCH = {
  id: "sample-batch",
  sample: true,
  savedAt: "2026-11-24T12:30:00.000Z",
  recipeId: "chana-masala",
  applied: ["cm-spinach"],
  versionKey: null,
  plannedPortions: 4,
  containers: 4, // history from before packing was parked; shown read-only
  cooked: true,
  cookedAt: "2026-11-24T12:30:00.000Z",
  madeFrom: null,
};

function blankDraft() {
  return {
    screen: "onboard", onboardStep: 0, aboutFrom: null, recipeId: null, portions: null, portionsInput: null, portionsError: null,
    applied: [], versionKey: null, from: "library", batchId: null, compare: null, undo: null,
    suggestion: {}, saved: {}, saveNote: null, cookStep: null, cookJumped: false, sourceBatchId: null, againInput: null, againError: null, flash: null,
  };
}
const seedDraft = (id) => ({ ...blankDraft(), ...JOURNEYS.find((j) => j.id === id).seed() });

// ------------------------------------------------------------ state

let state = (() => {
  const loaded = load();
  const base = { v: 1, current: "start", drafts: {}, batches: [], events: [] };
  if (!loaded || loaded.v !== 1) return base;
  return { ...base, ...loaded, drafts: loaded.drafts ?? {}, batches: (loaded.batches ?? []).map(migrateBatch), events: loaded.events ?? [] };
})();
const fromHash = location.hash.replace(/^#\/?/, "");
if (JOURNEYS.some((j) => j.id === fromHash)) state.current = fromHash;

let storageNotice = null;
let screenChanged = true;
let saving = false;

const draft = () => (state.drafts[state.current] ??= seedDraft(state.current));
function persist() {
  const where = save(state);
  storageNotice = where === "local" ? null
    : where === "session" ? "This browser isn't keeping data between visits, so the demo is saving for this tab only."
    : "This browser isn't letting the demo save anything. Changes last until you close or reload the tab.";
  return where;
}
function logEvent(type, data = {}) {
  state.events.push({ type, journey: state.current, at: new Date().toISOString(), ...data });
  if (state.events.length > 300) state.events.splice(0, state.events.length - 300);
}
function go(screen, patch = {}) {
  Object.assign(draft(), { flash: null, saveNote: null }, patch, { screen });
  screenChanged = true;
}
const recipeState = (d) => ({ portions: d.portions, applied: d.applied ?? [], versionKey: d.versionKey ?? null });
const allBatches = () => [SAMPLE_BATCH, ...state.batches].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
const findBatch = (id) => allBatches().find((b) => b.id === id);
const uid = () => `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

// ------------------------------------------------------------ actions

const actions = {
  journey(id) {
    if (!JOURNEYS.some((j) => j.id === id)) return;
    state.current = id;
    screenChanged = true;
    history.replaceState(null, "", `#/${id}`);
  },
  restart() {
    state.drafts[state.current] = seedDraft(state.current);
    screenChanged = true;
    flashRail = `Restarted “${JOURNEYS.find((j) => j.id === state.current).label}”. Saved batches are kept.`;
  },
  library() { go("library"); },
  onboardNext() {
    const d = draft();
    d.onboardStep = Math.min(ONBOARDING.length - 1, (d.onboardStep ?? 0) + 1);
    screenChanged = true;
  },
  onboardPrev() {
    const d = draft();
    d.onboardStep = Math.max(0, (d.onboardStep ?? 0) - 1);
    screenChanged = true;
  },
  about() {
    const d = draft();
    go("about", { aboutFrom: d.screen });
  },
  batches() { go("batches"); },
  open(id) {
    const r = getRecipe(id);
    go("recipe", { recipeId: id, portions: r.servings, portionsInput: null, portionsError: null, applied: [], versionKey: null, from: "library", undo: null, sourceBatchId: null, saved: {}, cookStep: null, cookJumped: false });
  },
  back() {
    const d = draft();
    if (d.screen === "about") { go(d.aboutFrom ?? "recipe", { aboutFrom: null }); return; }
    const map = { library: "onboard", recipe: d.from === "batch" ? "batch" : "library", compare: "recipe", swaps: "recipe", cook: "recipe", batch: "batches", batches: "library" };
    if (d.screen === "compare" && d.compare) actions.keep(true);
    else go(map[d.screen] ?? "library");
  },
  step(delta) {
    const d = draft();
    setPortions(String((d.portions ?? 0) + Number(delta)));
  },
  compare(kind, id) {
    const d = draft();
    if (d.suggestion[d.recipeId] == null && kind) {
      const lead = leadSuggestion(getRecipe(d.recipeId), recipeState(d));
      if (lead && lead.option.kind === kind && lead.option.id === id) { d.suggestion[d.recipeId] = "compared"; logEvent("suggestion_compared", { recipe: d.recipeId, option: id, portions: d.portions }); }
    }
    go("compare", { compare: { kind, id } });
  },
  use() {
    const d = draft();
    const recipe = getRecipe(d.recipeId);
    const c = compare(recipe, recipeState(d), d.compare);
    if (c.check.status === "blocked") { d.flash = "That change can't be applied to this batch. The recipe is unchanged."; return; }
    const prev = { applied: [...d.applied], versionKey: d.versionKey, label: versionLabel(recipe, recipeState(d)) };
    d.applied = [...c.target.applied];
    d.versionKey = c.target.versionKey ?? null;
    d.undo = prev;
    if (d.suggestion[d.recipeId] === "compared") d.suggestion[d.recipeId] = "applied";
    logEvent("version_applied", { recipe: d.recipeId, option: d.compare, status: c.check.status, portions: d.portions });
    go("recipe", { compare: null, flash: `Now using: ${versionLabel(recipe, recipeState(d))}.` });
  },
  keep(viaClose = false) {
    const d = draft();
    if (d.suggestion[d.recipeId] === "compared") d.suggestion[d.recipeId] = "kept";
    logEvent("kept_current", { recipe: d.recipeId, option: d.compare, via: viaClose ? "close" : "button" });
    go("recipe", { compare: null, flash: "Kept your current recipe. Nothing changed." });
  },
  dismiss() {
    const d = draft();
    const lead = leadSuggestion(getRecipe(d.recipeId), recipeState(d));
    d.suggestion[d.recipeId] = "dismissed";
    logEvent("suggestion_declined", { recipe: d.recipeId, option: lead?.option, portions: d.portions });
    d.flash = "Keeping the original. Other options stay under All swaps.";
    focusAfter = "#all-swaps";
  },
  undo() {
    const d = draft();
    if (!d.undo) return;
    const recipe = getRecipe(d.recipeId);
    const target = { portions: d.portions, applied: d.undo.applied, versionKey: d.undo.versionKey };
    if (checkTarget(recipe, target).status === "blocked") { d.flash = "Can't undo at this number of portions. Change the portions first."; return; }
    d.applied = d.undo.applied; d.versionKey = d.undo.versionKey;
    logEvent("undo", { recipe: d.recipeId });
    d.undo = null;
    d.flash = `Back to: ${versionLabel(recipe, recipeState(d))}.`;
    focusAfter = "#version-heading";
  },
  remove(id) {
    const d = draft();
    const recipe = getRecipe(d.recipeId);
    const prev = { applied: [...d.applied], versionKey: d.versionKey, label: versionLabel(recipe, recipeState(d)) };
    if (id === "version") d.versionKey = null; else d.applied = d.applied.filter((x) => x !== id);
    d.undo = prev;
    go("recipe", { flash: `Now using: ${versionLabel(recipe, recipeState(d))}.` });
  },
  swaps() { go("swaps"); },
  jump(id) {
    focusAfter = `#${id}`;
    scrollTarget = `#${id}`;
  },
  cook() {
    const d = draft();
    const recipe = getRecipe(d.recipeId);
    if (checkTarget(recipe, recipeState(d)).status === "blocked") { d.flash = "This version can't be cooked at this number of portions."; return; }
    // Starting while the suggestion card is still up isn't a decline: it's logged apart.
    if (d.screen === "recipe" && d.suggestion[d.recipeId] == null) {
      const lead = leadSuggestion(recipe, recipeState(d));
      if (lead) logEvent("suggestion_ignored", { recipe: d.recipeId, option: lead.option, portions: d.portions });
    }
    go("cook", { cookJumped: false });
  },
  cookStep(id) {
    const d = draft();
    d.cookStep = id;
    focusAfter = `[data-step="${id}"]`;
  },
  cookIngredients() {
    const d = draft();
    d.cookJumped = true;
    scrollTarget = "#cook-ing-h";
    focusAfter = "#cook-ing-h";
  },
  cookReturn() {
    const d = draft();
    d.cookJumped = false;
    const sel = d.cookStep ? `[data-step="${d.cookStep}"]` : "#cook-method-h";
    scrollTarget = sel; scrollCenter = !!d.cookStep;
    focusAfter = sel;
  },
  saveVersion() { storeVersion(false); },
  doneCooking() {
    if (!storeVersion(true)) return;
    const d = draft();
    const recipe = getRecipe(d.recipeId);
    const where = storageMode();
    d.cookStep = null; d.cookJumped = false;
    go("batches", { flash: `${where === "memory" ? "Saved for this tab only. " : ""}Cooked today: ${recipe.title}, ${versionLabel(recipe, recipeState(d)).replace(/^./, (c) => c.toLowerCase())}, ${d.portions} portions.` });
  },
  batch(id) { go("batch", { batchId: id, againInput: null, againError: null }); },
  reopen() {
    const d = draft();
    const b = findBatch(d.batchId);
    if (!b) return;
    go("recipe", { ...againFrom(b, b.plannedPortions), portionsInput: null, portionsError: null, from: "batch", undo: null, cookStep: null, cookJumped: false, suggestion: { ...d.suggestion, [b.recipeId]: "reopened" } });
  },
  againStep(delta) {
    const d = draft();
    const b = findBatch(d.batchId);
    const cur = parseCount(d.againInput ?? String(b.plannedPortions));
    const v = Math.min(MAX_PORTIONS, Math.max(1, (cur.ok ? cur.value : b.plannedPortions) + Number(delta)));
    d.againInput = String(v); d.againError = null;
    focusAfter = "#again-portions";
  },
  again() {
    const d = draft();
    const b = findBatch(d.batchId);
    const recipe = getRecipe(b.recipeId);
    const p = parseCount(d.againInput ?? String(b.plannedPortions));
    if (!p.ok) { d.againError = p.error; focusAfter = "#again-portions"; return; }
    const target = { portions: p.value, applied: [...b.applied], versionKey: b.versionKey };
    const check = checkTarget(recipe, target);
    if (check.status === "blocked") { d.againError = check.reasons.join(" "); focusAfter = "#again-portions"; return; }
    logEvent("make_again", { from: b.id, portions: p.value });
    go("recipe", { ...againFrom(b, p.value), portionsInput: null, portionsError: null, from: "batch", undo: null, cookStep: null, cookJumped: false,
      suggestion: { ...d.suggestion, [b.recipeId]: "reopened" },
      flash: `New batch of ${p.value} portions from your ${b.cooked ? `${date(b.cookedAt ?? b.savedAt)} batch` : "saved version"}. That one stays as it was.` });
  },
};
let flashRail = null;
let focusAfter = null;
let scrollTarget = null;
let scrollCenter = false;

/** Save or update this draft's record for the current version. Repeated taps never duplicate. */
function storeVersion(cooked) {
  const d = draft();
  if (saving) return false;
  const recipe = getRecipe(d.recipeId);
  if (checkTarget(recipe, recipeState(d)).status === "blocked") { d.flash = "This version can't be saved at this number of portions."; return false; }
  saving = true;
  const res = saveVersion(state.batches, {
    saved: d.saved ?? {}, recipeId: d.recipeId, portions: d.portions, applied: d.applied ?? [], versionKey: d.versionKey ?? null,
    cooked, now: new Date().toISOString(), madeFrom: d.sourceBatchId ?? null, newId: uid,
  });
  state.batches = res.batches;
  d.saved = res.saved;
  logEvent(cooked ? "version_cooked" : "version_saved", { recipe: d.recipeId, planned: d.portions, applied: d.applied, versionKey: d.versionKey, created: res.created });
  const where = persist();
  saving = false;
  const tabOnly = where === "memory" ? " This browser isn't allowing storage, so it will be gone when the tab closes." : "";
  d.saveNote = (res.created ? "Saved to My batches." : `Already in My batches. Updated to ${d.portions} portions.`) + tabOnly;
  focusAfter = "#save-status";
  return true;
}

function setPortions(raw) {
  const d = draft();
  const recipe = getRecipe(d.recipeId);
  d.portionsInput = raw;
  d.saveNote = null;
  const p = parseCount(raw, { noun: "portions" });
  if (!p.ok) { d.portionsError = p.error; return; }
  const check = checkTarget(recipe, { ...recipeState(d), portions: p.value });
  if (check.status === "blocked") { d.portionsError = `${check.reasons.join(" ")} Kept at ${d.portions}. Remove that swap under All swaps to cook ${p.value}.`; return; }
  d.portions = p.value; d.portionsError = null; d.portionsInput = null;
}

// ------------------------------------------------------------ rendering helpers

const btn = (label, action, { kind = "secondary", args = [], id = "", attrs = "" } = {}) =>
  `<button type="button" class="btn btn--${kind}" data-action="${action}" data-args="${esc(JSON.stringify(args))}" ${id ? `id="${id}"` : ""} ${attrs}>${label}</button>`;

function header(title, { back = true, right = "batches" } = {}) {
  const r = right === "batches" ? btn("My batches", "batches", { kind: "link" }) : right === "library" ? btn("Recipes", "library", { kind: "link" }) : "";
  return `<div class="appbar">${back ? `<button type="button" class="btn btn--icon" data-action="back" aria-label="Back">${icon("back")}</button>` : "<span></span>"}<span class="appbar__title">${esc(title)}</span>${r}</div>`;
}

const icon = (name) => `<img class="icon" src="./assets/icons/${name}.svg" alt="" aria-hidden="true">`;
const aboutLink = (label = "About these numbers") => `<button type="button" class="btn btn--link btn--inline" data-action="about">${icon("info")}<span>${label}</span></button>`;

/** "about 16 g protein · 12 g fiber · 520 kcal", skipping anything unavailable. */
function compactPer(per) {
  const parts = [];
  if (per.protein?.mid != null) parts.push(`${Math.round(per.protein.mid)} g protein`);
  if (per.fiber?.mid != null) parts.push(`${Math.round(per.fiber.mid)} g fiber`);
  if (per.kcal?.mid != null) parts.push(`${Math.round(per.kcal.mid / 10) * 10} kcal`);
  return parts.length ? `About ${parts.join(" · ")}` : "Estimate unavailable for this dish";
}

function flash(d) {
  return d.flash ? `<p class="flash" role="status">${esc(d.flash)}</p>` : "";
}

function stepper({ id, label, value, input, error, minus, plus, hint }) {
  const errId = `${id}-error`;
  return `<div class="stepper-field">
    <label class="label" for="${id}">${label}</label>
    <div class="stepper">
      ${minus}
      <input id="${id}" class="stepper__input" type="text" inputmode="numeric" autocomplete="off" value="${esc(input ?? value ?? "")}" ${error ? `aria-invalid="true" aria-describedby="${errId}"` : hint ? `aria-describedby="${id}-hint"` : ""} data-input="${id}">
      ${plus}
    </div>
    ${hint ? `<p class="note" id="${id}-hint">${hint}</p>` : ""}
    ${error ? `<p class="error" id="${errId}" role="alert">${esc(error)}</p>` : ""}
  </div>`;
}

const GROUP = { main: "For the pot", spices: "Spices", staples: "Oil and finishing", serve: "To serve" };

function ingredientList(derived, { marks = true } = {}) {
  const groups = {};
  for (const l of derived.lines) (groups[l.group] ??= []).push(l);
  return Object.entries(groups).map(([g, lines]) => `
    ${derived.recipe.model === "catalogue" ? `<h3 class="subhead">${GROUP[g] ?? g}</h3>` : ""}
    <ul class="ingredients">
      ${lines.map((l) => {
        if (l.omitted) return `<li class="ing ing--omitted"><span class="ing__qty">—</span><span class="ing__name">Left out${marks ? ` <span class="tag">Changed</span>` : ""}</span></li>`;
        return l.entries.map((e) => {
          const name = e.itemId ? (getItemName(e.itemId)) : e.label;
          const notes = [e.prep, e.state === "dry" ? "weighed uncooked" : null, l.optional ? "optional" : null,
            l.scaling === "taste" && derived.factor !== 1 ? "scaled; adjust to taste" : null,
            l.scaling === "pan" && derived.factor > 1 ? "for the pan; a wider pan may need less" : null].filter(Boolean);
          const tag = marks && l.addedBy ? `<span class="tag">Added</span>` : marks && l.changedBy.length ? `<span class="tag">Changed</span>` : "";
          return `<li class="ing"><span class="ing__qty">${esc(qty(e.qty, e.unit))}</span><span class="ing__name">${esc(name)} ${tag}${notes.length ? `<span class="ing__note">${esc(notes.join("; "))}</span>` : ""}</span></li>`;
        }).join("");
      }).join("")}
    </ul>`).join("");
}
const getItemName = (id) => ITEMS[id]?.name ?? id;

function method(derived, { marks = true } = {}) {
  return `<ol class="method">${derived.steps.map((s) => `<li>${esc(s.text)}${marks && (s.added || s.changedBy.length) ? ` <span class="tag">${s.added ? "New step" : "Changed"}</span>` : ""}</li>`).join("")}</ol>`;
}

function disclosureBlock(derived) {
  const d = disclosures(derived);
  const items = [];
  for (const [family, via] of d.contains) items.push(`Contains ${esc(family)} (${esc([...via].join(", "))}).`);
  for (const lc of d.labelChecks) items.push(`Check the label: ${esc(lc.ingredient)}. ${esc(lc.text)}`);
  for (const u of d.unknown) items.push(`Allergen information for ${esc(u)} is unavailable. Check the label.`);
  if (d.authoredOnly) items.push("Allergen tags in this record were authored per ingredient and aren't verified. Check the label on packaged ingredients.");
  if (!items.length) return "";
  return `<section class="block" aria-labelledby="disc-h"><h2 class="h2" id="disc-h">Ingredients to know about</h2><ul class="plain">${items.map((i) => `<li>${i}</li>`).join("")}</ul></section>`;
}

function estimateRows(per, list) {
  return list.map((n) => `<div class="kv"><dt>${NUTRIENT_LABEL[n]}</dt><dd>${esc(nutrient(per[n], n))}</dd></div>`).join("");
}

function estimateFootnote(pot) {
  return `<p class="note"><strong class="strong">Illustrative demo estimates.</strong> Covers ${esc(lowerFirst(pot.includes))}</p>${aboutLink()}`;
}
const lowerFirst = (t) => String(t ?? "").replace(/^./, (c) => c.toLowerCase());

// ------------------------------------------------------------ screens

const ONBOARDING = [
  {
    img: STORY_PHOTOS.cook,
    title: "Cook the food you already make",
    body: "Pick a dish you know and how many portions you need. app 01 scales every ingredient for the whole pot.",
  },
  {
    img: STORY_PHOTOS.pack,
    title: "Cook it, then keep the version you liked",
    body: "The method shows each amount for your batch and remembers your place. When you're done, the version is saved for next time.",
  },
  {
    img: STORY_PHOTOS.choose,
    title: "Your recipe, your call",
    body: "If a change could be worth trying, you'll see it beside the recipe. Keeping the original is always one tap.",
  },
];

function screenOnboard(d) {
  const i = Math.min(ONBOARDING.length - 1, Math.max(0, d.onboardStep ?? 0));
  const s = ONBOARDING[i];
  const last = i === ONBOARDING.length - 1;
  return `<div class="onboard">
    <div class="onboard__top">
      <span class="wordmark">app 01</span>
      ${last ? "<span></span>" : btn("Skip", "library", { kind: "link" })}
    </div>
    <figure class="onboard__media${s.img.cutout ? " onboard__media--cutout" : ""}">${photo(s.img, { eager: true })}</figure>
    <div class="onboard__text">
      <p class="eyebrow" aria-live="polite">${i + 1} of ${ONBOARDING.length}</p>
      <h1 class="h1" tabindex="-1">${esc(s.title)}</h1>
      <p class="body">${esc(s.body)}</p>
      ${i === 0 ? `<p class="note">No account, diners or goals needed.</p>` : ""}
    </div>
    <div class="onboard__actions">
      ${last
        ? `${btn("Choose a dish", "library", { kind: "primary" })}${btn("See my batches", "batches", { kind: "secondary" })}`
        : `${btn("Next", "onboardNext", { kind: "primary" })}${i > 0 ? btn("Back", "onboardPrev", { kind: "quiet" }) : ""}`}
    </div>
  </div>`;
}

function recipeRow(r, note) {
  const meta = [`Makes ${r.servings} portions`, r.minutes ? `${r.minutes} min` : null].filter(Boolean).join(" · ");
  const p = dishPhoto(r.id);
  return `<li><button type="button" class="row${p ? " row--thumb" : ""}" data-action="open" data-args="${esc(JSON.stringify([r.id]))}">
    <span class="row__text">
      <span class="row__title">${esc(r.title)}</span>
      <span class="row__sub">${esc(r.subtitle)}</span>
      <span class="row__meta">${esc(meta)}${note ? ` · ${esc(note)}` : ""}</span>
    </span>
    ${p ? `<span class="row__thumb">${photo({ ...p, alt: "" }, { sizes: "88px" })}</span>` : ""}
  </button></li>`;
}

function featuredRow(r) {
  const p = dishPhoto(r.id);
  const meta = [`Makes ${r.servings} portions`, r.minutes ? `${r.minutes} min` : null].filter(Boolean).join(" · ");
  return `<button type="button" class="feature" data-action="open" data-args="${esc(JSON.stringify([r.id]))}">
    ${p ? `<span class="feature__media">${photo({ ...p, alt: "" }, { eager: true })}</span>` : ""}
    <span class="feature__text">
      <span class="eyebrow">An easy place to start</span>
      <span class="feature__title">${esc(r.title)}</span>
      <span class="row__sub">${esc(r.subtitle)}</span>
      <span class="row__meta">${esc(meta)}</span>
    </span>
  </button>`;
}

function screenLibrary(d) {
  const mm = RECIPE_LIST.filter((r) => r.model === "catalogue");
  const hero = mm.find((r) => r.id === "chana-masala");
  const rest = mm.filter((r) => r !== hero);
  const more = RECIPE_LIST.filter((r) => r.model === "authored");
  return `${header("Recipes", { back: state.current === "start", right: "batches" })}
  <div class="screen">
    <h1 class="h1" tabindex="-1">What are you cooking?</h1>
    <p class="meta">Choose a dish, then how many portions.</p>
    ${flash(d)}
    ${featuredRow(hero)}
    <ul class="rows">${rest.map((r) => recipeRow(r)).join("")}</ul>
    <h2 class="h2 section-gap">More recipes</h2>
    <p class="note">These can be scaled and cooked. No swaps are written for them yet.</p>
    <ul class="rows">${more.map((r) => recipeRow(r)).join("")}</ul>
  </div>`;
}

/** What one portion's estimate includes, in a few words: "with basmati rice" or "curry only". */
function scopeShort(derived) {
  if (derived.recipe.model !== "catalogue") return "dish only";
  const serve = derived.lines.filter((l) => l.group === "serve" && !l.omitted && l.entries.length)
    .flatMap((l) => l.entries.map((e) => (e.itemId ? getItemName(e.itemId) : e.label).toLowerCase()));
  return serve.length ? `with ${serve.join(" and ")}` : "dish only";
}

/** Current state of the recipe: "With extra-firm tofu · 4 portions · about 60 min". */
function stateLine(recipe, derived) {
  return [derived.label, `${derived.portions} ${derived.portions === 1 ? "portion" : "portions"}`, derived.minutes ? `about ${derived.minutes} min` : null].filter(Boolean).join(" · ");
}

/** "including basmati rice", or "dish only" when the estimate covers just the dish. */
function including(derived) {
  const s = scopeShort(derived);
  return s.startsWith("with ") ? `including ${s.slice(5)}` : s;
}

/** "about 16 g protein · 12 g fiber · 570 kcal", skipping anything unavailable. */
function estimatePhrase(per) {
  const c = compactPer(per);
  return c.startsWith("About ") ? `about ${c.slice(6)}` : lowerFirst(c);
}

function saveStatus(d) {
  return d.saveNote ? `<p class="flash" id="save-status" tabindex="-1" role="status">${esc(d.saveNote)}</p>` : "";
}

function screenRecipe(d) {
  const recipe = getRecipe(d.recipeId);
  const rs = recipeState(d);
  const derived = derive(recipe, rs);
  const pot = potNutrition(derived);
  const per = perShare(pot, d.portions);
  const status = checkTarget(recipe, rs);
  const lead = d.suggestion[d.recipeId] == null ? leadSuggestion(recipe, rs) : null;
  if (lead && !shownLogged.has(`${state.current}:${d.recipeId}:${d.portions}`)) {
    shownLogged.add(`${state.current}:${d.recipeId}:${d.portions}`);
    logEvent("suggestion_shown", { recipe: d.recipeId, option: lead.option, portions: d.portions });
  }
  const summary = lead ? changeSummary(lead.compare) : null;
  const label = derived.label;
  const isOriginal = label === "Original";
  const p = dishPhoto(recipe.id);
  const minus = `<button type="button" class="btn btn--step" data-action="step" data-args="[-1]" aria-label="One fewer portion" ${d.portions <= 1 ? "disabled" : ""}>−</button>`;
  const plus = `<button type="button" class="btn btn--step" data-action="step" data-args="[1]" aria-label="One more portion" ${d.portions >= MAX_PORTIONS ? "disabled" : ""}>+</button>`;
  const scaleHint = `Original recipe makes ${recipe.servings}${d.portions !== recipe.servings ? ` · quantities × ${fmtFactor(derived.factor)}` : ""}.`;
  const blocked = status.status === "blocked";
  return `${header(d.from === "batch" ? "From a saved batch" : "Recipe")}
  ${p ? `<figure class="hero hero--short">${photo(p, { eager: true })}</figure>` : ""}
  <div class="screen">
    <h1 class="h1" tabindex="-1">${esc(recipe.title)}</h1>
    <p class="sub">${esc(recipe.subtitle)}</p>
    <p class="meta state-line" id="state-line">${esc(stateLine(recipe, derived))}</p>
    ${flash(d)}
    ${stepper({ id: "portions", label: "Portions to cook", value: d.portions, input: d.portionsInput, error: d.portionsError, minus, plus,
      hint: `${esc(scaleHint)}<span class="per-line">Per portion, ${esc(including(derived))} · illustrative estimate: ${esc(estimatePhrase(per))}</span>${aboutLink("How this is estimated")}` })}
    <div class="entry">
      ${btn("Start cooking", "cook", { kind: "primary", id: "start-cooking", attrs: blocked ? "disabled" : "" })}
      <div class="jumps" role="group" aria-label="Jump to">
        ${btn("Ingredients", "jump", { kind: "link", args: ["ing-h"] })}
        ${btn("Method", "jump", { kind: "link", args: ["method-h"] })}
      </div>
    </div>
    ${lead ? `<section class="suggest" aria-labelledby="suggest-h">
        <p class="eyebrow">${icon("swap")}One option for this batch</p>
        <h2 class="h2" id="suggest-h">${esc(summary.headline)}</h2>
        ${summary.detail ? `<p class="outcome">${esc(summary.detail)}</p>` : ""}
        <p class="note">${recipe.model === "catalogue" ? "Suggested change. Not kitchen-tested yet." : "Authored version of this dish. Not kitchen-tested yet."}</p>
        <div class="actions actions--row">${btn("Compare versions", "compare", { kind: "primary", args: [lead.option.kind, lead.option.id] })}${btn("Not now", "dismiss", { kind: "quiet" })}</div>
      </section>` : ""}
    <div class="version">
      <h2 class="h2" id="version-heading" tabindex="-1">Version: ${esc(label)}</h2>
      <p class="note">${isOriginal ? "As written. Not kitchen-tested yet." : recipe.model === "catalogue" ? "Suggested changes. Not kitchen-tested yet." : "Authored version of this dish. Not kitchen-tested yet."}</p>
      ${status.status === "untested" ? `<p class="warn">Untested combination: ${esc(status.untested.join("; "))}. These rules weren't written to be used together.</p>` : ""}
      ${saveStatus(d)}
      <div class="actions actions--row">
        ${d.undo ? `<button type="button" class="btn btn--secondary btn--with-icon" data-action="undo" data-args="[]">${icon("undo")}<span>Undo (back to ${esc(d.undo.label)})</span></button>` : ""}
        ${btn("Save this version", "saveVersion", { kind: "secondary", attrs: blocked ? "disabled" : "" })}
        ${btn("All swaps", "swaps", { kind: "quiet", id: "all-swaps" })}
      </div>
    </div>
    ${disclosureBlock(derived)}
    <section class="block" aria-labelledby="ing-h">
      <h2 class="h2 jump-target" id="ing-h" tabindex="-1">Ingredients for ${d.portions} portions</h2>
      ${ingredientList(derived)}
    </section>
    <section class="block" aria-labelledby="method-h">
      <h2 class="h2 jump-target" id="method-h" tabindex="-1">Method</h2>
      ${method(derived)}
    </section>
    <details class="block details">
      <summary>Full estimate per portion</summary>
      <dl class="kvs">${estimateRows(per, ["protein", "fiber", "kcal", "carbs", "fat"])}</dl>
      ${estimateFootnote(pot)}
    </details>
  </div>`;
}
const shownLogged = new Set();
const fmtFactor = (f) => (Number.isInteger(f) ? String(f) : String(Number(f.toFixed(2))));

function lineText(l) {
  if (!l || l.omitted || !l.entries.length) return "—";
  return l.entries.map((e) => `${qty(e.qty, e.unit)} ${e.itemId ? getItemName(e.itemId).toLowerCase() : e.label.toLowerCase()}`).join(" + ");
}

function ingName(r) {
  const e = r.after?.entries[0] ?? r.before?.entries[0];
  return e ? (e.itemId ? getItemName(e.itemId) : e.label) : r.slot;
}

function screenCompare(d) {
  const recipe = getRecipe(d.recipeId);
  const c = compare(recipe, recipeState(d), d.compare);
  const nameA = versionLabel(recipe, recipeState(d));
  const nameB = versionLabel(recipe, c.target);
  const diffs = differences(c);
  const disc = c.disclosure;
  const discItems = [
    ...disc.introduced.map((x) => `Adds ${x.family} (${x.via.join(", ")}).`),
    ...disc.removed.map((x) => `No longer contains ${x}.`),
    ...disc.labelChecks.map((x) => `Check the label: ${x.ingredient}. ${x.text}`),
    ...disc.unknown.map((x) => `Allergen information for ${x} is unavailable. Check the label.`),
  ];
  const blocked = c.check.status === "blocked";
  const colA = nameA === "Original" ? "Original" : "Current";
  const colB = c.option.kind === "remove" ? "Without it" : "Proposed";
  const head = (caption) => `<caption class="visually-hidden">${esc(caption)}</caption><thead><tr><th scope="col"><span class="visually-hidden">Item</span></th><th scope="col">${esc(colA)}</th><th scope="col">${esc(colB)}</th></tr></thead>`;
  const nSteps = c.steps.length;
  const stepsText = `${nSteps} new or changed ${nSteps === 1 ? "step" : "steps"}${c.droppedSteps.length ? `, ${c.droppedSteps.length} removed` : ""}`;
  return `<div class="appbar"><span></span><span class="appbar__title">Compare versions</span><button type="button" class="btn btn--icon" data-action="back" aria-label="Close comparison, keep current recipe">${icon("close")}</button></div>
  <div class="screen">
    <h1 class="h1" tabindex="-1">${esc(nameB)}</h1>
    <p class="meta">${esc(recipe.title)} · ${d.portions} portions · compared with ${esc(nameA === "Original" ? "the original" : "your current version")}</p>
    ${flash(d)}
    ${blocked ? `<div class="warn" role="alert"><strong class="strong">Can't use this for this batch.</strong><ul class="plain">${c.check.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div>` : ""}
    ${c.check.status === "untested" ? `<p class="warn"><strong class="strong">Untested combination.</strong> ${esc(c.check.untested.join("; "))} weren't written to be used together. You can still try it; it will stay labelled untested.</p>` : ""}
    ${c.bundle ? `<p class="body">${esc(c.bundle.notes)}</p>` : ""}
    <section class="block block--first" aria-labelledby="cmp-batch-h">
      <h2 class="h2" id="cmp-batch-h">For the whole batch</h2>
      <table class="cmp">
        ${head(`Whole batch, current recipe compared with ${nameB}`)}
        <tbody>
          ${c.rows.length ? c.rows.map((r) => `<tr><th scope="row">${esc(ingName(r))}</th><td>${esc(lineText(r.before))}</td><td>${esc(lineText(r.after))}</td></tr>`).join("") : `<tr><td colspan="3">No ingredient changes.</td></tr>`}
          <tr><th scope="row">Total time</th><td>${c.before.minutes ? `about ${c.before.minutes} min` : "Not recorded"}</td><td>${c.after.minutes ? `about ${c.after.minutes} min` : "Not recorded"}</td></tr>
        </tbody>
      </table>
      <p class="note">${esc(stepsText)}.</p>
    </section>
    <section class="block" aria-labelledby="cmp-per-h">
      <h2 class="h2" id="cmp-per-h">Per portion</h2>
      <p class="note">Per portion, ${esc(including(c.after))} · illustrative estimates</p>
      <table class="cmp">
        ${head(`Per portion, current recipe compared with ${nameB}`)}
        <tbody>${["protein", "fiber"].map((n) => `<tr><th scope="row">${NUTRIENT_LABEL[n]}</th><td>${esc(nutrient(c.perA[n], n))}</td><td>${esc(nutrient(c.perB[n], n))}</td></tr>`).join("")}</tbody>
      </table>
      <details class="details">
        <summary>Energy, carbs and fat</summary>
        <table class="cmp">${head(`Energy, carbs and fat per portion`)}<tbody>${["kcal", "carbs", "fat"].map((n) => `<tr><th scope="row">${NUTRIENT_LABEL[n]}</th><td>${esc(nutrient(c.perA[n], n))}</td><td>${esc(nutrient(c.perB[n], n))}</td></tr>`).join("")}</tbody></table>
      </details>
      ${aboutLink("How these are estimated")}
    </section>
    ${diffs.length ? `<section class="block" aria-labelledby="cmp-diff-h"><h2 class="h2" id="cmp-diff-h">What you'll do differently</h2>
      <ol class="diffs">${diffs.map((x) => `<li><span class="diffs__kind">${esc(x.kind)}${x.who ? ` · ${esc(x.who)}` : ""}</span> ${esc(x.text)}${x.was ? `<span class="was">Was: ${esc(x.was)}</span>` : ""}</li>`).join("")}</ol></section>` : ""}
    ${discItems.length ? `<section class="block"><h2 class="h2">Ingredients to know about</h2><ul class="plain">${discItems.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section>` : ""}
    <p class="note">${recipe.model === "catalogue" ? "A suggested change written for this dish. Not kitchen-tested: it hasn't been cooked and checked yet." : "An authored version of this dish. Not kitchen-tested: it hasn't been cooked and checked yet."}</p>
    <div class="actions">
      ${blocked ? "" : btn(c.check.status === "untested" ? "Use this untested version" : c.option.kind === "remove" ? "Remove it" : "Use this version", "use", { kind: "primary" })}
      ${btn(nameA === "Original" ? "Keep original" : "Keep current", "keep", { kind: "secondary" })}
    </div>
  </div>`;
}

function optionItem(o) {
  const st = o.inUse ? "In use" : o.check.status === "blocked" ? "Not available for this batch" : o.check.status === "untested" ? "Untested with your current changes" : "Available";
  const reasons = o.check.status === "blocked" && !o.inUse ? `<ul class="plain note">${o.check.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : "";
  const action = o.inUse
    ? (o.kind === "swap" ? btn("Remove", "compare", { kind: "quiet", args: ["remove", o.id] }) : "")
    : btn("Compare", "compare", { kind: "quiet", args: [o.kind, o.id] });
  return `<li class="opt"><div class="opt__text"><span class="opt__title">${esc(o.label)}</span>
    ${o.members ? `<span class="note">${esc(o.members.join(" + "))}</span>` : ""}
    <span class="note">${esc(o.summary ?? "")}</span>
    <span class="opt__state">${esc(st)}${o.evidence ? ` · ${esc(o.evidence)}` : ""}</span>${reasons}</div>${action}</li>`;
}

function screenSwaps(d) {
  const recipe = getRecipe(d.recipeId);
  const o = allOptions(recipe, recipeState(d));
  const sec = (title, body, note = "") => body ? `<section class="block"><h2 class="h2">${title}</h2>${note}${body}</section>` : "";
  return `${header("All swaps", { right: "" })}
  <div class="screen">
    <h1 class="h1" tabindex="-1">All swaps</h1>
    <p class="meta">${esc(recipe.title)} · ${d.portions} portions · current version: ${esc(versionLabel(recipe, recipeState(d)))}</p>
    ${flash(d)}
    ${sec("Authored versions", o.versions.length ? `<ul class="opts">${o.versions.map(optionItem).join("")}</ul>` : "")}
    ${sec("Single changes", o.singles.length ? `<ul class="opts">${o.singles.map(optionItem).join("")}</ul>` : "", `<p class="note">Suggested rules written for this dish. None has been kitchen-tested.</p>`)}
    ${sec("Combinations", o.bundles.length ? `<ul class="opts">${o.bundles.map(optionItem).join("")}</ul>` : "", `<p class="note">Choosing a combination replaces your current changes.</p>`)}
    ${sec("Asked about, not offered", o.explained.length ? `<ul class="plain">${o.explained.map((x) => `<li><strong class="strong">${esc(x.label)}.</strong> ${esc(x.reason)}</li>`).join("")}</ul>` : "")}
    ${sec("General rules", o.general.length ? `<ul class="plain">${o.general.map((x) => `<li><strong class="strong">${esc(x.label)}.</strong> ${esc(x.reason)}${x.adds.length ? ` Would add ${esc(x.adds.join(", "))}.` : ""}</li>`).join("")}</ul>` : "", `<p class="note">From the general swap library, matched to this recipe by exact ingredient name.</p>`)}
    ${sec("In development", o.holds.length ? `<ul class="plain">${o.holds.map((x) => `<li><strong class="strong">${esc(x.label)}.</strong> ${esc(x.reason)}</li>`).join("")}</ul>` : "")}
    ${!o.singles.length && !o.versions.length && !o.bundles.length ? `<p class="body">No authored swaps for this dish yet. You can cook it as written.</p>` : ""}
    <div class="actions">${btn("Back to recipe", "back", { kind: "secondary" })}</div>
  </div>`;
}

/** The allergen disclosure as one line, for the cook view. */
function disclosureLine(derived) {
  const d = disclosures(derived);
  const parts = [];
  for (const [family, via] of d.contains) parts.push(`contains ${family} (${[...via].join(", ")})`);
  for (const lc of d.labelChecks) parts.push(`check the ${lc.ingredient} label`);
  for (const u of d.unknown) parts.push(`no allergen information for ${u}`);
  if (!parts.length && !d.authoredOnly) return "";
  const text = parts.length ? parts.join("; ").replace(/^./, (c) => c.toUpperCase()) + "." : "";
  return `${text}${d.authoredOnly ? `${text ? " " : ""}Allergen tags here aren't verified; check packaged labels.` : ""}`;
}

function screenCook(d) {
  const recipe = getRecipe(d.recipeId);
  const derived = derive(recipe, recipeState(d));
  const applied = derived.applied.map(getSwap);
  const before = [...new Set(applied.flatMap((s) => [...(s.planAhead ? [s.planAhead] : []), ...(s.requires ?? [])]))];
  const allergen = disclosureLine(derived);
  const current = derived.steps.some((s) => s.id === d.cookStep) ? d.cookStep : null;
  return `${header("Cook")}
  <div class="screen screen--cook">
    <h1 class="h1" tabindex="-1">${esc(recipe.title)}</h1>
    <p class="meta state-line">${esc(stateLine(recipe, derived))}</p>
    ${flash(d)}
    <section class="block block--first" aria-labelledby="cook-before-h">
      <h2 class="h2" id="cook-before-h">Before you start</h2>
      ${before.length ? `<ul class="plain">${before.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="body">Nothing to prepare ahead.</p>`}
      ${allergen ? `<p class="note allergen-line">${esc(allergen)}</p>` : ""}
    </section>
    <section class="block" aria-labelledby="cook-method-h">
      <h2 class="h2 jump-target" id="cook-method-h" tabindex="-1">Method</h2>
      <p class="note">Tap a step to keep your place.</p>
      <ol class="cook-steps">${derived.steps.map((s, i) => {
        const here = s.id === current;
        const tag = s.added || s.changedBy.length ? ` <span class="tag">${s.added ? "New step" : "Changed"}</span>` : "";
        return `<li class="cook-step${here ? " is-here" : ""}"><button type="button" class="cook-step__btn" data-action="cookStep" data-args="${esc(JSON.stringify([s.id]))}" data-step="${esc(s.id)}" ${here ? 'aria-current="step"' : ""}>
          <span class="cook-step__n">Step ${i + 1}${here ? ` · <strong class="strong">You're here</strong>` : ""}</span>
          <span class="cook-step__text">${esc(s.cookText ?? s.text)}${tag}</span>
        </button></li>`;
      }).join("")}</ol>
    </section>
    <section class="block" aria-labelledby="cook-ing-h">
      <h2 class="h2 jump-target" id="cook-ing-h" tabindex="-1">Ingredients for ${d.portions} portions</h2>
      ${ingredientList(derived)}
      ${btn(current ? "Back to your step" : "Back to the method", "cookReturn", { kind: "link" })}
    </section>
    ${saveStatus(d)}
    <div class="actions">
      ${btn("Done cooking", "doneCooking", { kind: "primary" })}
      ${btn("Save this version", "saveVersion", { kind: "secondary" })}
      ${btn("Change the recipe", "back", { kind: "secondary" })}
    </div>
  </div>
  <div class="sticky-jump">${d.cookJumped
    ? btn(current ? "Back to your step" : "Back to the method", "cookReturn", { kind: "secondary", id: "sticky-jump" })
    : btn("Ingredients", "cookIngredients", { kind: "secondary", id: "sticky-jump" })}</div>`;
}

function batchSummary(b) {
  const r = getRecipe(b.recipeId);
  // Labels are worked out from the record's rules, so older records read like new ones.
  const label = r ? versionLabel(r, { portions: b.plannedPortions, applied: b.applied ?? [], versionKey: b.versionKey ?? null }) : b.versionLabel;
  return { r, label };
}

function batchStatus(b) {
  return b.cooked ? `Cooked ${date(b.cookedAt ?? b.savedAt)}` : "Saved version";
}

function screenBatches(d) {
  const list = allBatches();
  const onlySample = list.length === 1;
  return `${header("My batches", { back: true, right: "library" })}
  <div class="screen">
    <h1 class="h1" tabindex="-1">My batches</h1>
    ${flash(d)}
    <ul class="rows">${list.map((b) => {
      const { r, label } = batchSummary(b);
      const p = dishPhoto(b.recipeId);
      return `<li><button type="button" class="row${p ? " row--thumb" : ""}" data-action="batch" data-args="${esc(JSON.stringify([b.id]))}">
        <span class="row__text">
          <span class="row__title">${esc(r?.title ?? b.recipeTitle)}${b.sample ? ` <span class="tag">Sample</span>` : ""}</span>
          <span class="row__sub">${esc(label)}</span>
          <span class="row__meta">${esc(batchStatus(b))} · planned ${b.plannedPortions} ${b.plannedPortions === 1 ? "portion" : "portions"}</span>
        </span>
        ${p ? `<span class="row__thumb">${photo({ ...p, alt: "" }, { sizes: "88px" })}</span>` : ""}
      </button></li>`;
    }).join("")}</ul>
    ${onlySample ? `<section class="empty">
      <figure class="empty__media">${photo(STORY_PHOTOS.batches)}</figure>
      <h2 class="h2">Your versions will show up here</h2>
      <p class="body">Save a version you want to try, or tap "Done cooking" when you've made it. Saved versions stay when you restart a journey, so you can make them again.</p>
      ${btn("Choose a dish", "library", { kind: "secondary" })}
    </section>` : ""}
  </div>`;
}

function screenBatch(d) {
  const b = findBatch(d.batchId);
  if (!b) return `${header("Batch")}<div class="screen"><h1 class="h1" tabindex="-1">Batch not found</h1>${btn("My batches", "batches", { kind: "primary" })}</div>`;
  const { r, label } = batchSummary(b);
  const from = b.madeFrom ? findBatch(b.madeFrom) : null;
  const minus = `<button type="button" class="btn btn--step" data-action="againStep" data-args="[-1]" aria-label="One fewer portion">−</button>`;
  const plus = `<button type="button" class="btn btn--step" data-action="againStep" data-args="[1]" aria-label="One more portion">+</button>`;
  const p = dishPhoto(b.recipeId);
  return `${header(b.cooked ? "Cooked batch" : "Saved version", { right: "" })}
  ${p ? `<figure class="hero hero--short">${photo(p, { eager: true })}</figure>` : ""}
  <div class="screen">
    <h1 class="h1" tabindex="-1">${esc(r.title)}</h1>
    <p class="meta">${b.sample ? "Sample · " : ""}${esc(batchStatus(b))}${b.cooked ? "" : `, ${date(b.savedAt)}`}</p>
    <dl class="kvs">
      <div class="kv"><dt>Version</dt><dd>${esc(label)}</dd></div>
      <div class="kv"><dt>Planned</dt><dd>${b.plannedPortions} ${b.plannedPortions === 1 ? "portion" : "portions"}</dd></div>
      <div class="kv"><dt>Status</dt><dd>${b.cooked ? `Cooked ${date(b.cookedAt ?? b.savedAt)}` : "Not cooked yet"}</dd></div>
      ${b.containers != null ? `<div class="kv"><dt>History</dt><dd>Filled ${b.containers} ${b.containers === 1 ? "container" : "containers"}</dd></div>` : ""}
      ${from ? `<div class="kv"><dt>Made from</dt><dd>${esc(from.cooked ? `${date(from.cookedAt ?? from.savedAt)} batch` : `version saved ${date(from.savedAt)}`)}</dd></div>` : ""}
    </dl>
    <p class="note">${r.model === "catalogue" && b.applied.length ? "Suggested changes. Not kitchen-tested yet." : r.model === "authored" && b.versionKey ? "Authored version. Not kitchen-tested yet." : "Not kitchen-tested yet."}</p>
    <div class="actions">${btn("Reopen recipe", "reopen", { kind: "secondary" })}</div>
    <section class="block">
      <h2 class="h2">Make it again</h2>
      <p class="body">Starts a new batch with the same version. This one stays as saved.</p>
      ${stepper({ id: "again-portions", label: "Portions for the new batch", value: b.plannedPortions, input: d.againInput, error: d.againError, minus, plus })}
      <div class="actions">${btn("Start new batch", "again", { kind: "primary" })}</div>
    </section>
  </div>`;
}

function screenAbout(d) {
  const recipe = d.recipeId ? getRecipe(d.recipeId) : null;
  const derived = recipe ? derive(recipe, recipeState(d)) : null;
  const pot = derived ? potNutrition(derived) : null;
  const src = recipe?.source;
  return `${header("About these numbers", { right: "" })}
  <div class="screen">
    <h1 class="h1" tabindex="-1">About these numbers</h1>
    ${recipe ? `<p class="meta">${esc(recipe.title)} · ${esc(versionLabel(recipe, recipeState(d)))}</p>` : ""}
    <section class="block">
      <h2 class="h2">What the estimate covers</h2>
      <p class="body">${pot ? esc(pot.includes) : "Each estimate covers the dish as the recipe serves it."}</p>
    </section>
    <section class="block">
      <h2 class="h2">How it's worked out</h2>
      <p class="body"><strong class="strong">Illustrative demo estimates.</strong> ${pot ? esc(pot.basis) : ""}</p>
      <p class="body">Quantities are scaled from the original recipe, the whole pot is added up, then divided by your portions. Rounding happens only for display.</p>
    </section>
    <section class="block">
      <h2 class="h2">Testing</h2>
      <p class="body">${src ? esc(src.testing) : ""} Suggested swaps haven't been cooked and checked yet either.</p>
    </section>
    ${src ? `<section class="block">
      <h2 class="h2">Where this recipe comes from</h2>
      <p class="note">${esc(src.system)}. ${esc(src.publication)}</p>
    </section>` : ""}
    <section class="block">
      <h2 class="h2">Photos</h2>
      <p class="note">${esc(PHOTO_CREDIT)}</p>
    </section>
    <div class="actions">${btn("Back", "back", { kind: "secondary" })}</div>
  </div>`;
}

const SCREENS = { onboard: screenOnboard, welcome: screenOnboard, about: screenAbout, library: screenLibrary, recipe: screenRecipe, compare: screenCompare, swaps: screenSwaps, cook: screenCook, batches: screenBatches, batch: screenBatch };

function rail() {
  return `<h2 class="rail__title">User journeys</h2>
  <ul class="rail__list">${JOURNEYS.map((j) => `<li><button type="button" class="rail__item" data-action="journey" data-args="${esc(JSON.stringify([j.id]))}" ${j.id === state.current ? 'aria-current="true"' : ""}>${esc(j.label)}</button></li>`).join("")}</ul>
  <button type="button" class="rail__restart" data-action="restart">Restart journey</button>
  ${flashRail ? `<p class="rail__note" role="status">${esc(flashRail)}</p>` : ""}
  ${storageNotice ? `<p class="rail__note" role="alert">${esc(storageNotice)}</p>` : ""}`;
}

// ------------------------------------------------------------ render loop

const railEl = document.getElementById("rail");
const phoneEl = document.getElementById("phone");
const scrollEl = document.getElementById("phone-scroll");

function render() {
  const d = draft();
  if (!SCREENS[d.screen] || (d.recipeId && !getRecipe(d.recipeId))) Object.assign(d, seedDraft(state.current));
  const active = document.activeElement;
  const keepId = active?.id && phoneEl.contains(active) ? active.id : null;
  const sel = keepId && active.selectionStart != null ? [active.selectionStart, active.selectionEnd] : null;
  const keepAction = !keepId && active?.dataset?.action ? { action: active.dataset.action, args: active.dataset.args, rail: railEl.contains(active) } : null;

  railEl.innerHTML = rail();
  phoneEl.innerHTML = SCREENS[d.screen](d);
  persist();
  if (storageNotice) railEl.innerHTML = rail();

  if (screenChanged) {
    screenChanged = false;
    scrollEl.scrollTop = 0;
    if (!keepAction?.rail) phoneEl.querySelector("h1")?.focus({ preventScroll: true });
    else restoreAction(keepAction);
    // The cook view reopens at the step you marked, after a refresh or coming back to it.
    if (d.screen === "cook" && d.cookStep && !d.cookJumped) { scrollTarget = `[data-step="${d.cookStep}"]`; scrollCenter = true; }
    else if (d.screen === "cook" && d.cookJumped) scrollTarget = "#cook-ing-h";
  } else if (focusAfter) {
    phoneEl.querySelector(focusAfter)?.focus({ preventScroll: true });
  } else if (keepId) {
    const el = document.getElementById(keepId);
    if (el) { el.focus(); if (sel && el.setSelectionRange) el.setSelectionRange(...sel); }
  } else if (keepAction) restoreAction(keepAction);
  focusAfter = null;
  if (scrollTarget) {
    phoneEl.querySelector(scrollTarget)?.scrollIntoView({ block: scrollCenter ? "center" : "start" });
    scrollTarget = null; scrollCenter = false;
  }
}
function restoreAction(k) {
  const root = k.rail ? railEl : phoneEl;
  const el = [...root.querySelectorAll("[data-action]")].find((x) => x.dataset.action === k.action && x.dataset.args === k.args);
  el?.focus();
}

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-action]");
  if (!t || t.disabled || t.getAttribute("aria-disabled") === "true") return;
  const fn = actions[t.dataset.action];
  if (!fn) return;
  if (t.dataset.action !== "journey" && t.dataset.action !== "restart") flashRail = null;
  fn(...JSON.parse(t.dataset.args || "[]"));
  render();
});

document.addEventListener("input", (e) => {
  const id = e.target.dataset?.input;
  if (!id) return;
  const d = draft();
  if (id === "portions") setPortions(e.target.value);
  if (id === "again-portions") { d.againInput = e.target.value; d.againError = null; }
  render();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.dataset?.input === "again-portions") { e.preventDefault(); actions.again(); render(); }
  if (e.key === "Escape" && draft().screen === "compare") { actions.keep(true); render(); }
});

window.addEventListener("hashchange", () => {
  const id = location.hash.replace(/^#\/?/, "");
  if (JOURNEYS.some((j) => j.id === id) && id !== state.current) { actions.journey(id); render(); }
});

history.replaceState(null, "", `#/${state.current}`);
render();

// Exposed for the verification script only; not used by the UI.
window.__app01 = { get state() { return state; }, storageMode, EDITORIAL_RECORD };
