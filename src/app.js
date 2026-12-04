import { ITEMS, getRecipe, getSwap, getBundle, PUBLISHED, isPublished, EDITORIAL_RECORD } from "./catalogue.js";
import {
  derive, potNutrition, perShare, compare, checkTarget, disclosures, parseCount, MAX_PORTIONS, versionLabel,
  changeSummary, differences, optionFor, swapRows, opportunity, ingredientAnswer, searchRecipes,
  proposedName, replacedBy, gainOf, rowFor, ALLERGEN_FAMILIES, flaggedIn,
} from "./engine.js";
import { saveVersion, saveFavorite, findFavorite, splitRecords, againFrom } from "./batches.js";
import { qty, NUTRIENT_LABEL, esc, date } from "./format.js";
import { load, save, storageMode } from "./store.js";
import { photo, dishPhoto, DISH_PHOTOS, PHOTO_CREDIT, PHOTO_CREDITS, ingredientAvatar } from "./images.js";

// ------------------------------------------------------------ checkpoints (desktop journey selector)
// Each checkpoint is a starting point for the same app. Hash links from earlier
// versions (#/plan, #/adjust, #/cook, #/again) still open a checkpoint.

const FEATURE = { recipeId: "chana-masala", swapId: "cm-tofu" };
const recipeEntry = (id, over = {}) => {
  const r = getRecipe(id);
  return { screen: "recipe", recipeId: id, portions: openPortions(r, over), portionsInput: null, portionsError: null, applied: [], versionKey: null, undo: [], note: null, ...over };
};
/**
 * Servings a newly opened recipe starts at: the default from Profile when it's set and
 * valid for this version, else the recipe's own. Saved and cooked versions pass their own
 * portions, so the default never changes them.
 */
function openPortions(r, over = {}) {
  const p = state?.defaultServings;
  if (!p) return r.servings;
  const ok = checkTarget(r, { portions: p, applied: over.applied ?? [], versionKey: over.versionKey ?? null }).status !== "blocked";
  return ok ? p : r.servings;
}
const JOURNEYS = [
  { id: "start", label: "Find a dish", seed: () => ({ tab: "home" }) },
  { id: "adjust", label: "See what a swap changes", seed: () => ({ tab: "home", stacks: { home: [root("home"), recipeEntry(FEATURE.recipeId), { screen: "preview", option: { kind: "swap", id: FEATURE.swapId } }] } }) },
  { id: "cook", label: "Cook your version", seed: () => ({ tab: "home", stacks: { home: [root("home"), recipeEntry(FEATURE.recipeId, { applied: [FEATURE.swapId] }), { screen: "cook", cookStep: null, cookJumped: false, logged: {} }] } }) },
  { id: "again", label: "Come back to it", seed: () => ({ tab: "saved" }) },
];
// #/home is where #/start lands once the intro is done; it never opens the intro.
const ALIASES = { home: "start", plan: "start", explore: "start", compare: "adjust", reopen: "again" };
const rawHash = (h) => String(h).replace(/^#\/?/, "");
const TABS = [
  { id: "home", label: "Home", icon: "book" },
  { id: "saved", label: "Saved", icon: "bookmark", active: "bookmark-filled" },
  { id: "profile", label: "Profile", icon: "user" },
];
function root(tab) {
  if (tab === "home") return { screen: "home", query: "" };
  if (tab === "saved") return { screen: "saved" };
  return { screen: "profile" };
}
const THEMES = [{ id: "system", label: "System" }, { id: "light", label: "Light" }, { id: "dark", label: "Dark" }];
const FAMILY_KEYS = ALLERGEN_FAMILIES.map((f) => f.key);
/**
 * Goals someone can pick (any number). A swap matches a goal when its estimated change
 * is bigger than the estimate's own uncertainty; matching swaps are listed first.
 * `n` is the nutrient a goal reads, `dir` whether it should go up (1) or down (-1).
 */
const GOALS = [
  { id: "protein", label: "More protein", n: "protein", dir: 1, min: 2, unit: "g" },
  { id: "fiber", label: "More fiber", n: "fiber", dir: 1, min: 2, unit: "g" },
  { id: "lighter", label: "Fewer calories", n: "kcal", dir: -1, min: 40, unit: "kcal" },
  { id: "less-fat", label: "Less fat", n: "fat", dir: -1, min: 3, unit: "g" },
  { id: "fewer-carbs", label: "Fewer carbs", n: "carbs", dir: -1, min: 5, unit: "g" },
  { id: "quicker", label: "Quicker to cook", minutes: true },
];
const GOAL_IDS = GOALS.map((g) => g.id);
/** Default servings choices: kept short on purpose. */
const SERVING_CHOICES = [null, 1, 2, 4, 6];

// Cooking history example, from before packing was parked. Shown read-only.
const SAMPLE_BATCH = {
  id: "sample-batch", sample: true, savedAt: "2026-11-24T12:30:00.000Z", recipeId: "chana-masala", applied: ["cm-spinach"],
  versionKey: null, plannedPortions: 4, containers: 4, cooked: true, cookedAt: "2026-11-24T12:30:00.000Z", madeFrom: null,
};

// ------------------------------------------------------------ state

/** A name as someone types it, trimmed to fit a greeting. */
function cleanName(v) { return String(v ?? "").replace(/[<>&"]/g, "").replace(/\s+/g, " ").trim().slice(0, 24); }
/** Another ingredient to flag, as typed: lower case letters, spaces and hyphens. */
function cleanTerm(v) { return String(v ?? "").toLowerCase().replace(/[^a-z\u00e0-\u024f' -]/g, "").replace(/\s+/g, " ").trim().slice(0, 30); }

let state = (() => {
  const loaded = load();
  const base = { v: 2, current: "start", onboarded: false, drafts: {}, batches: [], saved: [], goals: [], flags: [], flagTerms: [], name: "", defaultServings: null, theme: "system", events: [] };
  if (!loaded || (loaded.v !== 1 && loaded.v !== 2)) return base;
  const split = splitRecords({ batches: loaded.batches ?? [], saved: loaded.saved ?? [] });
  return {
    ...base, ...loaded, v: 2, ...split,
    drafts: loaded.v === 2 ? loaded.drafts ?? {} : {}, // version 1 drafts used the old screen model
    // Version 2 stored one focus ("protein" | "fiber" | "none"); it becomes a one-item goal list.
    goals: Array.isArray(loaded.goals) ? loaded.goals.filter((g) => GOAL_IDS.includes(g)) : GOAL_IDS.includes(loaded.focus) ? [loaded.focus] : [],
    focus: undefined,
    flags: Array.isArray(loaded.flags) ? loaded.flags.filter((k) => FAMILY_KEYS.includes(k)) : [],
    flagTerms: Array.isArray(loaded.flagTerms) ? loaded.flagTerms.map(cleanTerm).filter(Boolean).slice(0, 12) : [],
    name: cleanName(loaded.name),
    defaultServings: Number.isInteger(loaded.defaultServings) && loaded.defaultServings >= 1 && loaded.defaultServings <= MAX_PORTIONS ? loaded.defaultServings : null,
    theme: THEMES.some((t) => t.id === loaded.theme) ? loaded.theme : "system",
    events: loaded.events ?? [],
  };
})();
const hashId = (h) => { const id = String(h).replace(/^#\/?/, ""); return JOURNEYS.some((j) => j.id === id) ? id : ALIASES[id] ?? null; };
const isMobile = () => window.matchMedia("(max-width: 760px)").matches;
// Intro: shown on a first visit (with no other checkpoint in the link), and whenever #/start opens.
let onboardStep = null;
{
  const fromHash = hashId(location.hash);
  if (fromHash) state.current = fromHash;
  else if (isMobile() || !state.onboarded) { state.current = "start"; draft().tab = "home"; }
  if (rawHash(location.hash) === "start" || (!fromHash && !state.onboarded)) onboardStep = 0;
}

let storageNotice = null;
let termDraft = "";     // Profile: the ingredient being typed, before it's added
let termError = null;
let nameEditing = false;
let railOpen = false;
let flashRail = null;
let nav = { kind: "push" }; // how the last action moved: "push" | "return" | "tab" | null (in place)
let focusAfter = null;
let scrollTarget = null;
let scrollCenter = false;
let activator = null;

function seedDraft(id) { return normalize(JOURNEYS.find((j) => j.id === id).seed()); }
function normalize(d) {
  d.tab = TABS.some((t) => t.id === d.tab) ? d.tab : "home";
  d.stacks ??= {};
  for (const t of TABS) if (!Array.isArray(d.stacks[t.id]) || !d.stacks[t.id].length) d.stacks[t.id] = [root(t.id)];
  return d;
}
function draft() { return normalize(state.drafts[state.current] ??= seedDraft(state.current)); }
const stack = () => draft().stacks[draft().tab];
const top = () => stack().at(-1);
const recEntry = () => [...stack()].reverse().find((e) => e.screen === "recipe") ?? null;
const rs = (e) => ({ portions: e.portions, applied: e.applied ?? [], versionKey: e.versionKey ?? null });
/** The nutrient the engine leads with: the first protein or fiber goal, else none. */
const focusNutrient = () => state.goals.find((g) => g === "protein" || g === "fiber") ?? null;
const goalsOn = () => GOALS.filter((g) => state.goals.includes(g.id));
const allHistory = () => [SAMPLE_BATCH, ...state.batches].sort((a, b) => (b.cookedAt ?? b.savedAt).localeCompare(a.cookedAt ?? a.savedAt));
const findHistory = (id) => allHistory().find((b) => b.id === id) ?? null;
const findSaved = (id) => state.saved.find((f) => f.id === id) ?? null;
const uid = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const lowerFirst = (t) => String(t ?? "").replace(/^./, (c) => c.toLowerCase());
const listText = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const upperFirst = (t) => String(t ?? "").replace(/^./, (c) => c.toUpperCase());

function persist() {
  const where = save(state);
  storageNotice = where === "local" ? null
    : where === "session" ? "This browser isn't keeping data between visits, so saving lasts for this tab only."
    : "This browser isn't allowing storage. Changes last until you close or reload the tab.";
  return where;
}
function logEvent(type, data = {}) {
  state.events.push({ type, journey: state.current, at: new Date().toISOString(), ...data });
  if (state.events.length > 300) state.events.splice(0, state.events.length - 300);
}

// ------------------------------------------------------------ navigation

const scrollEl = () => document.getElementById("phone-scroll");
const pageScrolls = () => getComputedStyle(scrollEl()).overflowY === "visible";
const getScroll = () => (pageScrolls() ? window.scrollY : scrollEl().scrollTop);
const setScroll = (y) => { if (pageScrolls()) window.scrollTo(0, y); else scrollEl().scrollTop = y; };

function leave() { const t = top(); t.scroll = getScroll(); t.focusKey = activator; }
function push(entry) { leave(); stack().push(entry); nav = { kind: "push" }; }
function popTo(index) { stack().splice(index + 1); nav = { kind: "return" }; }
function pop() { if (stack().length > 1) popTo(stack().length - 2); }

// ------------------------------------------------------------ actions

const actions = {
  /** Open a checkpoint. "Find a dish" from the rail (or #/start) opens the intro; #/home goes straight to Home. */
  journey(id, intro = id === "start") {
    if (!JOURNEYS.some((j) => j.id === id)) return;
    leave();
    state.current = id;
    onboardStep = intro ? 0 : null;
    nav = intro ? { kind: "push", keepRail: true } : { kind: "return" };
    history.replaceState(null, "", intro || id !== "start" ? `#/${id}` : "#/home");
  },
  intro() { onboardStep = 0; logEvent("intro_reopened"); },
  onboardNext() { onboardStep = Math.min(ONBOARDING.length - 1, (onboardStep ?? 0) + 1); },
  onboardBack() { onboardStep = Math.max(0, (onboardStep ?? 0) - 1); },
  onboardDone(how = "done") {
    state.onboarded = true;
    state.name = cleanName(state.name);
    onboardStep = null;
    logEvent("intro_" + how);
    const d = draft();
    d.tab = "home"; d.stacks.home = [root("home")];
    if (state.current === "start") history.replaceState(null, "", "#/home");
  },
  toggleGoal(id) {
    if (!GOAL_IDS.includes(id)) return;
    state.goals = state.goals.includes(id) ? state.goals.filter((g) => g !== id) : GOAL_IDS.filter((g) => g === id || state.goals.includes(g));
    logEvent("goals_set", { goals: state.goals });
    nav = null;
  },
  toggleFlag(k) {
    if (!FAMILY_KEYS.includes(k)) return;
    state.flags = state.flags.includes(k) ? state.flags.filter((x) => x !== k) : FAMILY_KEYS.filter((x) => x === k || state.flags.includes(x));
    logEvent("flags_set", { flags: state.flags });
    nav = null;
  },
  addTerm() {
    const t = cleanTerm(termDraft);
    nav = null; focusAfter = "#flag-term";
    if (!t) { termError = "Type an ingredient, like onion or garlic."; return; }
    if (FAMILY_KEYS.some((k) => ALLERGEN_FAMILIES.find((f) => f.key === k).label.toLowerCase() === t)) { termError = `${upperFirst(t)} is already in the list above.`; return; }
    termError = null; termDraft = "";
    if (!state.flagTerms.includes(t)) state.flagTerms = [...state.flagTerms, t].slice(0, 12);
    logEvent("flag_terms_set", { terms: state.flagTerms });
  },
  removeTerm(t) {
    state.flagTerms = state.flagTerms.filter((x) => x !== t);
    nav = null; focusAfter = "#flag-term";
  },
  setServings(n) {
    state.defaultServings = Number.isInteger(n) && n >= 1 && n <= MAX_PORTIONS ? n : null;
    logEvent("default_servings_set", { servings: state.defaultServings });
    nav = null;
  },
  setTheme(id) { state.theme = THEMES.some((t) => t.id === id) ? id : "system"; nav = null; },
  editName() { nameEditing = true; nav = null; focusAfter = "#profile-name"; },
  saveName() { state.name = cleanName(state.name); nameEditing = false; nav = null; focusAfter = "#name-edit"; },
  restart() {
    state.drafts[state.current] = seedDraft(state.current);
    nav = { kind: "push", keepRail: true };
    flashRail = `Restarted “${JOURNEYS.find((j) => j.id === state.current).label}”. Saved recipes and cooking history are kept.`;
  },
  railToggle() { railOpen = !railOpen; nav = null; },
  tab(id) {
    const d = draft();
    if (d.tab === id) {
      if (stack().length === 1) { nav = null; focusAfter = "h1"; setScroll(0); return; }
      d.stacks[id] = [stack()[0]]; d.stacks[id][0].scroll = 0;
      nav = { kind: "push", keepFocus: true };
      return;
    }
    leave();
    d.tab = id;
    nav = { kind: "tab" };
  },
  explore() {
    const d = draft();
    leave();
    d.tab = "home"; d.stacks.home = [d.stacks.home[0]];
    nav = { kind: "push" };
  },
  back() { const t = top(); if (t.screen === "preview" || t.screen === "swaps") logEvent("closed_" + t.screen, { recipe: recEntry()?.recipeId }); pop(); },
  open(id) { if (getRecipe(id)) push(recipeEntry(id)); },
  allRecipes() { push({ screen: "all" }); },
  clearSearch() { top().query = ""; nav = null; focusAfter = "#search"; },
  cookOriginal(id) {
    if (!getRecipe(id)) return;
    push(recipeEntry(id));
    stack().push({ screen: "cook", cookStep: null, cookJumped: false, logged: {} });
    logEvent("cook_from_home", { recipe: id });
  },
  trySwap(id, option) {
    if (!getRecipe(id)) return;
    push(recipeEntry(id));
    stack().push({ screen: "preview", option });
    logEvent("preview_from_home", { recipe: id, option });
  },
  swaps() { push({ screen: "swaps", filter: "all", ask: "" }); },
  filter(f) { top().filter = f; nav = null; },
  preview(option) {
    const e = recEntry();
    logEvent("previewed", { recipe: e.recipeId, option, portions: e.portions });
    push({ screen: "preview", option });
  },
  apply() {
    const e = recEntry();
    const recipe = getRecipe(e.recipeId);
    const c = compare(recipe, rs(e), top().option);
    if (c.check.status === "blocked") return;
    e.undo = [...(e.undo ?? []), { applied: [...e.applied], versionKey: e.versionKey }];
    e.applied = [...c.target.applied];
    e.versionKey = c.target.versionKey ?? null;
    e.note = null;
    logEvent("version_applied", { recipe: e.recipeId, option: c.option, status: c.check.status, portions: e.portions });
    popTo(stack().indexOf(e));
    e.focusKey = null;
    focusAfter = "#version-line";
  },
  undo() {
    const e = recEntry();
    const prev = e.undo?.at(-1);
    if (!prev) return;
    const recipe = getRecipe(e.recipeId);
    if (checkTarget(recipe, { portions: e.portions, ...prev }).status === "blocked") { e.note = "Can't undo at this number of servings. Change the servings first."; nav = null; return; }
    e.undo = e.undo.slice(0, -1);
    e.applied = [...prev.applied]; e.versionKey = prev.versionKey ?? null;
    e.note = null;
    logEvent("undo", { recipe: e.recipeId });
    nav = null; focusAfter = "#version-line";
  },
  step(delta) {
    const e = top(); setPortions(e, String((e.portions ?? 0) + Number(delta)));
    e.portionsInput = null; // the stepper never leaves a rejected number in the field
    nav = null;
  },
  jump(id) { nav = null; focusAfter = `#${id}`; scrollTarget = `#${id}`; },
  save() {
    const e = recEntry();
    const recipe = getRecipe(e.recipeId);
    if (checkTarget(recipe, rs(e)).status === "blocked") return;
    const res = saveFavorite(state.saved, { ...rs(e), recipeId: e.recipeId, now: new Date().toISOString(), newId: () => uid("s") });
    state.saved = res.list;
    logEvent("saved", { recipe: e.recipeId, applied: e.applied, portions: e.portions, created: res.created });
    const where = persist();
    top().note = (res.created ? "Saved. Find it under Saved." : "Already in Saved at this size.") + (where === "memory" ? " This browser isn't allowing storage, so it lasts until the tab closes." : "");
    nav = null; focusAfter = top().screen === "finish" ? "#finish-status" : "#save-status";
  },
  cook() {
    const e = recEntry();
    if (checkTarget(getRecipe(e.recipeId), rs(e)).status === "blocked") return;
    push({ screen: "cook", cookStep: null, cookJumped: false, logged: {} });
  },
  cookStep(id) { top().cookStep = id; nav = null; focusAfter = `[data-step="${id}"]`; },
  cookIngredients() { top().cookJumped = true; nav = null; scrollTarget = "#cook-ing-h"; focusAfter = "#cook-ing-h"; },
  cookReturn() {
    const c = top(); c.cookJumped = false;
    const sel = c.cookStep ? `[data-step="${c.cookStep}"]` : "#cook-method-h";
    nav = null; scrollTarget = sel; scrollCenter = !!c.cookStep; focusAfter = sel;
  },
  doneCooking() {
    const e = recEntry(); const c = top();
    const res = saveVersion(state.batches, {
      saved: c.logged ?? {}, recipeId: e.recipeId, portions: e.portions, applied: e.applied, versionKey: e.versionKey,
      cooked: true, now: new Date().toISOString(), madeFrom: e.madeFrom ?? null, newId: () => uid("b"),
    });
    state.batches = res.batches; c.logged = res.saved;
    logEvent("version_cooked", { recipe: e.recipeId, applied: e.applied, portions: e.portions, created: res.created });
    persist();
    push({ screen: "finish", historyId: res.record.id, packInput: null, packError: null, packed: false });
  },
  packStep(delta) {
    const f = top(); const b = findHistory(f.historyId);
    const cur = parseCount(f.packInput ?? String(b.containers ?? b.plannedPortions), { max: 24, noun: "containers" });
    f.packInput = String(Math.min(24, Math.max(1, (cur.ok ? cur.value : b.plannedPortions) + Number(delta))));
    f.packError = null; f.packed = false; nav = null; focusAfter = "#pack-containers";
  },
  packSave() {
    const f = top(); const b = findHistory(f.historyId);
    const p = parseCount(f.packInput ?? String(b.plannedPortions), { max: 24, noun: "containers" });
    if (!p.ok) { f.packError = p.error; nav = null; focusAfter = "#pack-containers"; return; }
    state.batches = state.batches.map((x) => (x.id === b.id ? { ...x, containers: p.value } : x));
    f.packed = true; f.packError = null;
    logEvent("packed", { batch: b.id, containers: p.value });
    persist();
    nav = null; focusAfter = "#pack-status";
  },
  finish() {
    const e = recEntry();
    e.note = "Added to your cooking history.";
    popTo(stack().indexOf(e));
    e.focusKey = null; focusAfter = "#start-cooking";
  },
  /** A saved card opens the recipe at the saved version and size. Changing it here never edits the saved one. */
  savedItem(id) {
    const f = findSaved(id);
    if (!f || !getRecipe(f.recipeId)) return;
    push(recipeEntry(f.recipeId, { portions: f.portions, applied: [...(f.applied ?? [])], versionKey: f.versionKey ?? null, fromSaved: f.id }));
    logEvent("reopened", { saved: f.id });
  },
  history() { push({ screen: "history" }); },
  historyItem(id) { push({ screen: "historyItem", id, againInput: null, againError: null, note: null }); },
  againStep(delta) {
    const t = top(); const b = findHistory(t.id);
    const cur = parseCount(t.againInput ?? String(b.plannedPortions));
    t.againInput = String(Math.min(MAX_PORTIONS, Math.max(1, (cur.ok ? cur.value : b.plannedPortions) + Number(delta))));
    t.againError = null; nav = null; focusAfter = "#again-portions";
  },
  again() {
    const t = top(); const b = findHistory(t.id);
    const recipe = getRecipe(b.recipeId);
    const p = parseCount(t.againInput ?? String(b.plannedPortions));
    if (!p.ok) { t.againError = p.error; nav = null; focusAfter = "#again-portions"; return; }
    const check = checkTarget(recipe, { portions: p.value, applied: b.applied ?? [], versionKey: b.versionKey ?? null });
    if (check.status === "blocked") { t.againError = check.reasons.join(" "); nav = null; focusAfter = "#again-portions"; return; }
    const a = againFrom({ ...b, applied: b.applied ?? [] }, p.value);
    logEvent("make_again", { from: b.id, portions: p.value });
    push(recipeEntry(b.recipeId, { portions: a.portions, applied: a.applied, versionKey: a.versionKey, madeFrom: b.sample ? null : b.id }));
  },
  saveFromHistory() {
    const t = top(); const b = findHistory(t.id);
    const res = saveFavorite(state.saved, { recipeId: b.recipeId, portions: b.plannedPortions, applied: b.applied ?? [], versionKey: b.versionKey ?? null, now: new Date().toISOString(), newId: () => uid("s") });
    state.saved = res.list; persist();
    t.note = res.created ? "Saved. Find it under Saved." : "Already in Saved at this size.";
    nav = null; focusAfter = "#history-status";
  },
  about() { push({ screen: "about", recipeId: recEntry()?.recipeId ?? null }); },
  labels() { push({ screen: "labels" }); },
  credits() { push({ screen: "credits" }); },
};

function setPortions(e, raw) {
  const recipe = getRecipe(e.recipeId);
  e.portionsInput = raw; e.note = null;
  const p = parseCount(raw, { noun: "servings" });
  if (!p.ok) { e.portionsError = p.error; return; }
  const check = checkTarget(recipe, { ...rs(e), portions: p.value });
  if (check.status === "blocked") { e.portionsError = `${check.reasons.join(" ")} Kept at ${e.portions}.`; return; }
  e.portions = p.value; e.portionsError = null; e.portionsInput = null;
}

// ------------------------------------------------------------ small parts

const icon = (name, cls = "icon") => `<img class="${cls}" src="./assets/icons/${name}.svg" alt="" aria-hidden="true">`;
const args = (a) => esc(JSON.stringify(a));
function btn(label, action, { kind = "secondary", a = [], id = "", attrs = "", ic = "" } = {}) {
  return `<button type="button" class="btn btn--${kind}${ic ? " btn--with-icon" : ""}" data-action="${action}" data-args="${args(a)}" ${id ? `id="${id}"` : ""} ${attrs}>${ic ? icon(ic) : ""}<span>${label}</span></button>`;
}
function appbar(title, { back = true, close = null, right = "" } = {}) {
  const left = back ? `<button type="button" class="btn btn--icon" data-action="back" aria-label="Back">${icon("back")}</button>` : "<span></span>";
  const end = close ? `<button type="button" class="btn btn--icon" data-action="back" aria-label="${esc(close)}">${icon("close")}</button>` : right || "<span></span>";
  return `<div class="appbar">${close ? "<span></span>" : left}<span class="appbar__title">${esc(title)}</span>${end}</div>`;
}
const status = (text, id) => (text ? `<p class="flash" ${id ? `id="${id}" tabindex="-1"` : ""} role="status">${esc(text)}</p>` : "");
const minutes = (m) => (m ? `${m} min` : null);

/** Rounded per-serving figure as number and unit, so columns can align. */
function figure(v, n) {
  if (!v || v.mid == null) return null;
  const mid = n === "kcal" ? Math.round(v.mid / 10) * 10 : Math.round(v.mid);
  return { num: String(mid), unit: n === "kcal" ? "kcal" : "g" };
}
const figText = (v, n) => { const f = figure(v, n); return f ? `≈${f.num} ${f.unit}` : "Unavailable"; };
function range(v, n) {
  if (!v || v.mid == null || v.low == null) return null;
  const r = n === "kcal" ? (x) => Math.round(x / 10) * 10 : null;
  return r ? `${r(v.low)}–${r(v.high)} kcal` : `${Math.floor(v.low)}–${Math.ceil(v.high)} g`;
}
function numRows(per, list) {
  return list.map((n) => {
    const f = figure(per[n], n);
    return `<div class="num-row"><dt>${NUTRIENT_LABEL[n]}</dt>${f ? `<dd><span class="num">≈${f.num}</span><span class="unit">${f.unit}</span></dd>` : `<dd class="num-row__na">Unavailable</dd>`}</div>`;
  }).join("");
}

/** "Includes basmati rice", or null when the estimate covers only the dish. */
function includesShort(derived) {
  if (derived.recipe.model !== "catalogue") return null;
  const serve = derived.lines.filter((l) => l.group === "serve" && !l.omitted && l.entries.length)
    .flatMap((l) => l.entries.map((e) => (e.itemId ? ITEMS[e.itemId]?.short ?? ITEMS[e.itemId]?.name.toLowerCase() : e.label.toLowerCase())));
  return serve.length ? `Includes ${serve.join(" and ")}` : null;
}

function allergenItems(derived) {
  const d = disclosures(derived);
  const items = [];
  for (const [family, via] of d.contains) items.push(`Contains ${family} (${[...via].join(", ")}).`);
  for (const lc of d.labelChecks) items.push(`Check the ${lc.ingredient} label. ${lc.text}`);
  for (const u of d.unknown) items.push(`No allergen information for ${u}. Check the label.`);
  if (d.authoredOnly) items.push("Allergen tags in this recipe aren't verified. Check packaged labels.");
  return items;
}

const GROUP = { main: "For the pot", spices: "Spices", staples: "Oil and finishing", serve: "To serve" };
function ingredientList(derived, { marks = true } = {}) {
  const groups = {};
  for (const l of derived.lines) (groups[l.group] ??= []).push(l);
  return Object.entries(groups).map(([g, lines]) => `
    ${derived.recipe.model === "catalogue" ? `<h3 class="subhead">${GROUP[g] ?? g}</h3>` : ""}
    <ul class="ingredients">${lines.map((l) => {
      if (l.omitted) return `<li class="ing ing--omitted"><span class="ing__qty">—</span><span class="ing__name">Left out${marks ? ` <span class="tag">Changed</span>` : ""}</span></li>`;
      return l.entries.map((e) => {
        const name = e.itemId ? ITEMS[e.itemId]?.name ?? e.itemId : e.label;
        const notes = [e.prep, e.state === "dry" ? "weighed uncooked" : null, l.optional ? "optional" : null,
          l.scaling === "taste" && derived.factor !== 1 ? "scaled; adjust to taste" : null,
          l.scaling === "pan" && derived.factor > 1 ? "for the pan; a wider pan may need less" : null].filter(Boolean);
        const tag = marks && l.addedBy ? `<span class="tag">Added</span>` : marks && l.changedBy.length ? `<span class="tag">Changed</span>` : "";
        return `<li class="ing"><span class="ing__qty">${esc(qty(e.qty, e.unit))}</span><span class="ing__name">${esc(name)} ${tag}${notes.length ? `<span class="ing__note">${esc(notes.join("; "))}</span>` : ""}</span></li>`;
      }).join("");
    }).join("")}</ul>`).join("");
}

/** Method text with durations set in bold so the steps can be skimmed. */
const DURATION = /\b(?:about |for |up to )?\d+(?:\.\d+)?(?: to \d+)? (?:seconds|minutes?|hours?)\b/g;
const skim = (t) => esc(t).replace(DURATION, (m) => `<strong class="strong">${m}</strong>`);

function servingsControl(e, recipe, derived) {
  const minus = `<button type="button" class="btn btn--step" data-action="step" data-args="[-1]" aria-label="One fewer serving" ${e.portions <= 1 ? "disabled" : ""}>−</button>`;
  const plus = `<button type="button" class="btn btn--step" data-action="step" data-args="[1]" aria-label="One more serving" ${e.portions >= MAX_PORTIONS ? "disabled" : ""}>+</button>`;
  const factor = Number.isInteger(derived.factor) ? String(derived.factor) : String(Number(derived.factor.toFixed(2)));
  return `<div class="servings">
    <label class="servings__label" for="portions">Servings</label>
    <div class="stepper">${minus}<input id="portions" class="stepper__input" type="text" inputmode="numeric" autocomplete="off" value="${esc(e.portionsInput ?? e.portions)}" data-input="portions" ${e.portionsError ? 'aria-invalid="true" aria-describedby="portions-error"' : ""}>${plus}</div>
    ${e.portionsError ? `<p class="error" id="portions-error" role="alert">${esc(e.portionsError)}</p>` : ""}
    <details class="disclosure servings__details">
      <summary>Serving details</summary>
      <dl class="facts">
        <div><dt>Original recipe</dt><dd>Makes ${recipe.servings}</dd></div>
        <div><dt>Quantities</dt><dd>${derived.factor === 1 ? "As written" : `× ${factor}`}</dd></div>
        ${recipe.servingDef ? `<div><dt>${e.portions === recipe.servings ? "One serving" : `One serving at ${recipe.servings}`}</dt><dd>${esc(recipe.servingDef.replace(/^1 of \d+: /, "").replace(/^./, (c) => c.toUpperCase()))}</dd></div>` : ""}
      </dl>
    </details>
  </div>`;
}

// ------------------------------------------------------------ flags (Profile: ingredients to flag)
// Flags only point at tags in the data. Nothing here says a dish is safe.

const flagNames = (hits) => listText(hits.map((h) => h.label));
const flagging = () => state.flags.length > 0 || state.flagTerms.length > 0;
/** Flagged families and typed ingredients a derived version lists. */
const hitsIn = (derived) => (flagging() ? flaggedIn(derived, state.flags, state.flagTerms) : []);
/** Flagged families a version of a recipe lists. */
const recipeFlags = (recipe, st) => (flagging() ? hitsIn(derive(recipe, st)) : []);
/** Flags a change adds that the current version doesn't already list. */
function addedFlags(c) {
  if (!flagging()) return [];
  const had = new Set(hitsIn(c.before).map((h) => h.key));
  return hitsIn(c.after).filter((h) => !had.has(h.key));
}
const rowFlags = (r) => addedFlags(r.compare);
/** Flagged rows go last; order is otherwise kept. */
const flaggedLast = (rows) => [...rows.filter((r) => !rowFlags(r).length), ...rows.filter((r) => rowFlags(r).length)];
/** Small card marker: "Contains dairy". */
function cardFlag(recipe, st) {
  const hits = recipeFlags(recipe, st);
  return hits.length ? `<span class="flag">Contains ${esc(flagNames(hits))}</span>` : "";
}
/** Recipe and cook screens: what this version lists from the flagged families, always with "check the label". */
function flagCallout(derived) {
  if (!flagging()) return "";
  const hits = hitsIn(derived);
  if (!hits.length) return `<p class="note" id="flag-note">None of the ingredients you flag are listed in this recipe. Packaged ingredients can still contain them, so check the label.</p>`;
  return `<p class="callout callout--allergen" id="flag-note"><span class="strong">Contains ${esc(flagNames(hits))}, which you flag</span> (${esc(listText(hits.flatMap((h) => h.via)))}). Check the label on everything you use.</p>`;
}

// ------------------------------------------------------------ goals (Profile: what you're cooking for)

/** Goals a change meets, with its estimated effect for each. */
function goalHits(c) {
  return goalsOn().map((g) => {
    if (g.minutes) {
      const dm = (c.after.minutes ?? 0) - (c.before.minutes ?? 0);
      return c.after.minutes != null && c.before.minutes != null && dm < 0 ? { g, text: `${-dm} min quicker` } : null;
    }
    const d = gainOf(c, g.n);
    if (d == null || d * g.dir < g.min) return null;
    return { g, text: `about ${Math.round(Math.abs(d))} ${g.unit} ${g.dir > 0 ? "more" : "less"}${g.n === "kcal" ? "" : ` ${g.n}`}` };
  }).filter(Boolean);
}
/** Rows that meet at least one goal come first: most goals met, then authored order. */
function rankGoals(rows) {
  if (!state.goals.length) return { matches: [], others: rows };
  const scored = rows.map((r, i) => ({ r, i, n: r.status === "blocked" ? 0 : goalHits(r.compare).length }));
  const matches = scored.filter((x) => x.n > 0).sort((a, b) => b.n - a.n || a.i - b.i).map((x) => x.r);
  return { matches, others: rows.filter((r) => !matches.includes(r)) };
}
/** The one change shown beside a dish: with goals, the best match; without, the editorial lead. */
function bestSwap(recipe, cur) {
  if (!state.goals.length) return opportunity(recipe, cur, null);
  if (cur.applied.length || cur.versionKey) return null;
  const { singles } = swapRows(recipe, cur, focusNutrient());
  return rankGoals(singles.filter((r) => r.status === "supported")).matches[0] ?? null;
}
/** Ingredient names across the published recipes, for the flag suggestions. */
let ingredientNames = null;
function getRecipes() {
  ingredientNames ??= [...new Set(PUBLISHED.flatMap((r) => (r.raw.ingredients ?? []).map((i) => (ITEMS[i.item]?.short ?? ITEMS[i.item]?.name ?? "").toLowerCase())).filter(Boolean))].sort();
  return ingredientNames;
}
const goalText = () => listText(goalsOn().map((g) => g.label.toLowerCase()));

/** The ingredient a change is about, for its circle: the item it adds, swaps in or leaves out. */
function swapIngredient(recipe, option, fallback) {
  const s = option.kind === "bundle" ? getSwap(getBundle(option.id)?.swaps?.[0]) : option.kind === "swap" || option.kind === "remove" ? getSwap(option.id) : null;
  const slotItem = (slot) => recipe.raw.ingredients?.find((i) => i.slot === slot)?.item ?? null;
  const item = s ? s.add?.[0]?.item ?? s.replace?.with?.[0]?.item ?? (s.omit ? slotItem(s.omit) : null) ?? (s.adjust?.[0]?.slot ? slotItem(s.adjust[0].slot) : null) : null;
  return { id: item, name: item ? ITEMS[item]?.short ?? ITEMS[item]?.name ?? item : fallback };
}

/** A full-width swap row: the change, one outcome, a practical cost. The row previews. */
function swapRow(r, { match = false, prefix = "row" } = {}) {
  const id = `${prefix}-${JSON.stringify(r.option).replace(/[^a-z0-9]/gi, "")}`;
  const flags = rowFlags(r);
  const flagKeys = new Set(flags.map((f) => f.label));
  const cost = [...r.cost, ...r.adds.filter((a) => !flagKeys.has(a)).map((a) => `adds ${a}`)].map(upperFirst);
  const st = r.status === "blocked" ? `Not available: ${r.reasons.join(" ")}` : r.status === "untested" ? "Untested with your current changes" : null;
  const ing = swapIngredient(r.compare.before.recipe, r.option, r.title);
  return `<li><button type="button" class="swap-row${flags.length ? " is-flagged" : ""}" data-action="preview" data-args="${args([r.option])}" aria-label="${esc(r.aria)}" aria-describedby="${id}">
    ${ingredientAvatar(ing.id, ing.name)}
    <span class="swap-row__text" id="${id}">
      ${flags.length ? `<span class="swap-row__flag flag">Adds ${esc(flagNames(flags))}, which you flag. Check the label.</span>` : ""}
      <span class="swap-row__title">${esc(r.title)}</span>
      ${r.detail ? `<span class="swap-row__detail">${esc(r.detail)}</span>` : ""}
      ${r.outcome ? `<span class="swap-row__outcome">${esc(r.outcome)}</span>` : ""}
      ${cost.length ? `<span class="swap-row__cost">${esc(cost.join(" · "))}</span>` : ""}
      ${match && goalHits(r.compare).length ? `<span class="swap-row__match">Meets your goal${goalHits(r.compare).length > 1 ? "s" : ""}: ${esc(listText(goalHits(r.compare).map((h) => h.g.label.toLowerCase())))}</span>` : ""}
      ${r.replaces.length ? `<span class="swap-row__state">Replaces: ${esc(r.replaces.join(", "))}</span>` : ""}
      ${st ? `<span class="swap-row__state">${esc(st)}</span>` : ""}
    </span>
    ${icon("next", "icon swap-row__go")}
  </button></li>`;
}

// ------------------------------------------------------------ Home

const FAMILIAR = ["chana-palak", "paneer-butter-masala", "pav-bhaji", "aloo-paratha", "punjabi-kadhi", "goat-curry"];

function recipeMeta(r) {
  return [minutes(r.minutes), `serves ${r.servings}`].filter(Boolean).join(" · ");
}
const original = (r) => ({ portions: openPortions(r), applied: [], versionKey: null });
function recipeRow(r) {
  const p = dishPhoto(r.id);
  return `<li><button type="button" class="row${p ? " row--thumb" : ""}" data-action="open" data-args="${args([r.id])}">
    <span class="row__text"><span class="row__title">${esc(r.title)}</span><span class="row__sub">${esc(r.subtitle)}</span><span class="row__meta">${esc(recipeMeta(r))}</span>${cardFlag(r, original(r))}</span>
    ${p ? `<span class="row__thumb">${photo({ ...p, alt: "" }, { sizes: "72px" })}</span>` : ""}
  </button></li>`;
}

/** A swap's headline figures: the nutrient that matters most here, and the time change. */
function swapParts(row) {
  const c = row.compare;
  const hit = goalHits(c).find((h) => h.g.n);
  const n = hit?.g.n ?? (["protein", "fiber"].filter((k) => row.gain[k] != null && Math.abs(row.gain[k]) >= 0.5).sort((a, b) => Math.abs(row.gain[b]) - Math.abs(row.gain[a]))[0] ?? null);
  const g = n ? gainOf(c, n) : null;
  const dm = (c.after.minutes ?? 0) - (c.before.minutes ?? 0);
  const v = g == null ? null : n === "kcal" ? Math.round(Math.abs(g) / 10) * 10 : Math.round(Math.abs(g));
  return [
    v ? `${g >= 0 ? "+" : "−"}${v} ${n === "kcal" ? "kcal" : `g ${n}`}` : null,
    dm ? `${dm > 0 ? "+" : "−"}${Math.abs(dm)} min` : null,
  ].filter(Boolean);
}

/** Swaps worth trying on Home: one card per dish, the featured dish first. Every figure comes from compare(). */
function homeSwaps() {
  const ids = [FEATURE.recipeId, ...PUBLISHED.map((r) => r.id).filter((id) => id !== FEATURE.recipeId)];
  const out = [];
  for (const id of ids) {
    const recipe = getRecipe(id);
    if (!recipe || !isPublished(recipe) || !dishPhoto(id)) continue;
    const cur = original(recipe);
    const row = id === FEATURE.recipeId && !state.goals.length
      ? rowFor(recipe, cur, { kind: "swap", id: FEATURE.swapId }, focusNutrient())
      : bestSwap(recipe, cur);
    if (!row || row.status === "blocked") continue;
    const parts = swapParts(row);
    if (!parts.length) continue;
    out.push({ recipe, row, parts });
    if (out.length === 5) break;
  }
  return out;
}

function tryCard({ recipe, row, parts }, i) {
  const c = row.compare;
  const ing = swapIngredient(recipe, row.option, row.title);
  const flags = addedFlags(c);
  return `<li class="try-card">
    <button type="button" class="try-card__dish" data-action="open" data-args="${args([recipe.id])}">
      <span class="arch try-card__media">${photo({ ...dishPhoto(recipe.id), alt: "" }, { eager: i === 0, sizes: "(max-width: 420px) 80vw, 320px" })}</span>
      <span class="try-card__name">${esc(recipe.title)}</span>
    </button>
    <p class="try-card__swap">${ingredientAvatar(ing.id, ing.name, { size: "sm" })}<span>${esc(proposedName(c))}</span></p>
    <p class="pills" aria-label="Per serving, illustrative">${parts.map((x) => `<span class="pill">${esc(x)}</span>`).join("")}</p>
    ${flags.length ? `<p class="flag">Adds ${esc(flagNames(flags))}, which you flag. Check the label.</p>` : ""}
    <div class="try-card__actions">
      ${btn("Try a swap", "trySwap", { kind: "primary", a: [recipe.id, row.option], ic: "swap" })}
      ${btn("Cook original", "cookOriginal", { kind: "secondary", a: [recipe.id] })}
    </div>
  </li>`;
}

function homeCarousel() {
  const cards = homeSwaps();
  if (!cards.length) return "";
  return `<section class="section" aria-labelledby="try-h">
    <div class="block__head"><h2 class="h2" id="try-h">${state.goals.length ? "Swaps for your goals" : "Swaps worth trying"}</h2><span class="block__aside">${cards.length} dishes</span></div>
    <ul class="carousel" aria-labelledby="try-h">${cards.map(tryCard).join("")}</ul>
    <p class="feature__fine">Per serving, illustrative estimates. Time is for the whole recipe.</p>
  </section>`;
}

// ------------------------------------------------------------ Intro (onboarding)

const ONBOARDING = [
  { id: "welcome", title: "Your favourite Indian dishes, your way",
    copy: "Home-style recipes scaled to your table, with swaps that fit how you eat.", cta: "Get started" },
  { id: "swap", title: "See what a swap changes before you cook",
    copy: "Protein, fiber and time, side by side. Nothing changes until you apply it, and the original is always there." },
  { id: "goals", title: "What are you cooking for?", copy: "Pick any. Swaps that help come first." },
  { id: "name", title: "What should we call you?", copy: "Optional. It stays on this device.", cta: "Show my swaps" },
];

/** Selectable chip: a toggle button with a check when on. */
const chip = (label, action, arg, on) => `<button type="button" class="chip" data-action="${action}" data-args="${args([arg])}" aria-pressed="${on}">${on ? icon("check", "icon chip__check") : ""}${esc(label)}</button>`;
const goalChips = () => GOALS.map((g) => chip(g.label, "toggleGoal", g.id, state.goals.includes(g.id))).join("");
const flagChips = () => ALLERGEN_FAMILIES.map((f) => chip(upperFirst(f.label), "toggleFlag", f.key, state.flags.includes(f.key))).join("");

/** How a swap works, drawn from the real featured swap: dish + ingredient = the figures. */
function swapDemo() {
  const recipe = getRecipe(FEATURE.recipeId);
  const row = rowFor(recipe, original(recipe), { kind: "swap", id: FEATURE.swapId }, null);
  const ing = swapIngredient(recipe, row.option, row.title);
  return `<div class="swap-demo" role="img" aria-label="${esc(`${recipe.title} with ${ing.name}: ${swapParts(row).join(", ")} per serving`)}">
    <span class="swap-demo__item"><span class="swap-demo__circle">${photo({ ...dishPhoto(recipe.id), alt: "" }, { sizes: "120px", eager: true })}</span><span>${esc(recipe.title)}</span></span>
    <span class="swap-demo__op" aria-hidden="true">+</span>
    <span class="swap-demo__item">${ingredientAvatar(ing.id, ing.name).replace('class="avatar"', 'class="avatar swap-demo__circle"')}<span>${esc(upperFirst(ing.name))}</span></span>
  </div>
  <p class="pills pills--center">${swapParts(row).map((x) => `<span class="pill pill--strong">${esc(x)}</span>`).join("")}<span class="pill">per serving</span></p>`;
}

function screenOnboard() {
  const i = Math.min(ONBOARDING.length - 1, Math.max(0, onboardStep ?? 0));
  const s = ONBOARDING[i];
  const last = i === ONBOARDING.length - 1;
  const progress = `<div class="onboard__progress" role="progressbar" aria-label="Intro" aria-valuemin="1" aria-valuemax="${ONBOARDING.length}" aria-valuenow="${i + 1}" aria-valuetext="Step ${i + 1} of ${ONBOARDING.length}">${ONBOARDING.map((_, k) => `<span class="${k <= i ? "is-on" : ""}"></span>`).join("")}</div>`;
  const top = `<div class="onboard__top">
      ${i > 0 ? `<button type="button" class="btn btn--icon" data-action="onboardBack" data-args="[]" aria-label="Back">${icon("back")}</button>` : "<span></span>"}
      ${progress}
      ${last ? "<span></span>" : btn("Skip", "onboardDone", { kind: "link", a: ["skipped"] })}
    </div>`;
  let media = "";
  let body = "";
  if (s.id === "welcome") media = `<figure class="onboard__media">${photo({ file: "thali-no-bg-01", ext: "webp", alt: "A steel thali with curries, roti, rice and raita" }, { eager: true, sizes: "(max-width: 420px) 80vw, 320px" })}</figure>`;
  if (s.id === "swap") media = `<div class="onboard__demo">${swapDemo()}</div>`;
  if (s.id === "goals") body = `<div class="chips chips--wrap" role="group" aria-label="Goals">${goalChips()}</div>
      <h2 class="h2 onboard__sub" id="avoid-h">Anything you avoid?</h2>
      <div class="chips chips--wrap" role="group" aria-labelledby="avoid-h">${flagChips()}</div>
      <p class="note">We mark recipes and swaps that list them. Always check the label.</p>`;
  if (s.id === "name") {
    media = `<div class="onboard__stack" aria-hidden="true">${["paneer-butter-masala", "chana-masala", "pav-bhaji"].map((id) => `<span>${photo({ ...dishPhoto(id), alt: "" }, { sizes: "120px", eager: true })}</span>`).join("")}</div>`;
    body = `<label class="visually-hidden" for="onboard-name">Your name</label>
      <input id="onboard-name" class="field" type="text" autocomplete="given-name" maxlength="24" placeholder="Your name" value="${esc(state.name)}" data-input="name">`;
  }
  const cta = last
    ? `<button type="button" class="btn btn--primary btn--hero btn--with-icon" data-action="onboardDone" data-args='["done"]'><span>${esc(s.cta)}</span>${icon("next")}</button>`
    : btn(s.cta ?? "Next", "onboardNext", { kind: "primary" });
  return `<div class="onboard onboard--${s.id}">
    ${top}
    ${media}
    <div class="onboard__text">
      <h1 class="h1" tabindex="-1">${esc(s.title)}</h1>
      <p class="onboard__copy">${esc(s.copy)}</p>
      ${body}
    </div>
    <div class="onboard__cta">${cta}</div>
  </div>`;
}

function screenHome(e) {
  const q = e.query ?? "";
  const results = q.trim() ? searchRecipes(q) : null;
  const familiar = FAMILIAR.map(getRecipe).filter((r) => isPublished(r) && dishPhoto(r.id));
  return `<div class="screen screen--root">
    ${state.name ? `<p class="greeting">Hi, ${esc(state.name)}</p>` : ""}
    <h1 class="h1" tabindex="-1">What do you feel like cooking?</h1>
    <div class="search" role="search">
      <div class="search__field">${icon("search")}<input id="search" type="search" autocomplete="off" placeholder="Chana, dal, paneer…" value="${esc(q)}" data-input="search" aria-label="Search dishes" aria-describedby="search-count"></div>
    </div>
    ${results ? `<section aria-labelledby="results-h" class="section">
        <h2 class="h2" id="results-h"><span id="search-count" aria-live="polite">${results.length ? plural(results.length, "dish", "dishes") : "No dishes found"}</span></h2>
        ${results.length ? `<ul class="rows">${results.map(recipeRow).join("")}</ul>`
          : `<p class="body">Nothing matches “${esc(q.trim())}”. Try a dish name or an ingredient, like chana or paneer.</p>
             <div class="actions actions--row">${btn("Clear search", "clearSearch")}${btn(`See all ${PUBLISHED.length} recipes`, "allRecipes", { kind: "quiet" })}</div>`}
      </section>`
      : `${homeCarousel()}
      <section aria-labelledby="familiar-h" class="section">
        <h2 class="h2" id="familiar-h">Familiar dishes</h2>
        <ul class="shelf">${familiar.map((r) => `<li><button type="button" class="tile" data-action="open" data-args="${args([r.id])}">
          <span class="card-img">${photo({ ...dishPhoto(r.id), alt: "" }, { sizes: "148px" })}</span>
          <span class="tile__name">${esc(r.title)}</span><span class="row__meta">${esc(minutes(r.minutes) ?? "")}</span>${cardFlag(r, original(r))}
        </button></li>`).join("")}</ul>
        <button type="button" class="row row--more" data-action="allRecipes" data-args="[]"><span class="row__text"><span class="row__title">All recipes</span><span class="row__meta">${PUBLISHED.length} dishes</span></span>${icon("next")}</button>
        <span id="search-count" hidden></span>
      </section>`}
  </div>`;
}

function screenAll() {
  return `${appbar("All recipes")}
  <div class="screen">
    <h1 class="h1" tabindex="-1">All recipes</h1>
    <p class="meta">${plural(PUBLISHED.length, "dish", "dishes")}. Each one can be cooked as written.</p>
    <ul class="rows">${PUBLISHED.map(recipeRow).join("")}</ul>
  </div>`;
}

// ------------------------------------------------------------ Recipe

function screenRecipe(e) {
  const recipe = getRecipe(e.recipeId);
  const cur = rs(e);
  const derived = derive(recipe, cur);
  const pot = potNutrition(derived);
  const per = perShare(pot, e.portions);
  const check = checkTarget(recipe, cur);
  const blocked = check.status === "blocked";
  const isOriginal = !cur.applied.length && !cur.versionKey;
  const goals = goalsOn();
  const opp = isOriginal ? bestSwap(recipe, cur) : null;
  const p = dishPhoto(recipe.id);
  const includes = includesShort(derived);
  const saved = findFavorite(state.saved, { recipeId: recipe.id, ...cur });
  const fromSaved = e.fromSaved ? findSaved(e.fromSaved) : null;
  const sameVersion = fromSaved && JSON.stringify([...(fromSaved.applied ?? [])].sort()) === JSON.stringify([...cur.applied].sort()) && (fromSaved.versionKey ?? null) === cur.versionKey;
  const allergens = allergenItems(derived);
  const noun = pot.kind === "fixture";
  const missing = ["protein", "fiber", "kcal", "carbs", "fat"].filter((n) => per[n].mid == null);
  const rangeRows = ["protein", "fiber", "kcal", "fat"].map((n) => range(per[n], n) ? `${NUTRIENT_LABEL[n]} ${range(per[n], n)}` : null).filter(Boolean);
  const saveBtn = btn(saved ? "Saved" : "Save recipe", "save", { kind: "secondary", ic: saved ? "bookmark-filled" : "bookmark", attrs: `${blocked ? "disabled" : ""} ${saved ? 'aria-describedby="saved-hint"' : ""}` });
  const cookBtn = (wide) => btn("Start cooking", "cook", { kind: "primary", id: "start-cooking", ic: "pot", attrs: `${blocked ? "disabled" : ""} ${wide ? 'data-wide="1"' : ""}` });
  const exploreBtn = btn("Explore swaps", "swaps", { kind: "secondary", ic: "swap", id: "explore-swaps" });
  const undoBtn = e.undo?.length ? `<button type="button" class="btn btn--quiet btn--with-icon btn--inline" data-action="undo" data-args="[]">${icon("undo")}<span>Undo</span></button>` : "";
  return `${appbar(e.fromSaved ? "Saved version" : "Recipe")}
  ${p ? `<figure class="hero"><span class="arch">${photo(p, { eager: true, sizes: "(max-width: 420px) 90vw, 340px" })}</span>${isOriginal ? "" : `<figcaption class="hero__cap">Photo shows the original dish</figcaption>`}</figure>` : ""}
  <div class="screen">
    <h1 class="h1" tabindex="-1">${esc(recipe.title)}</h1>
    <p class="version-line" id="version-line" tabindex="-1">
      <span class="strong">${esc(derived.label)}</span>${minutes(derived.minutes) ? ` <span class="dot">·</span> ${icon("clock", "icon icon--inline")}${esc(minutes(derived.minutes))}` : ""}
      ${check.status === "untested" ? ` <span class="tag">Untested combination</span>` : ""}
      ${undoBtn}
    </p>
    ${fromSaved ? `<p class="note" id="saved-from">${fromSaved.portions === e.portions && sameVersion ? `In Saved since ${esc(date(fromSaved.savedAt))}.` : `Opened from Saved (${plural(fromSaved.portions, "serving")}). Changes here don't edit it; save to keep this as a new version.`}</p>` : ""}
    ${check.status === "untested" ? `<p class="note">Not written to be used together: ${esc(check.untested.map(lowerFirst).join("; "))}.</p>` : ""}
    ${blocked ? `<p class="warn" role="alert">${esc(check.reasons.join(" "))}</p>` : ""}
    ${flagCallout(derived)}
    ${servingsControl(e, recipe, derived)}

    <section class="decide" aria-label="Choose a version">
      ${opp ? `<ul class="swap-list swap-list--one">${swapRow(opp, { match: goals.length > 0, prefix: "opp" })}</ul>` : ""}
      ${isOriginal && goals.length && !opp ? `<p class="note">No swap here clearly helps with ${esc(goalText())}. The original and every swap stay available.</p>` : ""}
      ${isOriginal
        ? `${exploreBtn}<div class="pair">${cookBtn(false)}${saveBtn}</div>`
        : `${cookBtn(true)}<div class="pair">${saveBtn}${exploreBtn}</div>`}
      ${saved ? `<p class="note" id="saved-hint">This version at ${plural(e.portions, "serving")} is in Saved.</p>` : ""}
      ${status(e.note, "save-status")}
      <div class="jumps" role="group" aria-label="Jump to">${btn("Ingredients", "jump", { kind: "link", a: ["ing-h"] })}${btn("Method", "jump", { kind: "link", a: ["method-h"] })}</div>
    </section>

    <section class="block" aria-labelledby="nut-h">
      <div class="block__head"><h2 class="h2" id="nut-h">Estimated per serving</h2>${includes ? `<span class="block__aside">${esc(includes)}</span>` : ""}</div>
      <dl class="nums">${numRows(per, ["protein", "fiber", "kcal"])}</dl>
      <details class="disclosure"><summary>Carbs and fat</summary><dl class="nums">${numRows(per, ["carbs", "fat"])}</dl></details>
      <p class="note"><span class="tag">Illustrative</span> Not measured. Use it to compare versions, not to track intake.</p>
      <details class="disclosure" id="estimate-details">
        <summary>Estimate details</summary>
        <dl class="facts facts--stack">
          <div><dt>Foods included</dt><dd>${esc(includes ? `${recipe.title}, ${lowerFirst(includes).replace(/^includes /, "with ")}${derived.lines.some((l) => l.group === "serve" && l.entries.some((x) => x.state === "dry")) ? " (weighed uncooked)" : ""}` : `${recipe.title} only${recipe.model === "authored" ? ". The recipe doesn't say whether rice or roti is included." : ""}`)}</dd></div>
          <div><dt>Serving basis</dt><dd>${esc(`1 of ${e.portions} equal servings from the whole pot${recipe.servingDef && e.portions === recipe.servings ? `: ${recipe.servingDef.replace(/^1 of \d+: /, "")}` : ""}.`)}</dd></div>
          <div><dt>Source and uncertainty</dt><dd>${noun
            ? `Typical values per 100 g for each ingredient, rounded and not checked against a nutrition database. Each figure could be about 15% higher or lower${rangeRows.length ? `: ${esc(rangeRows.join(", "))}` : ""}.`
            : "A per-serving estimate written with the recipe. Not measured, and no range was recorded."}${missing.length ? ` ${esc(upperFirst(listText(missing.map((n) => NUTRIENT_LABEL[n].toLowerCase()))))} ${missing.length === 1 ? "is" : "are"} unavailable${noun && pot.nutrients[missing[0]].missing.length ? `: no value is recorded for ${esc(listText(pot.nutrients[missing[0]].missing.slice(0, 2).map((x) => x.toLowerCase())))}` : ""}.` : ""}</dd></div>
        </dl>
        ${btn("More about these estimates", "about", { kind: "link", ic: "info" })}
      </details>
    </section>

    ${allergens.length ? `<section class="block" aria-labelledby="disc-h"><h2 class="h2" id="disc-h">Ingredients to know about</h2><ul class="plain">${allergens.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section>` : ""}

    <section class="block" aria-labelledby="ing-h">
      <h2 class="h2 jump-target" id="ing-h" tabindex="-1">Ingredients for ${plural(e.portions, "serving")}</h2>
      ${ingredientList(derived)}
    </section>
    <section class="block" aria-labelledby="method-h">
      <h2 class="h2 jump-target" id="method-h" tabindex="-1">Method</h2>
      <ol class="method">${derived.steps.map((s) => `<li>${skim(s.text)}${s.added || s.changedBy.length ? ` <span class="tag">${s.added ? "New step" : "Changed"}</span>` : ""}</li>`).join("")}</ol>
      <p class="note">${isOriginal ? "As written. Not kitchen-tested yet." : "Suggested changes. Not kitchen-tested yet."}</p>
      <div class="actions">${cookBtn(true).replace('id="start-cooking"', 'id="start-cooking-end"')}</div>
    </section>
  </div>`;
}

// ------------------------------------------------------------ Explore swaps

const FILTERS = [
  { id: "all", label: "All" },
  { id: "protein", label: "More protein" },
  { id: "fiber", label: "More fiber" },
  { id: "missing", label: "Missing an ingredient" },
  { id: "dietary", label: "Dietary" },
];

function screenSwaps(t) {
  const e = recEntry();
  const recipe = getRecipe(e.recipeId);
  const cur = rs(e);
  const goals = goalsOn();
  const { singles, bundles, inUse } = swapRows(recipe, cur, focusNutrient());
  const all = [...singles, ...bundles];
  const avail = FILTERS.filter((f) => f.id === "all" || all.some((r) => r.reasonsFor.includes(f.id)));
  const filter = avail.some((f) => f.id === t.filter) ? t.filter : "all";
  const keep = (r) => filter === "all" || r.reasonsFor.includes(filter);
  const r0 = rankGoals(singles.filter(keep));
  const ranked = { matches: flaggedLast(r0.matches), others: flaggedLast(r0.others) };
  const bundleRows = flaggedLast(bundles.filter(keep));
  const ask = t.ask ? ingredientAnswer(recipe, cur, t.ask) : null;
  const label = versionLabel(recipe, cur);
  return `${appbar("Explore swaps", { close: "Close swaps, keep the current recipe" })}
  <div class="screen">
    <h1 class="h1" tabindex="-1">Swaps for ${esc(lowerFirst(recipe.title))}</h1>
    <p class="meta">Now: ${esc(label)} · ${plural(e.portions, "serving")}. A row previews the change. Nothing changes until you apply it.</p>
    ${avail.length > 2 ? `<div class="chips" role="group" aria-label="Filter swaps">${avail.map((f) => `<button type="button" class="chip" data-action="filter" data-args="${args([f.id])}" aria-pressed="${f.id === filter}">${f.id === filter ? icon("check", "icon chip__check") : ""}${esc(f.label)}</button>`).join("")}</div>` : ""}

    ${inUse.length ? `<section class="section" aria-labelledby="inuse-h"><h2 class="h2" id="inuse-h">In this version</h2>
      <ul class="swap-list">${inUse.map((u) => { const ing = u.id === "version" ? { id: null, name: u.name } : swapIngredient(recipe, { kind: "remove", id: u.id }, u.name); return `<li><button type="button" class="swap-row" data-action="preview" data-args="${args([u.id === "version" ? { kind: "version", id: "original" } : { kind: "remove", id: u.id }])}" aria-label="${esc(u.aria)}">
        ${ingredientAvatar(ing.id, ing.name)}<span class="swap-row__text"><span class="swap-row__title">${esc(u.name)}</span><span class="swap-row__cost">Preview removing it</span></span>${icon("next", "icon swap-row__go")}</button></li>`; }).join("")}</ul></section>` : ""}

    ${flagging() ? `<p class="note">Swaps that add something you flag are marked and listed last. Check the label either way.</p>` : ""}
    ${goals.length ? `<section class="section" aria-labelledby="focus-h"><h2 class="h2" id="focus-h">Meets your goals</h2>
      ${ranked.matches.length ? `<ul class="swap-list">${ranked.matches.map((r) => swapRow(r, { match: true })).join("")}</ul>`
        : `<p class="note">No swap here clearly helps with ${esc(goalText())}${filter !== "all" ? " under this filter" : ""}. Every other swap is below.</p>`}</section>` : ""}

    ${ranked.others.length ? `<section class="section" aria-labelledby="singles-h"><h2 class="h2" id="singles-h">${goals.length ? "Other swaps" : "Swaps"}</h2>
      <ul class="swap-list">${ranked.others.map((r) => swapRow(r)).join("")}</ul></section>` : ""}

    ${bundleRows.length ? `<section class="section" aria-labelledby="bundles-h"><h2 class="h2" id="bundles-h">Combinations</h2>
      <p class="note">Written to be used together.${cur.applied.length ? " Choosing one replaces the changes it doesn't include." : ""}</p>
      <ul class="swap-list">${bundleRows.map((r) => swapRow(r)).join("")}</ul></section>` : ""}

    ${!singles.length && !bundles.length ? `<p class="body">No swaps are written for this dish yet. It's ready to cook as written.</p>` : ""}

    ${recipe.model === "catalogue" ? `<section class="section" aria-labelledby="ask-h"><h2 class="h2" id="ask-h">Replace a specific ingredient</h2>
      <label class="label label--quiet" for="ask">Ingredient</label>
      <select id="ask" class="select" data-change="ask">
        <option value="">Choose an ingredient</option>
        ${recipe.raw.ingredients.map((i) => `<option value="${esc(i.slot)}" ${t.ask === i.slot ? "selected" : ""}>${esc(ITEMS[i.item]?.name ?? i.item)}</option>`).join("")}
      </select>
      ${ask ? `<div class="answer" aria-live="polite">
        ${ask.rows.length ? `<ul class="swap-list">${flaggedLast(ask.rows).map((r) => swapRow(r, { prefix: "ask" })).join("")}</ul>` : ""}
        ${ask.notes.map((n) => `<p class="body">${n.label ? `<span class="strong">${esc(n.label)}:</span> ` : ""}${esc(n.text)}${n.link ? ` ${btn(esc(n.link.label), "open", { kind: "link", a: [n.link.id] })}` : ""}</p>`).join("")}
        ${!ask.rows.length && !ask.notes.length ? `<p class="body">No suggested swap for ${esc(ask.name)} yet.</p>` : ""}
      </div>` : ""}
    </section>` : ""}

    <p class="note section">Swaps are written for this dish and haven't been kitchen-tested yet. Nutrition figures are illustrative estimates.</p>
  </div>`;
}

// ------------------------------------------------------------ Preview

/**
 * The change as pictures: the dish plus what's added, or the ingredient it replaces and
 * its replacement. Decorative; the heading below says the same in words.
 */
function changeVisual(recipe, c) {
  const s = c.option.kind === "bundle" ? getSwap(c.bundle?.swaps?.[0]) : c.option.kind === "swap" || c.option.kind === "remove" ? getSwap(c.option.id) : null;
  const dish = dishPhoto(recipe.id);
  const circle = (inner, label) => `<span class="cv__item">${inner}<span class="cv__label">${esc(label)}</span></span>`;
  const dishCircle = dish ? circle(`<span class="cv__dish">${photo({ ...dish, alt: "" }, { sizes: "64px" })}</span>`, recipe.title) : "";
  const ingCircle = (id) => circle(ingredientAvatar(id, ITEMS[id]?.name ?? id), upperFirst(ITEMS[id]?.short ?? ITEMS[id]?.name ?? id));
  const slotItem = (slot) => recipe.raw.ingredients?.find((i) => i.slot === slot)?.item ?? null;
  let parts = null;
  if (s?.replace && slotItem(s.replace.slot) && s.replace.with?.[0]) parts = [ingCircle(slotItem(s.replace.slot)), "→", ingCircle(s.replace.with[0].item)];
  else if (s?.add?.[0] && c.option.kind !== "remove") parts = [dishCircle, "+", ingCircle(s.add[0].item)];
  else if (s?.omit && slotItem(s.omit)) parts = [dishCircle, "−", ingCircle(slotItem(s.omit))];
  if (!parts || !parts[0]) return "";
  return `<div class="cv" aria-hidden="true">${parts.map((x) => (x.length === 1 ? `<span class="cv__op">${x}</span>` : x)).join("")}</div>`;
}

function bars(n, a, b, nameA, nameB) {
  const max = Math.max(a?.mid ?? 0, b?.mid ?? 0) || 1;
  const row = (label, v, cls) => `<div class="bar">
    <span class="bar__label">${esc(label)}</span>
    <span class="bar__track" aria-hidden="true"><span class="bar__fill ${cls}" style="width:${v?.mid == null ? 0 : ((v.mid / max) * 100).toFixed(1)}%"></span></span>
    <span class="bar__value">${esc(figText(v, n))}</span>
  </div>`;
  return `<div class="bars">${row(nameA, a, "bar__fill--a")}${row(nameB, b, "bar__fill--b")}</div>`;
}

function screenPreview(t) {
  const e = recEntry();
  const recipe = getRecipe(e.recipeId);
  const cur = rs(e);
  const focus = focusNutrient();
  const row = rowFor(recipe, cur, t.option, focus);
  const goalN = goalsOn().map((g) => g.n).filter(Boolean).find((n) => gainOf(row.compare, n) != null && Math.abs(gainOf(row.compare, n)) >= 0.5);
  const c = row.compare;
  const blocked = c.check.status === "blocked";
  const nameA = versionLabel(recipe, cur) === "Original" ? "Original" : "Current";
  const nameB = proposedName(c);
  const lead = goalN
    ?? ["protein", "fiber"].filter((n) => gainOf(c, n) != null).sort((x, y) => Math.abs(gainOf(c, y)) - Math.abs(gainOf(c, x)))[0] ?? "protein";
  const others = ["protein", "fiber", "kcal", "carbs", "fat"].filter((n) => n !== lead);
  const dm = (c.after.minutes ?? 0) - (c.before.minutes ?? 0);
  const disc = c.disclosure;
  const allergy = [
    ...disc.introduced.map((x) => `Adds ${x.family} (${x.via.join(", ")})${state.flags.some((k) => ALLERGEN_FAMILIES.find((f) => f.key === k)?.label === x.family) ? ", which you flag. Check the label" : ""}`),
    ...addedFlags(c).filter((h) => h.key.startsWith("term:")).map((h) => `Adds ${h.label}, which you flag`),
    ...disc.removed.map((x) => `No longer contains ${x}`),
    ...disc.labelChecks.map((x) => `Check the ${x.ingredient} label`),
    ...disc.unknown.map((x) => `No allergen information for ${x}`),
  ];
  const diffs = differences(c);
  const eat = diffs.filter((d) => ["Texture", "Taste", "Richness", "Acidity", "Stays the same"].includes(d.kind));
  const prep = diffs.filter((d) => ["Day before", "Before you start", "Prep and cooking", "Adjust"].includes(d.kind));
  const stepDiffs = diffs.filter((d) => ["New step", "Changed step", "Removed step"].includes(d.kind));
  const line = (l) => (!l || l.omitted || !l.entries.length ? "—" : l.entries.map((x) => `${qty(x.qty, x.unit)} ${x.itemId ? (ITEMS[x.itemId]?.short ?? ITEMS[x.itemId]?.name ?? x.itemId).toLowerCase() : x.label.toLowerCase()}`).join(" + "));
  const ingName = (r) => { const x = r.after?.entries[0] ?? r.before?.entries[0]; return x ? (x.itemId ? ITEMS[x.itemId]?.name ?? x.itemId : x.label) : r.slot; };
  const includes = includesShort(c.after);
  const applyLabel = c.option.kind === "remove" ? "Remove this change" : c.check.status === "untested" ? "Apply untested change" : "Apply change";
  return `${appbar("Preview", { close: "Close preview, keep the current recipe" })}
  <div class="screen screen--sheet">
    ${changeVisual(recipe, c)}
    <p class="eyebrow">${esc(recipe.title)} · ${plural(e.portions, "serving")}</p>
    <h1 class="h1" tabindex="-1">${esc(c.option.kind === "remove" ? `Remove: ${row.title}` : row.title)}</h1>
    ${row.detail ? `<p class="meta">${esc(row.detail)}</p>` : ""}
    ${row.replaces.length ? `<p class="callout"><span class="strong">Replaces your current change${row.replaces.length > 1 ? "s" : ""}:</span> ${esc(row.replaces.join(", "))}</p>` : ""}
    ${allergy.length ? `<p class="callout callout--allergen" id="allergen-note"><span class="strong">${esc(allergy[0])}.</span>${allergy.length > 1 ? ` ${esc(allergy.slice(1).join(". "))}.` : ""}</p>` : ""}
    ${blocked ? `<div class="warn" role="alert"><p class="strong">Can't apply this to the current recipe.</p><ul class="plain">${c.check.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div>` : ""}
    ${c.check.status === "untested" ? `<p class="warn"><span class="strong">Untested combination.</span> Not written to be used together: ${esc(c.check.untested.map(lowerFirst).join("; "))}. It stays labelled untested.</p>` : ""}
    ${c.bundle ? `<p class="body">${esc(c.bundle.notes)}</p>` : ""}

    <section class="section" aria-labelledby="pv-lead-h">
      <div class="block__head"><h2 class="h2 h2--icon" id="pv-lead-h">${icon("list")}${NUTRIENT_LABEL[lead]} per serving</h2><span class="block__aside">Illustrative${includes ? ` · ${esc(lowerFirst(includes))}` : ""}</span></div>
      <p class="compare-line">${esc(nameA)} ${esc(figText(c.perA[lead], lead))} → ${esc(nameB)} ${esc(figText(c.perB[lead], lead))}</p>
      ${bars(lead, c.perA[lead], c.perB[lead], nameA, nameB)}
    </section>

    <section class="section" aria-labelledby="pv-time-h">
      <h2 class="h2 h2--icon" id="pv-time-h">${icon("clock")}Time for the whole recipe</h2>
      <p class="compare-line">${c.before.minutes ? `${c.before.minutes} min` : "Not recorded"} → ${c.after.minutes ? `${c.after.minutes} min` : "Not recorded"}${dm ? ` <span class="strong">(${dm > 0 ? "+" : "−"}${Math.abs(dm)} min)</span>` : " (no change)"}</p>
      ${prep.length ? `<ul class="plain">${prep.map((d) => `<li><span class="strong">${esc(d.kind)}:</span> ${esc(d.text)}</li>`).join("")}</ul>` : ""}
    </section>

    ${eat.length ? `<section class="section" aria-labelledby="pv-eat-h"><h2 class="h2 h2--icon" id="pv-eat-h">${icon("info")}Will you like it?</h2>
      <dl class="facts facts--stack">${eat.map((d) => `<div><dt>${esc(d.kind)}${d.who ? ` · ${esc(d.who)}` : ""}</dt><dd>${esc(d.text)}</dd></div>`).join("")}</dl></section>` : ""}

    <section class="section" aria-labelledby="pv-pot-h"><h2 class="h2 h2--icon" id="pv-pot-h">${icon("pot")}In the pot, for ${plural(e.portions, "serving")}</h2>
      ${c.rows.length ? `<ul class="pot">${c.rows.map((r) => { const x = r.after?.entries[0] ?? r.before?.entries[0]; return `<li class="pot__row">${ingredientAvatar(x?.itemId ?? null, ingName(r), { size: "sm" })}<span class="pot__text"><span class="pot__name">${esc(ingName(r))}</span><span class="pot__change">${esc(line(r.before))} <span aria-hidden="true">→</span><span class="visually-hidden">becomes</span> <span class="strong">${esc(line(r.after))}</span></span></span></li>`; }).join("")}</ul>` : `<p class="body">No change to the ingredients.</p>`}
    </section>

    ${stepDiffs.length ? `<details class="disclosure"><summary>Method changes (${stepDiffs.length})</summary><ol class="method">${stepDiffs.map((d) => `<li><span class="diffs__kind">${esc(d.kind)}</span> ${skim(d.text)}${d.was ? `<span class="was">Was: ${esc(d.was)}</span>` : ""}</li>`).join("")}</ol></details>` : ""}
    <details class="disclosure"><summary>Other nutrients per serving</summary>
      <table class="cmp"><caption class="visually-hidden">Other nutrients per serving, ${esc(nameA)} compared with ${esc(nameB)}</caption>
        <thead><tr><th scope="col"><span class="visually-hidden">Nutrient</span></th><th scope="col">${esc(nameA)}</th><th scope="col">${esc(nameB)}</th></tr></thead>
        <tbody>${others.map((n) => `<tr><th scope="row">${NUTRIENT_LABEL[n]}</th><td>${esc(figText(c.perA[n], n))}</td><td>${esc(figText(c.perB[n], n))}</td></tr>`).join("")}</tbody>
      </table>
      <p class="note">Illustrative estimates. Each could be about 15% higher or lower.</p>
    </details>
    <p class="note">A swap written for this dish. Not kitchen-tested yet.</p>
  </div>
  <div class="sheet-actions">
    ${blocked ? "" : btn(applyLabel, "apply", { kind: "primary", id: "apply" })}
    ${btn(blocked ? "Close" : "Keep current", "back", { kind: "secondary" })}
  </div>`;
}

// ------------------------------------------------------------ Cook

function screenCook(t) {
  const e = recEntry();
  const recipe = getRecipe(e.recipeId);
  const derived = derive(recipe, rs(e));
  const applied = derived.applied.map(getSwap);
  const before = [...new Set(applied.flatMap((s) => [...(s.planAhead ? [s.planAhead] : []), ...(s.requires ?? [])]))];
  const allergens = allergenItems(derived);
  const current = derived.steps.some((s) => s.id === t.cookStep) ? t.cookStep : null;
  const saved = findFavorite(state.saved, { recipeId: recipe.id, ...rs(e) });
  const jump = t.cookJumped
    ? `<button type="button" class="btn btn--link" data-action="cookReturn" data-args="[]">${current ? "Your step" : "Method"}</button>`
    : `<button type="button" class="btn btn--link" data-action="cookIngredients" data-args="[]">Ingredients</button>`;
  return `${appbar("Cooking", { right: jump })}
  <div class="screen">
    <h1 class="h1" tabindex="-1">${esc(recipe.title)}</h1>
    <p class="version-line"><span class="strong">${esc(derived.label)}</span> · ${plural(e.portions, "serving")}${minutes(derived.minutes) ? ` · ${minutes(derived.minutes)}` : ""}</p>
    <section class="section" aria-labelledby="cook-before-h">
      <h2 class="h2" id="cook-before-h">Before you start</h2>
      ${before.length ? `<ul class="plain">${before.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="body">Nothing to prepare ahead.</p>`}
      ${allergens.length ? `<p class="note">${esc(allergens.join(" "))}</p>` : ""}
      ${flagCallout(derived)}
    </section>
    <section class="block" aria-labelledby="cook-method-h">
      <h2 class="h2 jump-target" id="cook-method-h" tabindex="-1">Method</h2>
      <p class="note">Amounts are for ${plural(e.portions, "serving")}. Tap a step to keep your place.</p>
      <ol class="cook-steps">${derived.steps.map((s, i) => {
        const here = s.id === current;
        const tag = s.added || s.changedBy.length ? ` <span class="tag">${s.added ? "New step" : "Changed"}</span>` : "";
        return `<li class="cook-step${here ? " is-here" : ""}"><button type="button" class="cook-step__btn" data-action="cookStep" data-args="${args([s.id])}" data-step="${esc(s.id)}" ${here ? 'aria-current="step"' : ""}>
          <span class="cook-step__n">Step ${i + 1}${here ? ` · <span class="strong">You're here</span>` : ""}</span>
          <span class="cook-step__text">${skim(s.cookText ?? s.text)}${tag}</span>
        </button></li>`;
      }).join("")}</ol>
    </section>
    <section class="block" aria-labelledby="cook-ing-h">
      <h2 class="h2 jump-target" id="cook-ing-h" tabindex="-1">Ingredients for ${plural(e.portions, "serving")}</h2>
      ${ingredientList(derived)}
      ${btn(current ? "Back to your step" : "Back to the method", "cookReturn", { kind: "link" })}
    </section>
    ${status(top().note, "save-status")}
    <div class="actions">
      ${btn("Done cooking", "doneCooking", { kind: "primary", ic: "check" })}
      ${btn(saved ? "Saved" : "Save recipe", "save", { kind: "secondary", ic: saved ? "bookmark-filled" : "bookmark" })}
    </div>
  </div>`;
}

function screenFinish(t) {
  const b = findHistory(t.historyId);
  const recipe = getRecipe(b.recipeId);
  const derived = derive(recipe, { portions: b.plannedPortions, applied: b.applied ?? [], versionKey: b.versionKey ?? null });
  const p = parseCount(t.packInput ?? String(b.containers ?? b.plannedPortions), { max: 24, noun: "containers" });
  const per = t.packed && b.containers ? perShare(potNutrition(derived), b.containers) : null;
  const saved = findFavorite(state.saved, { recipeId: b.recipeId, portions: b.plannedPortions, applied: b.applied ?? [], versionKey: b.versionKey ?? null });
  const minus = `<button type="button" class="btn btn--step" data-action="packStep" data-args="[-1]" aria-label="One fewer container" ${p.ok && p.value <= 1 ? "disabled" : ""}>−</button>`;
  const plus = `<button type="button" class="btn btn--step" data-action="packStep" data-args="[1]" aria-label="One more container" ${p.ok && p.value >= 24 ? "disabled" : ""}>+</button>`;
  return `${appbar("Cooked")}
  <div class="screen">
    <h1 class="h1" tabindex="-1">${esc(recipe.title)} is cooked</h1>
    <p class="version-line"><span class="strong">${esc(derived.label)}</span> · ${plural(b.plannedPortions, "serving")} · ${esc(date(b.cookedAt))}</p>
    <p class="body">Added to your cooking history.</p>
    <details class="disclosure section" ${t.packInput != null || t.packed ? "open" : ""}>
      <summary>Packing for later (optional)</summary>
      <p class="note">Split the pot into equal containers to see what each one holds. Skip this if you're eating now.</p>
      <div class="servings">
        <label class="servings__label" for="pack-containers">Containers</label>
        <div class="stepper">${minus}<input id="pack-containers" class="stepper__input" type="text" inputmode="numeric" autocomplete="off" value="${esc(t.packInput ?? b.containers ?? b.plannedPortions)}" data-input="pack" ${t.packError ? 'aria-invalid="true" aria-describedby="pack-error"' : ""}>${plus}</div>
        ${t.packError ? `<p class="error" id="pack-error" role="alert">${esc(t.packError)}</p>` : ""}
      </div>
      ${btn("Save packing details", "packSave", { kind: "secondary" })}
      ${per ? `<div id="pack-status" tabindex="-1" role="status"><p class="body">Saved: ${plural(b.containers, "container")}. Each holds about ${b.containers === b.plannedPortions ? "one serving" : `${(b.plannedPortions / b.containers).toFixed(1).replace(/\.0$/, "")} servings`}.</p>
        <dl class="nums">${numRows(per, ["protein", "fiber", "kcal"])}</dl><p class="note"><span class="tag">Illustrative</span> Per container.</p></div>` : ""}
    </details>
    ${status(t.note, "finish-status")}
    <div class="actions">
      ${btn("Done", "finish", { kind: "primary" })}
      ${saved ? `<p class="note">This version is in Saved.</p>` : btn("Save recipe", "save", { kind: "secondary", ic: "bookmark" })}
    </div>
  </div>`;
}

// ------------------------------------------------------------ Saved

function versionOf(rec) {
  const r = getRecipe(rec.recipeId);
  return r ? versionLabel(r, { portions: rec.portions ?? rec.plannedPortions, applied: rec.applied ?? [], versionKey: rec.versionKey ?? null }) : rec.versionLabel ?? "Original";
}

/** Card image: the dish photo in a 16px-rounded frame, or a monochrome initial when there's none. */
function cardImage(recipeId, title) {
  const p = dishPhoto(recipeId);
  return p ? `<span class="card-img">${photo({ ...p, alt: "" }, { sizes: "(max-width: 420px) 45vw, 180px" })}</span>`
    : `<span class="card-img card-img--empty" aria-hidden="true">${esc(String(title ?? "").charAt(0).toUpperCase())}</span>`;
}

function screenSaved() {
  const list = [...state.saved].sort((a, b) => (b.updatedAt ?? b.savedAt).localeCompare(a.updatedAt ?? a.savedAt));
  return `<div class="screen screen--root">
    <h1 class="h1" tabindex="-1">Saved</h1>
    ${list.length ? `<p class="meta">Originals and variations you've kept, at the size you saved them.</p>
      <ul class="cards">${list.map((f) => {
        const r = getRecipe(f.recipeId);
        const title = r?.title ?? f.recipeTitle;
        const st = { portions: f.portions, applied: f.applied ?? [], versionKey: f.versionKey ?? null };
        return `<li><button type="button" class="card" data-action="savedItem" data-args="${args([f.id])}">
          ${cardImage(f.recipeId, title)}
          <span class="card__name">${esc(title)}</span>
          <span class="card__change">${esc(versionOf(f))}</span>
          <span class="card__meta">${plural(f.portions, "serving")}</span>
          ${r ? cardFlag(r, st) : ""}
        </button></li>`;
      }).join("")}</ul>`
      : `<section class="empty">
        <h2 class="h2">Nothing saved yet</h2>
        <p class="body">Save a recipe or a variation from its page, before or after you cook it. It stays here at the size you saved it.</p>
        ${btn("Explore recipes", "explore", { kind: "primary" })}
      </section>`}
  </div>`;
}

function screenHistory() {
  const list = allHistory();
  return `${appbar("Cooking history")}
  <div class="screen">
    <h1 class="h1" tabindex="-1">Cooking history</h1>
    <ul class="group">${list.map((b) => mediaRow(b.recipeId, `${esc(getRecipe(b.recipeId)?.title ?? b.recipeTitle)}${b.sample ? ` <span class="tag">Example</span>` : ""}`, versionOf(b),
      `${date(b.cookedAt ?? b.savedAt)} · ${plural(b.plannedPortions, "serving")}${b.containers != null ? ` · ${plural(b.containers, "container")}` : ""}`, "historyItem", [b.id])).join("")}</ul>
  </div>`;
}

function screenHistoryItem(t) {
  const b = findHistory(t.id);
  if (!b) return `${appbar("Cooking history")}<div class="screen"><h1 class="h1" tabindex="-1">Not found</h1></div>`;
  const r = getRecipe(b.recipeId);
  const from = b.madeFrom ? findHistory(b.madeFrom) : null;
  const minus = `<button type="button" class="btn btn--step" data-action="againStep" data-args="[-1]" aria-label="One fewer serving">−</button>`;
  const plus = `<button type="button" class="btn btn--step" data-action="againStep" data-args="[1]" aria-label="One more serving">+</button>`;
  return `${appbar("Cooking history")}
  <div class="screen">
    <h1 class="h1" tabindex="-1">${esc(r?.title ?? b.recipeTitle)}</h1>
    <dl class="facts">
      <div><dt>Version</dt><dd>${esc(versionOf(b))}</dd></div>
      <div><dt>Cooked</dt><dd>${esc(date(b.cookedAt ?? b.savedAt))}</dd></div>
      <div><dt>Servings</dt><dd>${b.plannedPortions}</dd></div>
      ${b.containers != null ? `<div><dt>Packed</dt><dd>${plural(b.containers, "container")}</dd></div>` : ""}
      ${from ? `<div><dt>Made again from</dt><dd>${esc(date(from.cookedAt ?? from.savedAt))}</dd></div>` : ""}
    </dl>
    ${b.sample ? `<p class="note">An example entry, shown so cooking history isn't empty.</p>` : ""}
    <div class="actions">${btn("Save this version", "saveFromHistory", { kind: "secondary", ic: "bookmark" })}</div>
    ${status(t.note, "history-status")}
    <section class="block" aria-labelledby="again-h">
      <h2 class="h2" id="again-h">Cook it again</h2>
      <div class="servings">
        <label class="servings__label" for="again-portions">Servings</label>
        <div class="stepper">${minus}<input id="again-portions" class="stepper__input" type="text" inputmode="numeric" autocomplete="off" value="${esc(t.againInput ?? b.plannedPortions)}" data-input="again" ${t.againError ? 'aria-invalid="true" aria-describedby="again-error"' : ""}>${plus}</div>
        ${t.againError ? `<p class="error" id="again-error" role="alert">${esc(t.againError)}</p>` : ""}
      </div>
      ${btn("Open recipe", "again", { kind: "primary" })}
    </section>
  </div>`;
}

// ------------------------------------------------------------ Profile and About

/** A thumbnail row inside a grouped list. */
function mediaRow(recipeId, title, sub, meta, action, a) {
  const p = dishPhoto(recipeId);
  return `<li><button type="button" class="row row--media" data-action="${action}" data-args="${args(a)}">
    ${p ? `<span class="row__thumb row__thumb--sm">${photo({ ...p, alt: "" }, { sizes: "56px" })}</span>` : `<span class="row__thumb row__thumb--sm card-img--empty" aria-hidden="true">${esc(String(title).charAt(0))}</span>`}
    <span class="row__text"><span class="row__title">${title}</span>${sub ? `<span class="row__sub">${esc(sub)}</span>` : ""}${meta ? `<span class="row__meta">${esc(meta)}</span>` : ""}</span>
    ${icon("next", "icon row__go")}
  </button></li>`;
}
const linkRow = (label, action, meta = "") => `<li><button type="button" class="row row--link" data-action="${action}" data-args="[]"><span class="row__text"><span class="row__title">${esc(label)}</span>${meta ? `<span class="row__meta">${esc(meta)}</span>` : ""}</span>${icon("next", "icon row__go")}</button></li>`;

function screenProfile() {
  const hist = allHistory();
  const names = getRecipes();
  const initial = state.name ? esc(state.name.charAt(0).toUpperCase()) : icon("user");
  return `<div class="screen screen--root profile">
    <h1 class="h1" tabindex="-1">Profile</h1>

    <div class="me">
      <span class="me__avatar" aria-hidden="true">${initial}</span>
      ${nameEditing
        ? `<div class="me__edit"><label class="visually-hidden" for="profile-name">Your name</label><input id="profile-name" class="field" type="text" maxlength="24" autocomplete="given-name" placeholder="Your name" value="${esc(state.name)}" data-input="name">${btn("Save", "saveName", { kind: "secondary" })}</div>`
        : `<div class="me__text"><span class="me__name">${state.name ? esc(state.name) : "Add your name"}</span><span class="row__meta">Saved on this device</span></div>
           <button type="button" class="btn btn--link" id="name-edit" data-action="editName" data-args="[]">${state.name ? "Edit" : "Add"}</button>`}
    </div>

    <section class="p-sec" aria-labelledby="goals-h">
      <h2 class="h2" id="goals-h">Your goals</h2>
      <p class="note">Swaps that help come first.</p>
      <div class="chips chips--wrap" role="group" aria-labelledby="goals-h">${goalChips()}</div>
    </section>

    <section class="p-sec" aria-labelledby="flags-h">
      <h2 class="h2" id="flags-h">Ingredients to flag <span class="optional">(optional)</span></h2>
      <p class="note">Spot them at a glance. We mark every recipe and swap that lists them.</p>
      <div class="chips chips--wrap" role="group" aria-labelledby="flags-h">${flagChips()}${state.flagTerms.map((t) => `<button type="button" class="chip" data-action="removeTerm" data-args="${args([t])}" aria-pressed="true" aria-label="Stop flagging ${esc(t)}">${icon("check", "icon chip__check")}${esc(upperFirst(t))}${icon("close", "icon chip__x")}</button>`).join("")}</div>
      <div class="term-add">
        <label class="visually-hidden" for="flag-term">Another ingredient to flag</label>
        <input id="flag-term" class="field" type="text" list="term-list" autocomplete="off" maxlength="30" placeholder="Add another, like onion" value="${esc(termDraft)}" data-input="term" ${termError ? 'aria-invalid="true" aria-describedby="term-error"' : ""}>
        <datalist id="term-list">${names.map((n) => `<option value="${esc(n)}"></option>`).join("")}</datalist>
        ${btn("Add", "addTerm", { kind: "secondary", ic: "plus" })}
      </div>
      ${termError ? `<p class="error" id="term-error" role="alert">${esc(termError)}</p>` : ""}
      <p class="note">From each recipe's ingredient list only. ${btn("Always check the label", "labels", { kind: "link" })}</p>
    </section>

    <section class="p-sec" aria-labelledby="servings-h">
      <h2 class="h2" id="servings-h">Default servings</h2>
      <p class="note">New recipes open at this size.</p>
      <div class="seg seg--servings" role="group" aria-labelledby="servings-h">${SERVING_CHOICES.map((n) => `<button type="button" class="seg__btn" data-action="setServings" data-args="${args([n])}" aria-pressed="${state.defaultServings === n}">${n == null ? "As written" : n}</button>`).join("")}</div>
    </section>

    <section class="p-sec" aria-labelledby="history-h">
      <div class="block__head"><h2 class="h2" id="history-h">Cooking history</h2><span class="block__aside">${plural(hist.length, "cook")}</span></div>
      <ul class="group">${hist.slice(0, 3).map((b) => mediaRow(b.recipeId, esc(getRecipe(b.recipeId)?.title ?? b.recipeTitle), versionOf(b), `${date(b.cookedAt ?? b.savedAt)} · ${plural(b.plannedPortions, "serving")}`, "historyItem", [b.id])).join("")}
        ${hist.length > 3 ? linkRow("See all", "history") : ""}</ul>
    </section>

    <section class="p-sec" aria-labelledby="theme-h">
      <h2 class="h2" id="theme-h">Appearance</h2>
      <div class="seg" role="group" aria-labelledby="theme-h">${THEMES.map((t) => `<button type="button" class="seg__btn" data-action="setTheme" data-args="${args([t.id])}" aria-pressed="${state.theme === t.id}">${t.label}</button>`).join("")}</div>
    </section>

    <section class="p-sec" aria-labelledby="about-h">
      <h2 class="h2" id="about-h">About</h2>
      <ul class="group">
        ${linkRow("How swaps and estimates work", "about")}
        ${linkRow("Always check labels", "labels")}
        ${linkRow("Photo credits", "credits")}
        ${linkRow("See intro again", "intro")}
      </ul>
    </section>
    <p class="note p-foot">Settings never change a recipe you've already changed or saved.</p>
  </div>`;
}

function screenLabels() {
  return `${appbar("About")}
  <div class="screen">
    <h1 class="h1" tabindex="-1">Always check labels</h1>
    <p class="body">app 01 marks allergen families only from the ingredient list each recipe was written with. It can't see the products you buy.</p>
    <ul class="plain">
      <li>Packaged ingredients, like stock, spice blends, paneer or tofu, can contain or be made alongside other allergens. Read the label every time.</li>
      <li>A recipe with no flag isn't safe for an allergy. It only means none of its listed ingredients carry that tag.</li>
      <li>A swap can add an allergen. The preview says so before you apply it.</li>
      <li>If you're cooking for someone with an allergy, check with them and follow their guidance.</li>
    </ul>
  </div>`;
}

function screenCredits() {
  const pexels = Object.entries(DISH_PHOTOS).filter(([, p]) => !p.file.endsWith("-02"));
  return `${appbar("About")}
  <div class="screen">
    <h1 class="h1" tabindex="-1">Photo credits</h1>
    <p class="body">${esc(PHOTO_CREDIT)} A dish photo shows the original dish, not a variation.</p>
    <h2 class="h2 section">Unsplash</h2>
    <ul class="group">${PHOTO_CREDITS.map((c) => `<li class="row row--media row--static">
      ${c.item ? ingredientAvatar(c.item, c.what, { size: "sm" }) : `<span class="avatar avatar--sm">${photo({ ...dishPhoto(c.recipe), alt: "" }, { sizes: "32px" })}</span>`}
      <span class="row__text"><span class="row__title">${esc(upperFirst(c.item ? ITEMS[c.item]?.short ?? ITEMS[c.item]?.name ?? c.what : c.what))}</span>
      <span class="row__meta">Photo by ${esc(c.by)} · <a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">Unsplash</a></span></span></li>`).join("")}</ul>
    <h2 class="h2 section">Pexels</h2>
    <ul class="group">${pexels.map(([, p]) => `<li class="row row--media row--static"><span class="avatar avatar--sm">${photo({ ...p, alt: "" }, { sizes: "32px" })}</span><span class="row__text"><span class="row__title">${esc(p.alt)}</span><span class="row__meta">Pexels · photographer not yet recorded</span></span></li>`).join("")}</ul>
  </div>`;
}

function screenAbout(t) {
  return `${appbar("About")}
  <div class="screen">
    <h1 class="h1" tabindex="-1">About the estimates</h1>
    <section class="section"><h2 class="h2">How they're worked out</h2>
      <p class="body">Quantities are scaled from the original recipe, the whole pot is added up from typical values per 100 g of each ingredient, then divided by your servings. Rounding happens only for display.</p>
      <p class="body">They're illustrative: not measured and not checked against a nutrition database. Each figure could be about 15% higher or lower. Where an ingredient has no value, the total shows as Unavailable rather than a guess.</p></section>
    <section class="section"><h2 class="h2">Testing</h2>
      <p class="body">The recipes are home-style versions written for this app. Neither the recipes nor the swaps have been kitchen-tested yet.</p></section>
    <section class="section"><h2 class="h2">Photos</h2><p class="note">${esc(PHOTO_CREDIT)} A photo shows the original dish, not a variation.</p></section>
  </div>`;
}

const SCREENS = {
  home: screenHome, all: screenAll, recipe: screenRecipe, swaps: screenSwaps, preview: screenPreview, cook: screenCook,
  finish: screenFinish, saved: screenSaved, history: screenHistory, historyItem: screenHistoryItem,
  profile: screenProfile, about: screenAbout, labels: screenLabels, credits: screenCredits,
};
const MODAL = new Set(["swaps", "preview"]);

function tabbar() {
  const d = draft();
  return `<nav class="tabbar" aria-label="Main">${TABS.map((t) => {
    const on = d.tab === t.id;
    return `<button type="button" class="tab${on ? " is-on" : ""}" data-action="tab" data-args="${args([t.id])}" ${on ? 'aria-current="page"' : ""}>${icon(on && t.active ? t.active : t.icon)}<span class="tab__label">${t.label}</span></button>`;
  }).join("")}</nav>`;
}

function rail() {
  return `<button type="button" class="rail__toggle" data-action="railToggle" data-args="[]" aria-expanded="${railOpen}" aria-controls="rail-inner">Demo controls</button>
  <div class="rail__inner${railOpen ? " is-open" : ""}" id="rail-inner">
    <div class="rail__head">
      <h2 class="rail__title">Walk through app 01</h2>
      <p class="rail__sub">Four moments, from choosing a dish to cooking it again.</p>
    </div>
    <ol class="rail__list">${JOURNEYS.map((j, i) => `<li class="rail__step${j.id === state.current ? " is-current" : ""}"><button type="button" class="rail__item" data-action="journey" data-args="${args([j.id])}" ${j.id === state.current ? 'aria-current="step"' : ""}><span class="rail__dot" aria-hidden="true"></span><span class="visually-hidden">Step ${i + 1}: </span>${esc(j.label)}</button></li>`).join("")}</ol>
    ${flashRail ? `<p class="rail__note" role="status">${esc(flashRail)}</p>` : ""}
    ${storageNotice ? `<p class="rail__note" role="alert">${esc(storageNotice)}</p>` : ""}
    <button type="button" class="rail__restart" data-action="restart" data-args="[]">Restart this checkpoint</button>
  </div>`;
}

// ------------------------------------------------------------ render loop

const railEl = document.getElementById("rail");
const phoneEl = document.getElementById("phone");

function valid(e) {
  if (!e || !SCREENS[e.screen]) return false;
  if (e.screen === "recipe") return !!getRecipe(e.recipeId);
  if (["swaps", "preview", "cook"].includes(e.screen)) return !!recEntry();
  return true;
}

function render() {
  const d = draft();
  if (!stack().every(valid)) { state.drafts[state.current] = seedDraft(state.current); nav = { kind: "push" }; }
  const e = top();
  const active = document.activeElement;
  const keepId = active?.id && phoneEl.contains(active) ? active.id : null;
  const sel = keepId && active.selectionStart != null ? [active.selectionStart, active.selectionEnd] : null;
  const keepAction = !keepId && active?.dataset?.action ? { action: active.dataset.action, args: active.dataset.args, rail: railEl.contains(active) } : null;

  const modal = MODAL.has(e.screen);
  applyTheme();
  phoneEl.innerHTML = onboardStep != null
    ? `<div class="app app--onboard" data-screen="onboard"><div class="statusbar" aria-hidden="true"></div>${screenOnboard()}</div>`
    : `<div class="app${modal ? " app--modal" : ""}" data-screen="${e.screen}"><div class="statusbar" aria-hidden="true"></div>${SCREENS[e.screen](e)}${modal ? "" : tabbar()}</div>`;
  persist();
  railEl.innerHTML = rail();

  const n = nav; nav = null;
  if (n?.kind === "push") {
    setScroll(0);
    if (n.keepRail || keepAction?.rail || n.keepFocus) restore(keepAction);
    else phoneEl.querySelector("h1")?.focus({ preventScroll: true });
  } else if (n?.kind === "return" || n?.kind === "tab") {
    setScroll(e.scroll ?? 0);
    if (focusAfter) phoneEl.querySelector(focusAfter)?.focus({ preventScroll: true });
    else if (n.kind === "tab" || keepAction?.rail) restore(keepAction);
    else if (e.focusKey && !restore({ ...e.focusKey, rail: false })) phoneEl.querySelector("h1")?.focus({ preventScroll: true });
    else if (!e.focusKey) phoneEl.querySelector("h1")?.focus({ preventScroll: true });
  } else if (focusAfter) {
    const el = phoneEl.querySelector(focusAfter);
    if (el) { if (!el.matches("button, input, select, [tabindex]")) el.setAttribute("tabindex", "-1"); el.focus({ preventScroll: true }); }
  } else if (keepId) {
    const el = document.getElementById(keepId);
    if (el) { el.focus(); if (sel && el.setSelectionRange) try { el.setSelectionRange(...sel); } catch { /* not a text field */ } }
  } else if (keepAction) restore(keepAction);
  focusAfter = null;
  // The cook view reopens at the marked step, after a refresh or coming back to it.
  if (n && e.screen === "cook" && e.cookStep && !e.cookJumped && n.kind === "push") { scrollTarget = `[data-step="${e.cookStep}"]`; scrollCenter = true; }
  if (scrollTarget) {
    phoneEl.querySelector(scrollTarget)?.scrollIntoView({ block: scrollCenter ? "center" : "start" });
    scrollTarget = null; scrollCenter = false;
  }
}
function applyTheme() {
  const root = document.documentElement;
  if (state.theme === "system") delete root.dataset.theme; else root.dataset.theme = state.theme;
}
function restore(k) {
  if (!k) return false;
  const rootEl = k.rail ? railEl : phoneEl;
  const el = [...rootEl.querySelectorAll("[data-action]")].find((x) => x.dataset.action === k.action && x.dataset.args === k.args);
  el?.focus({ preventScroll: true });
  return !!el;
}

document.addEventListener("click", (ev) => {
  const t = ev.target.closest("[data-action]");
  if (!t || t.disabled || t.getAttribute("aria-disabled") === "true") return;
  const fn = actions[t.dataset.action];
  if (!fn) return;
  activator = { action: t.dataset.action, args: t.dataset.args };
  if (t.dataset.action !== "restart" && t.dataset.action !== "railToggle") flashRail = null;
  nav = { kind: "push" };
  fn(...JSON.parse(t.dataset.args || "[]"));
  render();
});

document.addEventListener("input", (ev) => {
  const id = ev.target.dataset?.input;
  if (!id) return;
  const t = top();
  if (id === "portions") setPortions(t, ev.target.value);
  if (id === "search") t.query = ev.target.value;
  if (id === "name") { state.name = ev.target.value.replace(/[<>&"]/g, "").slice(0, 24); }
  if (id === "term") { termDraft = ev.target.value.slice(0, 30); termError = null; }
  if (id === "again") { t.againInput = ev.target.value; t.againError = null; }
  if (id === "pack") { t.packInput = ev.target.value; t.packError = null; t.packed = false; }
  nav = null;
  render();
});

document.addEventListener("change", (ev) => {
  const kind = ev.target.dataset?.change;
  if (!kind) return;
  if (kind === "ask") { top().ask = ev.target.value; focusAfter = "#ask"; }
  nav = null;
  render();
});

document.addEventListener("keydown", (ev) => {
  const enter = { again: "again", pack: "packSave", term: "addTerm", name: onboardStep != null ? "onboardDone" : "saveName" }[ev.target.dataset?.input];
  if (ev.key === "Enter" && enter) { ev.preventDefault(); activator = null; nav = null; actions[enter](); render(); }
  if (ev.key === "Escape" && MODAL.has(top().screen)) { activator = null; actions.back(); render(); }
});

window.addEventListener("hashchange", () => {
  const id = hashId(location.hash);
  if (rawHash(location.hash) === "start" && onboardStep == null) { actions.journey("start"); render(); return; }
  if (id && id !== state.current) { actions.journey(id, false); render(); }
});

history.replaceState(null, "", onboardStep == null && state.current === "start" ? "#/home" : `#/${state.current}`);
render();

// Exposed for verification only; not used by the UI.
window.__app01 = { get state() { return state; }, storageMode, EDITORIAL_RECORD, replacedBy };
