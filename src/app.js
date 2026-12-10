import { ITEMS, getRecipe, getSwap, getBundle, PUBLISHED, isPublished, EDITORIAL_RECORD } from "./catalogue.js";
import {
  derive, potNutrition, perShare, compare, checkTarget, disclosures, parseCount, MAX_PORTIONS, versionLabel,
  changeSummary, differences, optionFor, swapName, swapRows, rankForFocus, opportunity, ingredientAnswer, searchRecipes,
  proposedName, replacedBy, gainOf, rowFor, ALLERGEN_FAMILIES, flaggedIn, recommend, flagAlternative, changeKind,
  GOALS, goalsMet, goalText, toGoals, shortLabel,
} from "./engine.js";
import { saveVersion, saveFavorite, findFavorite, splitRecords, againFrom } from "./batches.js";
import { qty, NUTRIENT_LABEL, esc, date } from "./format.js";
import { load, save, storageMode } from "./store.js";
import { photo, dishPhoto, DISH_PHOTOS, DISH_CREDITS, PHOTO_CREDIT, ingredientAvatar, INGREDIENT_CREDITS } from "./images.js";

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
  // Onboarding sits on top of Home: finishing or skipping it lands on Home in this checkpoint.
  { id: "onboarding", label: "Onboarding", seed: () => ({ tab: "home", stacks: { home: [root("home"), { screen: "onboard", step: 0 }] } }) },
  { id: "start", label: "Explore recipes", seed: () => ({ tab: "home" }) },
  { id: "adjust", label: "Compare a change", seed: () => ({ tab: "home", stacks: { home: [root("home"), recipeEntry(FEATURE.recipeId), { screen: "preview", option: { kind: "swap", id: FEATURE.swapId } }] } }) },
  { id: "cook", label: "Cook a version", seed: () => ({ tab: "home", stacks: { home: [root("home"), recipeEntry(FEATURE.recipeId, { applied: [FEATURE.swapId] }), { screen: "cook", cookStep: null, cookJumped: false, logged: {} }] } }) },
  { id: "again", label: "Reopen a favorite", seed: () => ({ tab: "saved" }) },
];
const ALIASES = { plan: "start", explore: "start", compare: "adjust", reopen: "again", intro: "onboarding", welcome: "onboarding" };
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
const FAMILY_KEYS = ALLERGEN_FAMILIES.map((f) => f.key);
const GOAL_IDS = GOALS.map((g) => g.id);
const SERVING_CHOICES = [null, 1, 2, 4]; // plus Other, which takes any number
const cleanName = (v) => String(v ?? "").replace(/[<>&"]/g, "").replace(/\s+/g, " ").trim().slice(0, 24);
const cleanTerm = (v) => String(v ?? "").toLowerCase().replace(/[^a-z\u00e0-\u024f' -]/g, "").replace(/\s+/g, " ").trim().slice(0, 30);

// Cooking history example, from before packing was parked. Shown read-only.
const SAMPLE_BATCH = {
  id: "sample-batch", sample: true, savedAt: "2026-11-24T12:30:00.000Z", recipeId: "chana-masala", applied: ["cm-spinach"],
  versionKey: null, plannedPortions: 4, containers: 4, cooked: true, cookedAt: "2026-11-24T12:30:00.000Z", madeFrom: null,
};

// Demo recipe in Saved, so there's always something to reopen. Tagged Demo, read-only
// and never stored.
const SAMPLE_SAVED = {
  id: "sample-saved", sample: true, recipeId: "chana-masala", portions: 4, applied: ["cm-tofu"], versionKey: null,
  savedAt: "2026-11-30T18:00:00.000Z", updatedAt: "2026-11-30T18:00:00.000Z",
};

// ------------------------------------------------------------ state

let state = (() => {
  const loaded = load();
  const base = { v: 2, current: "start", drafts: {}, batches: [], saved: [], goals: [], flags: [], flagTerms: [], name: "", defaultServings: null, theme: "light", onboarded: false, events: [] };
  if (!loaded || (loaded.v !== 1 && loaded.v !== 2)) return base;
  const split = splitRecords({ batches: loaded.batches ?? [], saved: loaded.saved ?? [] });
  return {
    ...base, ...loaded, v: 2, ...split,
    drafts: loaded.v === 2 ? loaded.drafts ?? {} : {}, // version 1 drafts used the old screen model
    // Older saves had one nutrition focus; it carries over as one goal.
    goals: Array.isArray(loaded.goals) ? GOAL_IDS.filter((g) => loaded.goals.includes(g)) : GOAL_IDS.includes(loaded.focus) ? [loaded.focus] : [],
    flagTerms: Array.isArray(loaded.flagTerms) ? [...new Set(loaded.flagTerms.map(cleanTerm).filter(Boolean))].slice(0, 12) : [],
    name: cleanName(loaded.name),
    flags: Array.isArray(loaded.flags) ? loaded.flags.filter((k) => FAMILY_KEYS.includes(k)) : [],
    defaultServings: Number.isInteger(loaded.defaultServings) && loaded.defaultServings >= 1 && loaded.defaultServings <= MAX_PORTIONS ? loaded.defaultServings : null,
    theme: "light", // the mode the design is made in; there's no Appearance setting
    onboarded: loaded.onboarded === true,
    events: loaded.events ?? [],
  };
})();
const hashId = (h) => { const id = String(h).replace(/^#\/?/, ""); return JOURNEYS.some((j) => j.id === id) ? id : ALIASES[id] ?? null; };
const isMobile = () => window.matchMedia("(max-width: 760px)").matches;
{
  const fromHash = hashId(location.hash);
  if (fromHash) { state.current = fromHash; if (fromHash === "onboarding") state.drafts.onboarding = seedDraft("onboarding"); }
  // First visit: onboarding. It only sets preferences, so nothing saved is touched.
  else if (!state.onboarded) { state.current = "onboarding"; state.drafts.onboarding = seedDraft("onboarding"); }
  else if (isMobile()) { state.current = "start"; draft().tab = "home"; }
}

let storageNotice = null;
let railOpen = false;
let flashRail = null;
let nav = { kind: "push" }; // how the last action moved: "push" | "return" | "tab" | null (in place)
let focusAfter = null;
let scrollTarget = null;
let scrollCenter = false;
let activator = null;
let nameEditing = false;
let termDraft = "";
let termError = null;
let termOpen = false; // the Other ingredient chip is a search field
let servingsEditing = false; // the Other chip is a number field
let servingsError = null;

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
const focusNutrient = () => (state.goals.length ? state.goals : null);
/** Everything someone avoids: allergen families plus ingredients they typed, as "term:onion". */
const avoid = () => [...state.flags, ...state.flagTerms.map((t) => `term:${t}`)];
const goalLabel = (id) => GOALS.find((g) => g.id === id)?.label ?? id;
const goalsText = () => listText(state.goals.map((g) => lowerFirst(goalLabel(g))));
const allHistory = () => [SAMPLE_BATCH, ...state.batches].sort((a, b) => (b.cookedAt ?? b.savedAt).localeCompare(a.cookedAt ?? a.savedAt));
const findHistory = (id) => allHistory().find((b) => b.id === id) ?? null;
const findSaved = (id) => state.saved.find((f) => f.id === id) ?? (id === SAMPLE_SAVED.id ? SAMPLE_SAVED : null);
/** Saved list: your saves, then the one demo recipe. */
const savedList = () => [...state.saved, SAMPLE_SAVED];
const uid = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const lowerFirst = (t) => String(t ?? "").replace(/^./, (c) => c.toLowerCase());
const listText = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const upperFirst = (t) => String(t ?? "").replace(/^./, (c) => c.toUpperCase());
/** First letter for an image frame's placeholder, used when its photo is missing or fails to load. */
const ini = (t) => esc(String(t ?? "").replace(/<[^>]+>/g, "").trim().charAt(0).toUpperCase());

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
  journey(id) {
    if (!JOURNEYS.some((j) => j.id === id)) return;
    leave();
    state.current = id;
    // The Onboarding checkpoint always starts at step 1; it never resets preferences.
    if (id === "onboarding") state.drafts.onboarding = seedDraft("onboarding");
    nav = { kind: "return" };
    history.replaceState(null, "", `#/${id}`);
  },
  restart() {
    state.drafts[state.current] = seedDraft(state.current);
    nav = { kind: "push", keepRail: true };
    flashRail = `Restarted “${JOURNEYS.find((j) => j.id === state.current).label}”. Saved recipes and cooking history are kept.`;
  },
  railToggle() { railOpen = !railOpen; nav = null; },
  onboardNext() { top().step = Math.min(ONBOARDING.length - 1, (top().step ?? 0) + 1); nav = { kind: "push", keepFocus: false }; },
  onboardBack() { top().step = Math.max(0, (top().step ?? 0) - 1); },
  toggleGoal(id) {
    if (!GOAL_IDS.includes(id)) return;
    state.goals = state.goals.includes(id) ? state.goals.filter((g) => g !== id) : [...state.goals, id];
    logEvent("goals_set", { goals: state.goals });
    nav = null; focusAfter = `[data-action="toggleGoal"][data-args='${JSON.stringify([id])}']`;
  },
  toggleFlag(k) {
    if (!FAMILY_KEYS.includes(k)) return;
    state.flags = state.flags.includes(k) ? state.flags.filter((x) => x !== k) : FAMILY_KEYS.filter((x) => x === k || state.flags.includes(x));
    logEvent("flags_set", { flags: state.flags });
    nav = null; focusAfter = `[data-action="toggleFlag"][data-args='${JSON.stringify([k])}']`;
  },
  openTerm() { termOpen = true; termDraft = ""; termError = null; nav = null; focusAfter = "#flag-term"; },
  closeTerm() { termOpen = false; termDraft = ""; termError = null; nav = null; focusAfter = '[data-action="openTerm"]'; },
  /** Enter, or a suggestion picked: the ingredient joins the other selections and the field closes. */
  addTerm() {
    const t = cleanTerm(termDraft);
    nav = null; focusAfter = "#flag-term";
    if (!t) { termError = "Type an ingredient, like onion or garlic."; return; }
    const fam = ALLERGEN_FAMILIES.find((f) => f.label.toLowerCase() === t || f.key === t);
    if (fam) { termError = `${upperFirst(fam.label)} is already a choice here. Tap it to select it.`; return; }
    termError = null; termDraft = ""; termOpen = false;
    if (!state.flagTerms.includes(t)) state.flagTerms = [...state.flagTerms, t].slice(0, 12);
    logEvent("flag_terms_set", { terms: state.flagTerms });
    focusAfter = `[data-action="removeTerm"][data-args='${JSON.stringify([t])}']`;
  },
  removeTerm(t) { state.flagTerms = state.flagTerms.filter((x) => x !== t); nav = null; focusAfter = '[data-action="openTerm"], #flag-term'; },
  setServings(n) {
    state.defaultServings = Number.isInteger(n) && n >= 1 && n <= MAX_PORTIONS ? n : null;
    logEvent("default_servings_set", { servings: state.defaultServings });
    servingsEditing = false; servingsError = null;
    nav = null; focusAfter = `[data-action="setServings"][data-args='${JSON.stringify([n])}']`;
  },
  servingsOther() { servingsEditing = true; servingsError = null; nav = null; focusAfter = "#servings-other"; },
  /** Enter in the Other field: keep a valid number, or close the field when it's empty. */
  servingsOtherDone() {
    const el = document.getElementById("servings-other");
    const raw = el ? el.value : "";
    nav = null;
    if (String(raw).trim() === "") { servingsEditing = false; servingsError = null; focusAfter = '[data-action="servingsOther"]'; return; }
    const p = parseCount(raw, { noun: "servings" });
    if (!p.ok) { servingsError = p.error; focusAfter = "#servings-other"; return; }
    state.defaultServings = p.value; servingsEditing = false; servingsError = null;
    logEvent("default_servings_set", { servings: p.value });
    focusAfter = '[data-action="servingsOther"]';
  },
  editName() { nameEditing = true; nav = null; focusAfter = "#profile-name"; },
  saveName() { state.name = cleanName(state.name); nameEditing = false; nav = null; focusAfter = "#name-edit"; },
  onboardDone(how = "done") {
    state.onboarded = true;
    state.name = cleanName(state.name);
    logEvent("onboarding_" + how, { step: top().step, goals: state.goals, flags: state.flags, named: !!state.name });
    // Hand off to Home in the Explore recipes checkpoint, so a reload doesn't restart onboarding.
    leave();
    state.current = "start";
    state.drafts.start = seedDraft("start");
    history.replaceState(null, "", "#/start");
    nav = { kind: "push" };
  },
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
  openRec(i) {
    const it = homeRecs().items[i];
    if (!it) return;
    // Every dish opens as written. A change for your goals is suggested first; a change that
    // leaves out something you avoid is shown first as the way to leave it out. Nothing is
    // applied for you, so the recipe is never already adapted when you open it.
    const over = it.optional ? { suggest: it.option } : {};
    push({ ...recipeEntry(it.recipe.id, over), portions: it.portions });
    logEvent("recommendation_opened", { recipe: it.recipe.id, rank: i + 1, option: it.option, goals: state.goals, flags: avoid(), personalised: rec_personalised() });
  },
  openMine(i) {
    const x = cookAgain()[i];
    if (!x) return;
    push(recipeEntry(x.recipeId, { portions: x.portions, applied: [...x.applied], versionKey: x.versionKey, ...(x.savedId ? { fromSaved: x.savedId } : {}) }));
    logEvent("cook_again_opened", { recipe: x.recipeId });
  },
  swaps() { push({ screen: "swaps", filter: "all", ask: "" }); },
  filter(f) { top().filter = f; nav = null; },
  /** Taking out the only change in a version is just the original: no preview needed. */
  revertOriginal() {
    const e = recEntry();
    if (!e.applied.length && !e.versionKey) return;
    if (checkTarget(getRecipe(e.recipeId), { portions: e.portions, applied: [], versionKey: null }).status === "blocked") return;
    e.undo = [...(e.undo ?? []), { applied: [...e.applied], versionKey: e.versionKey }];
    e.applied = []; e.versionKey = null;
    e.note = "Back to the original. Undo brings the change back.";
    logEvent("reverted_to_original", { recipe: e.recipeId });
    popTo(stack().indexOf(e));
    e.focusKey = null; focusAfter = "#version-line";
  },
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
    focusAfter = "#adapt-done";
  },
  /** Apply from the recipe's Adapt card, without opening the preview. Same checks as Apply in the preview. */
  adapt(option) {
    const e = recEntry();
    const recipe = getRecipe(e.recipeId);
    const c = compare(recipe, rs(e), option);
    if (c.check.status === "blocked") return;
    e.undo = [...(e.undo ?? []), { applied: [...e.applied], versionKey: e.versionKey }];
    e.applied = [...c.target.applied];
    e.versionKey = c.target.versionKey ?? null;
    e.note = null;
    logEvent("version_applied", { recipe: e.recipeId, option: c.option, status: c.check.status, portions: e.portions, from: "card" });
    nav = null; focusAfter = "#adapt-done";
  },
  undo() {
    const e = recEntry();
    const prev = e.undo?.at(-1);
    if (!prev) return;
    const recipe = getRecipe(e.recipeId);
    if (checkTarget(recipe, { portions: e.portions, ...prev }).status === "blocked") { e.note = "Can't undo at this number of servings. Edit the servings first."; nav = null; return; }
    e.undo = e.undo.slice(0, -1);
    e.applied = [...prev.applied]; e.versionKey = prev.versionKey ?? null;
    e.note = null;
    logEvent("undo", { recipe: e.recipeId });
    nav = null; focusAfter = e.applied.length || e.versionKey ? "#adapt-done" : "#adapt-h, #version-line";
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
  savedItem(id) { push({ screen: "savedItem", id, copyInput: null, copyError: null, note: null }); },
  openSaved() {
    const f = findSaved(top().id);
    if (!f || !getRecipe(f.recipeId)) return;
    push(recipeEntry(f.recipeId, { portions: f.portions, applied: [...f.applied], versionKey: f.versionKey ?? null, fromSaved: f.id }));
    logEvent("reopened", { saved: f.id });
  },
  copyStep(delta) {
    const t = top(); const f = findSaved(t.id);
    const cur = parseCount(t.copyInput ?? String(f.portions));
    t.copyInput = String(Math.min(MAX_PORTIONS, Math.max(1, (cur.ok ? cur.value : f.portions) + Number(delta))));
    t.copyError = null; t.note = null; nav = null; focusAfter = "#copy-portions";
  },
  copySave() {
    const t = top(); const f = findSaved(t.id);
    const recipe = getRecipe(f.recipeId);
    const p = parseCount(t.copyInput ?? String(f.portions));
    if (!p.ok) { t.copyError = p.error; nav = null; focusAfter = "#copy-portions"; return; }
    const check = checkTarget(recipe, { portions: p.value, applied: f.applied, versionKey: f.versionKey });
    if (check.status === "blocked") { t.copyError = check.reasons.join(" "); nav = null; focusAfter = "#copy-portions"; return; }
    const res = saveFavorite(state.saved, { recipeId: f.recipeId, portions: p.value, applied: f.applied, versionKey: f.versionKey, now: new Date().toISOString(), newId: () => uid("s"), copiedFrom: f.id });
    state.saved = res.list;
    logEvent("copied", { from: f.id, portions: p.value, created: res.created });
    persist();
    t.note = res.created ? `Saved a copy for ${plural(p.value, "serving")}. This one stays at ${f.portions}.` : `You already have this version saved for ${plural(p.value, "serving")}.`;
    nav = null; focusAfter = "#copy-status";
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
  /** Home's Edit: the goals and flags that shape Picked for you, on their own screen. Back shows Home updated. */
  editPrefs() { push({ screen: "prefs" }); },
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
/** Flagged families a version of a recipe lists. */
const recipeFlags = (recipe, st) => (avoid().length ? flaggedIn(derive(recipe, st), avoid()) : []);
/** Flagged families a change adds that the current version doesn't already list. */
function rowFlags(r) {
  if (!avoid().length) return [];
  const had = new Set(flaggedIn(r.compare.before, avoid()).map((h) => h.key));
  return flaggedIn(r.compare.after, avoid()).filter((h) => !had.has(h.key));
}
/** Flagged rows go last; order is otherwise kept. */
const flaggedLast = (rows) => [...rows.filter((r) => !rowFlags(r).length), ...rows.filter((r) => rowFlags(r).length)];
/** Small card marker: "Contains dairy". */
function cardFlag(recipe, st) {
  const hits = recipeFlags(recipe, st);
  return hits.length ? `<span class="flag">Contains ${esc(flagNames(hits))}</span>` : "";
}
/** Recipe and cook screens: what this version lists from the flagged families, always with "check the label". */
function flagCallout(derived) {
  if (!avoid().length) return "";
  const hits = flaggedIn(derived, avoid());
  if (!hits.length) return `<p class="note" id="flag-note">Nothing you avoid is listed. Check labels on packaged ingredients.</p>`;
  // "(tofu)" says which ingredient carries a family; a typed ingredient names itself, so it isn't repeated.
  const via = [...new Set(hits.flatMap((h) => h.via))].filter((v) => !hits.some((h) => h.label.toLowerCase() === v));
  return `<p class="callout callout--allergen" id="flag-note"><span class="strong">Lists ${esc(flagNames(hits))}, which you avoid</span>${via.length ? ` (${esc(listText(via))})` : ""}. Check labels.</p>`;
}

/** The ingredient a change is about, for its circle: the item it adds, swaps in or leaves out. */
/** For a photo only: the catalogue ingredient named first in a title, like paneer in "Use 600 g paneer instead of 400 g". */
function itemNamedIn(title) {
  const t = ` ${String(title ?? "").toLowerCase().replace(/[^a-z ]/g, " ")} `;
  let best = null, at = Infinity;
  for (const [id, it] of Object.entries(ITEMS)) for (const n of [it.short, it.name.split(/[,(]/)[0].trim()]) {
    const i = n ? t.indexOf(` ${n.toLowerCase()} `) : -1;
    if (i >= 0 && (i < at || (i === at && n.length > (best?.n.length ?? 0)))) { at = i; best = { id, n }; }
  }
  return best?.id ?? null;
}

function swapIngredient(recipe, option, fallback) {
  const s = option.kind === "bundle" ? getSwap(getBundle(option.id)?.swaps?.[0]) : option.kind === "swap" || option.kind === "remove" ? getSwap(option.id) : null;
  const item = (s ? s.add?.[0]?.item ?? s.replace?.with?.[0]?.item ?? recipe.raw.ingredients?.find((i) => i.slot === s.omit)?.item ?? null : null)
    ?? itemNamedIn(fallback);
  return { id: item, name: item ? ITEMS[item]?.short ?? ITEMS[item]?.name ?? item : fallback };
}

/** A full-width swap row: the change, one outcome, a practical cost. The row previews. */
function swapRow(r, { focus = null, match = false, prefix = "row" } = {}) {
  const id = `${prefix}-${JSON.stringify(r.option).replace(/[^a-z0-9]/gi, "")}`;
  const flags = rowFlags(r);
  const flagKeys = new Set(flags.map((f) => f.label));
  const cost = [...r.cost, ...r.adds.filter((a) => !flagKeys.has(a)).map((a) => `adds ${a}`)].map(upperFirst);
  const st = r.status === "blocked" ? `Not available: ${r.reasons.join(" ")}` : r.status === "untested" ? "Untested with your current changes" : null;
  const ing = swapIngredient(r.compare.before.recipe, r.option, r.title);
  return `<li><button type="button" class="swap-row${flags.length ? " is-flagged" : ""}" data-action="preview" data-args="${args([r.option])}" aria-label="${esc(r.aria)}" aria-describedby="${id}">
    ${ingredientAvatar(ing.id, ing.name)}
    <span class="swap-row__text" id="${id}">
      ${flags.length ? `<span class="swap-row__flag flag">Adds ${esc(flagNames(flags))}, which you avoid. Check the label.</span>` : ""}
      <span class="swap-row__title">${esc(r.title)}</span>
      ${r.detail ? `<span class="swap-row__detail">${esc(r.detail)}</span>` : ""}
      ${r.met?.length ? `<span class="swap-row__goals">${r.met.map((m) => `<span class="pill pill--good">${esc(goalText(m))}</span>`).join("")}</span>` : r.outcome ? `<span class="swap-row__outcome">${esc(r.outcome)}</span>` : ""}
      ${cost.length ? `<span class="swap-row__cost">${esc(cost.join(" · "))}</span>` : ""}
      ${r.replaces.length ? `<span class="swap-row__state">Replaces: ${esc(r.replaces.join(", "))}</span>` : ""}
      ${st ? `<span class="swap-row__state">${esc(st)}</span>` : ""}
    </span>
    ${icon("next", "icon swap-row__go")}
  </button></li>`;
}

// ------------------------------------------------------------ Home
// Home helps decide what to cook: a few recommendations worked out from Profile
// (recommend() in the engine), dishes to fall back on, and a way into the full list.

/** Well-known home-style dishes with a photo. Shown when there's no cooking history yet. */
const CLASSICS = ["chana-palak", "paneer-butter-masala", "pav-bhaji", "aloo-paratha", "punjabi-kadhi", "goat-curry"];

const original = (r) => ({ portions: openPortions(r), applied: [], versionKey: null });
/** Time and servings, set as two quiet facts. */
function metaLine(mins, portions) {
  return `<span class="meta-line">${mins ? `<span class="meta-line__item">${icon("clock", "icon icon--meta")}${esc(minutes(mins))}</span>` : ""}<span class="meta-line__item">${esc(plural(portions, "serving"))}</span></span>`;
}
function recipeRow(r) {
  const p = dishPhoto(r.id);
  return `<li><button type="button" class="row${p ? " row--thumb" : ""}" data-action="open" data-args="${args([r.id])}">
    <span class="row__text"><span class="row__title">${esc(r.title)}</span><span class="row__sub">${esc(r.subtitle)}</span>${metaLine(r.minutes, openPortions(r))}${cardFlag(r, original(r))}</span>
    ${p ? `<span class="thumb" data-initial="${ini(r.title)}">${photo({ ...p, alt: "" }, { sizes: "80px" })}</span>` : `<span class="thumb is-missing" data-initial="${ini(r.title)}" aria-hidden="true"></span>`}
  </button></li>`;
}

const rec_personalised = () => !!(state.goals.length || avoid().length);
const flagLabels = (keys) => listText(keys.map((k) => (String(k).startsWith("term:") ? k.slice(5) : ALLERGEN_FAMILIES.find((f) => f.key === k)?.label ?? k)));

/** The short reason as pills: what a suggested change adds, with its ingredient circle. */
function recPills(it) {
  const pills = [];
  if (it.option) {
    const ing = swapIngredient(it.recipe, it.option, it.version ?? "");
    // The change in plain words, as the recipe's Adapt card lists it, not the version's written name.
    const lines = changeLines(it.recipe, compare(it.recipe, { portions: it.portions, applied: [], versionKey: null }, it.option));
    const what = it.adapted ? `Can be made without ${flagNames(it.flagged)}` : `${lines[0].text}${lines.length > 1 ? ` · ${lines.length - 1} more` : ""}`;
    // The photo is what goes in (tofu), never what's left out: a paneer photo beside "without dairy" contradicts the words.
    const pic = { id: lines[0].item ?? ing.id, name: lines[0].item ? shortLabel(lines[0].item) : ing.name };
    pills.push(`<span class="pill pill--change">${ingredientAvatar(pic.id, pic.name, { size: "xs" })}<span>${esc(what)}</span></span>`);
  }
  for (const m of it.met ?? []) pills.push(`<span class="pill pill--good">${esc(goalText(m))}</span>`);
  if (!it.met?.length && state.goals.length && it.value != null) {
    const g = toGoals(state.goals)[0];
    pills.push(`<span class="pill">≈${esc(g.unit === "kcal" ? String(Math.round(it.value / 10) * 10) : String(Math.round(it.value)))} ${esc(g.unit === "min" ? "min" : g.unit === "kcal" ? "kcal" : `g ${g.key}`)}</span>`);
  }
  return pills.length ? `<span class="pills">${pills.join("")}</span>` : "";
}

/** One recommendation: the dish, why in a pill or two, then time and servings. The first carries a photo. */
function recItem(it, i, lead) {
  const p = dishPhoto(it.recipe.id);
  const big = lead && p;
  const personal = rec_personalised();
  return `<li><button type="button" class="rec${big ? " rec--lead" : " rec--thumb"}" data-action="openRec" data-args="${args([i])}">
    ${big ? `<span class="media media--wide" data-initial="${ini(it.recipe.title)}">${photo({ ...p, alt: "" }, { eager: true })}</span>` : ""}
    <span class="rec__text">
      <span class="rec__title">${esc(it.recipe.title)}</span>
      ${personal ? recPills(it) : `<span class="rec__why">${esc(it.recipe.subtitle)}</span>`}
      ${metaLine(it.minutes, it.portions)}
    </span>
    ${big ? "" : p ? `<span class="thumb" data-initial="${ini(it.recipe.title)}">${photo({ ...p, alt: "" }, { sizes: "80px" })}</span>` : `<span class="thumb is-missing" data-initial="${ini(it.recipe.title)}" aria-hidden="true"></span>`}
  </button></li>`;
}

function homeRecs() {
  return recommend({ focus: focusNutrient(), flags: avoid(), portionsFor: (r) => openPortions(r) });
}

/** Icons for goals, so the preferences shaping Home read at a glance. */
const GOAL_ICON = { protein: "protein", fiber: "leaf", lighter: "flame", "less-fat": "drop", quicker: "clock" };
/** How Home orders the picks: by the first goal, in GOALS order (see recommend()). */
const SORT_NOTE = { protein: "Most protein per serving first.", fiber: "Most fiber per serving first.", lighter: "Fewest calories per serving first.", "less-fat": "Least fat per serving first.", quicker: "Quickest first." };

function recommendations(rec) {
  const goals = GOALS.filter((g) => state.goals.includes(g.id));
  const prefs = [
    ...goals.map((g) => ({ ic: GOAL_ICON[g.id], text: g.label })),
    ...avoid().map((k) => ({ ic: "avoid", text: `No ${flagLabels([k])}` })),
  ];
  const left = rec.excluded.length ? `${plural(rec.excluded.length, "dish", "dishes")} left out for what you avoid. ` : "";
  return `<section class="section recs" aria-labelledby="recs-h">
    <div class="section__head">
      <h2 class="h2" id="recs-h">${rec.personalised ? "Picked for you" : "Good places to start"}</h2>
      ${btn(rec.personalised ? "Edit" : "Set preferences", "editPrefs", { kind: "link", id: "prefs-edit" })}
    </div>
    ${rec.personalised
      ? `<ul class="prefs" aria-label="Picked using your preferences">${prefs.map((x) => `<li class="prefs__item">${icon(x.ic, "icon prefs__icon")}${esc(x.text)}</li>`).join("")}</ul>
         ${goals.length ? `<p class="prefs__note">${esc(SORT_NOTE[goals[0].id])}</p>` : ""}`
      : `<p class="section__note">Pick goals to sort these for you.</p>`}
    ${rec.items.length
      ? `<ol class="recs__list">${rec.items.map((it, i) => recItem(it, i, i === 0)).join("")}</ol>`
      : `<p class="body">Every dish lists something you avoid. Browse all recipes to see them marked.</p>`}
    ${avoid().length ? `<p class="section__note">${esc(left)}Always check labels.</p>` : ""}
  </section>`;
}

/** Your own cooking and saved versions, newest first; one per dish and version. */
function cookAgain() {
  const seen = new Set();
  const recs = [
    ...state.batches.filter((b) => b.cooked).map((b) => ({ recipeId: b.recipeId, portions: b.plannedPortions, applied: b.applied ?? [], versionKey: b.versionKey ?? null, at: b.cookedAt ?? b.savedAt, how: "Cooked" })),
    ...state.saved.map((f) => ({ recipeId: f.recipeId, portions: f.portions, applied: f.applied ?? [], versionKey: f.versionKey ?? null, at: f.updatedAt ?? f.savedAt, how: "Saved", savedId: f.id })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return recs.filter((x) => {
    const k = `${x.recipeId}|${[...x.applied].sort().join(",")}|${x.versionKey}`;
    if (seen.has(k) || !getRecipe(x.recipeId)) return false;
    seen.add(k); return true;
  }).slice(0, 6);
}

function shelf(rec) {
  const mine = cookAgain();
  if (mine.length) {
    return `<section aria-labelledby="shelf-h" class="section">
      <h2 class="h2" id="shelf-h">Cook again</h2>
      <ul class="shelf">${mine.map((x, i) => {
        const r = getRecipe(x.recipeId);
        const st = { portions: x.portions, applied: x.applied, versionKey: x.versionKey };
        return `<li><button type="button" class="tile" data-action="openMine" data-args="${args([i])}">
          ${cardImage(r.id, r.title)}
          <span class="tile__name">${esc(r.title)}</span>
          <span class="tile__meta">${esc(versionLabel(r, st))}</span>
          <span class="tile__meta">${esc(`${x.how} ${date(x.at)}`)}</span>${cardFlag(r, st)}
        </button></li>`;
      }).join("")}</ul>
    </section>`;
  }
  const shown = new Set(rec.items.map((it) => it.recipe.id));
  const list = CLASSICS.map(getRecipe).filter((r) => isPublished(r) && dishPhoto(r.id) && !shown.has(r.id) && !recipeFlags(r, original(r)).length);
  if (list.length < 2) return ""; // a shelf of one isn't a choice; Browse all covers it
  return `<section aria-labelledby="shelf-h" class="section">
    <h2 class="h2" id="shelf-h">Everyday classics</h2>
    <ul class="shelf">${list.map((r) => `<li><button type="button" class="tile" data-action="open" data-args="${args([r.id])}">
      ${cardImage(r.id, r.title)}
      <span class="tile__name">${esc(r.title)}</span>${metaLine(r.minutes, openPortions(r))}
    </button></li>`).join("")}</ul>
  </section>`;
}

function screenHome(e) {
  const q = e.query ?? "";
  const results = q.trim() ? searchRecipes(q) : null;
  const rec = results ? null : homeRecs();
  return `<div class="screen screen--root">
    <h1 class="h1" tabindex="-1">${state.name ? `Hi ${esc(state.name)}, what do you feel like cooking?` : "What do you feel like cooking?"}</h1>
    <div class="search" role="search">
      <div class="search__field">${icon("search")}<input id="search" type="search" autocomplete="off" placeholder="Chana, dal, paneer…" value="${esc(q)}" data-input="search" aria-label="Search dishes" aria-describedby="search-count"></div>
    </div>
    ${results ? `<section aria-labelledby="results-h" class="section">
        <h2 class="h2" id="results-h"><span id="search-count" aria-live="polite">${results.length ? plural(results.length, "dish", "dishes") : "No dishes found"}</span></h2>
        ${results.length ? `<ul class="rows">${results.map(recipeRow).join("")}</ul>`
          : `<p class="body">Nothing matches “${esc(q.trim())}”. Try a dish name or an ingredient, like chana or paneer.</p>
             <div class="actions actions--row">${btn("Clear search", "clearSearch")}${btn(`See all ${PUBLISHED.length} recipes`, "allRecipes", { kind: "quiet" })}</div>`}
      </section>`
      : `${recommendations(rec)}
      ${shelf(rec)}
      <button type="button" class="browse" data-action="allRecipes" data-args="[]"><span>Browse all recipes</span><span class="browse__count">${PUBLISHED.length}</span>${icon("next")}</button>
      <span id="search-count" hidden></span>`}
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
  const focus = focusNutrient();
  // A change that leaves out what someone flags is a requirement and comes first. Otherwise,
  // on the original, one optional change: the one Home suggested, else the recipe's own.
  const required = flagAlternative(recipe, cur, avoid());
  const suggested = isOriginal && e.suggest ? (() => { try { const r = rowFor(recipe, cur, e.suggest, focus); return r.status === "supported" ? r : null; } catch { return null; } })() : null;
  const opp = required ? null : isOriginal ? suggested ?? opportunity(recipe, cur, focus) : null;
  const adaptedNote = e.adaptedFor && JSON.stringify([...cur.applied].sort()) === JSON.stringify([...e.adaptedFor.applied].sort())
    ? `Changed to leave out ${listText(e.adaptedFor.labels)}, which you avoid. Undo shows the original. Packaged ingredients can still contain it, so check the label.` : null;
  const p = dishPhoto(recipe.id);
  const includes = includesShort(derived);
  const saved = findFavorite(state.saved, { recipeId: recipe.id, ...cur });
  const allergens = allergenItems(derived);
  const noun = pot.kind === "fixture";
  const missing = ["protein", "fiber", "kcal", "carbs", "fat"].filter((n) => per[n].mid == null);
  const rangeRows = ["protein", "fiber", "kcal", "fat"].map((n) => range(per[n], n) ? `${NUTRIENT_LABEL[n]} ${range(per[n], n)}` : null).filter(Boolean);
  const saveBtn = btn(saved ? "Saved" : "Save recipe", "save", { kind: "secondary", ic: saved ? "bookmark-filled" : "bookmark", attrs: `${blocked ? "disabled" : ""} ${saved ? 'aria-describedby="saved-hint"' : ""}` });
  const cookBtn = (wide) => btn("Start cooking", "cook", { kind: "primary", id: "start-cooking", ic: "pot", attrs: `${blocked ? "disabled" : ""} ${wide ? 'data-wide="1"' : ""}` });
  const card = required ? adaptCard(recipe, required, { required: flaggedIn(derived, avoid()) }) : opp ? adaptCard(recipe, opp) : null;
  const exploreBtn = btn(card ? "Other ways to adapt" : "Adapt recipe", "swaps", { kind: "secondary", ic: "swap", id: "explore-swaps" });
  return `${appbar(e.fromSaved ? "Saved version" : "Recipe")}
  ${p ? `<figure class="hero"><span class="media media--wide" data-initial="${ini(recipe.title)}">${photo(p, { eager: true })}</span></figure>` : ""}
  <div class="screen">
    <h1 class="h1" tabindex="-1">${esc(recipe.title)}</h1>
    <p class="version-line" id="version-line" tabindex="-1">
      <span class="strong">${esc(derived.label)}</span>${minutes(derived.minutes) ? ` <span class="dot">·</span> ${icon("clock", "icon icon--inline")}${esc(minutes(derived.minutes))}` : ""}
      ${check.status === "untested" ? ` <span class="tag">Untested combination</span>` : ""}
    </p>
    ${check.status === "untested" ? `<p class="note">Not written to be used together: ${esc(check.untested.map(lowerFirst).join("; "))}.</p>` : ""}
    ${blocked ? `<p class="warn" role="alert">${esc(check.reasons.join(" "))}</p>` : ""}
    ${adaptedNote ? `<p class="note" id="flag-note">${esc(adaptedNote)}</p>` : flagCallout(derived)}
    ${servingsControl(e, recipe, derived)}

    <section class="decide" aria-label="Adapt or cook">
      ${card ?? ""}
      ${!isOriginal && !required ? adaptedCard(recipe, e) : ""}
      ${isOriginal && focus && !card ? `<p class="note">No change here meets your goals. It's good as written.</p>` : ""}
      ${isOriginal
        ? `${exploreBtn}<div class="pair">${cookBtn(false)}${saveBtn}</div>`
        : `${cookBtn(true)}${saveBtn}`}
      ${saved ? `<p class="note" id="saved-hint">This version at ${plural(e.portions, "serving")} is in Saved.</p>` : ""}
      ${status(e.note, "save-status")}
      <div class="jumps" role="group" aria-label="Jump to">${btn("Ingredients", "jump", { kind: "link", a: ["ing-h"] })}${btn("Method", "jump", { kind: "link", a: ["method-h"] })}</div>
    </section>

    <section class="block" aria-labelledby="nut-h">
      <div class="block__head"><h2 class="h2" id="nut-h">Estimated per serving</h2>${includes ? `<span class="block__aside">${esc(includes)}</span>` : ""}</div>
      <dl class="nums">${numRows(per, ["protein", "fiber", "kcal"])}</dl>
      <details class="disclosure"><summary>Carbs and fat</summary><dl class="nums">${numRows(per, ["carbs", "fat"])}</dl></details>
      <p class="note"><span class="tag">Estimate</span> Not measured. Use it to compare versions, not to track intake.</p>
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


// ------------------------------------------------------------ Adapt card
// The recipe's one suggested adaptation, before and after it's applied. Built from the
// comparison itself: each swap as a plain line ("Use tofu instead of paneer"), grouped by
// what it leaves out, then what it does for your goals and what it costs, then one action.

/** Plain lines for a change: one per ingredient swapped, added or left out, grouped by the family it leaves out. */
function changeLines(recipe, c) {
  const slotItem = (slot) => recipe.raw.ingredients?.find((i) => i.slot === slot)?.item ?? null;
  const rowOf = (slot) => c.rows.find((r) => r.slot === slot);
  const amt = (l) => (l?.entries?.length ? l.entries.map((x) => qty(x.qty, x.unit)).join(" + ") : null);
  const qtyOf = (slot, item) => { const r = rowOf(slot); const e = r?.after?.entries?.find((x) => x.itemId === item); if (!e) return null; const now = qty(e.qty, e.unit); const was = amt(r.before); return was && r.before.entries[0].unit === e.unit && r.before.entries[0].qty !== e.qty && r.before.entries[0].itemId !== item ? `${now}, was ${was}` : now; };
  const leaves = (oldId, newId) => { const gone = (ITEMS[oldId]?.contains ?? []).filter((f) => !(ITEMS[newId]?.contains ?? []).includes(f)); return gone[0] ?? null; };
  const swaps = c.newSwaps.length ? c.newSwaps : [];
  const lines = []; const seen = new Set();
  for (const s of swaps) {
    if (s.replace && slotItem(s.replace.slot) && s.replace.with?.[0]) {
      const old = slotItem(s.replace.slot); const nw = s.replace.with[0].item; seen.add(s.replace.slot);
      lines.push({ item: nw, text: `Use ${shortLabel(nw)} instead of ${shortLabel(old)}`, qty: qtyOf(s.replace.slot, nw), group: leaves(old, nw) });
    } else if (s.add?.length) {
      for (const a of s.add) { const r = c.rows.find((x) => x.after?.entries?.some((e) => e.itemId === a.item)); seen.add(r?.slot); lines.push({ item: a.item, text: `Add ${shortLabel(a.item)}`, qty: r ? amt({ entries: r.after.entries.filter((e) => e.itemId === a.item) }) : null, group: null }); }
    } else if (s.omit && slotItem(s.omit)) {
      seen.add(s.omit); lines.push({ item: slotItem(s.omit), text: `Leave out ${shortLabel(slotItem(s.omit))}`, qty: null, group: (ITEMS[slotItem(s.omit)]?.contains ?? [])[0] ?? null, out: true });
    }
  }
  // Amount-only rules ("More paneer or tofu"): their own line, unless a swap above already shows the new amount.
  for (const s of swaps.filter((x) => !x.replace && !x.add?.length && !x.omit)) {
    for (const a of s.adjust ?? []) {
      if (seen.has(a.slot)) { const l = lines.find((x) => x.qty && rowOf(a.slot)?.after?.entries?.some((e) => e.itemId === x.item)); if (l) { const r = rowOf(a.slot); l.qty = `${amt(r.after)}, was ${amt(r.before)}`; } continue; }
      const r = rowOf(a.slot); const item = r?.after?.entries?.[0]?.itemId ?? slotItem(a.slot);
      if (!r || !item) continue;
      seen.add(a.slot);
      lines.push({ item, text: `Use ${a.factor > 1 ? "more" : "less"} ${shortLabel(item)}`, qty: `${amt(r.after)}, was ${amt(r.before)}`, group: null });
    }
  }
  if (!lines.length) lines.push({ item: null, text: c.option.kind === "version" ? versionLabel(recipe, c.target) : changeSummary(c).short, qty: null, group: null });
  return lines;
}

/** What a change does for your goals (filled) and what it costs (outlined; dashed when it adds an allergen family). */
function changeFacts(c, focus) {
  const met = goalsMet(c, focus);
  const dm = c.after.minutes != null && c.before.minutes != null ? c.after.minutes - c.before.minutes : null;
  const avoided = (family) => state.flags.some((k) => ALLERGEN_FAMILIES.find((f) => f.key === k)?.label === family);
  let gains = met.filter((m) => m.goal.id !== "quicker" || !dm).map((m) => ({ text: goalText(m) }));
  if (met.some((m) => m.goal.id === "quicker")) gains.push({ text: `${Math.abs(dm)} min quicker` });
  if (!met.length) {
    const n = ["protein", "fiber"].filter((k) => (gainOf(c, k) ?? 0) >= 0.5).sort((a, b) => gainOf(c, b) - gainOf(c, a))[0];
    if (n) gains = [{ text: `${delta(gainOf(c, n), "g")} ${n}` }];
  }
  const costs = [
    dm > 0 ? { ic: "clock", text: `${dm} min longer` } : null,
    dm < 0 && !met.some((m) => m.goal.id === "quicker") ? { ic: "clock", text: `${-dm} min quicker` } : null,
    ...c.newSwaps.filter((s) => s.planAhead).slice(0, 1).map(() => ({ ic: "info", text: "Plan a day ahead" })),
    ...c.disclosure.introduced.map((x) => ({ text: `Adds ${x.family}`, flag: true, warn: avoided(x.family) })),
  ].filter(Boolean);
  return { met, gains, costs };
}

const factChips = (xs, cls) => xs.map((x) => `<li class="fact ${cls}${x.flag ? " fact--flag" : ""}${x.warn ? " fact--warn" : ""}">${x.ic ? icon(x.ic, "icon fact__icon") : ""}${esc(x.text)}</li>`).join("");
const GOAL_WORDS = { protein: "more protein", fiber: "more fiber", lighter: "fewer calories", "less-fat": "less fat", quicker: "less time" };

function linesList(lines) {
  const groups = [...new Set(lines.map((l) => l.group))];
  const named = groups.length > 1 || (groups[0] != null && lines.length > 1);
  const label = (g) => (g ? `Without ${ALLERGEN_FAMILIES.find((f) => f.key === g)?.label ?? g}` : "Also");
  const li = (l) => `<li class="adapt__line${l.out ? " is-out" : ""}">${ingredientAvatar(l.item, l.text.replace(/^(Use|Add|Leave out) (more |less )?/, ""), { size: "sm" })}<span class="adapt__text">${esc(l.text)}</span>${l.qty ? `<span class="adapt__qty">${esc(l.qty)}</span>` : ""}</li>`;
  return named
    ? groups.map((g) => `<div class="adapt__group"><p class="adapt__glabel">${esc(label(g))}</p><ul class="adapt__lines">${lines.filter((l) => l.group === g).map(li).join("")}</ul></div>`).join("")
    : `<ul class="adapt__lines">${lines.map(li).join("")}</ul>`;
}

/**
 * The suggested adaptation, before it's applied: what changes, why it suits your goals or
 * what you avoid, the tradeoffs, and one action that applies it (Undo brings the original back).
 */
function adaptCard(recipe, row, { required = null } = {}) {
  const focus = focusNutrient();
  const c = row.compare;
  const lines = changeLines(recipe, c);
  const { met, gains, costs } = changeFacts(c, focus);
  const why = required
    ? `Leaves out ${flagNames(required)}, which you avoid. Packaged ingredients can still contain it, so check the label.`
    : met.length ? `Suits your goals: ${listText(met.map((m) => GOAL_WORDS[m.goal.id]))}.`
    : focus ? "A change written for this dish. It doesn't meet your goals by itself." : "A change written for this dish.";
  const n = lines.length;
  return `<section class="adapt" aria-labelledby="adapt-h">
    <h2 class="h2" id="adapt-h">Adapt this recipe</h2>
    <p class="adapt__why">${esc(why)}</p>
    ${gains.length ? `<div class="adapt__facts"><p class="adapt__label">Per serving</p><ul class="facts-row">${factChips(gains, "fact--good")}</ul></div>` : ""}
    ${costs.length ? `<div class="adapt__facts"><p class="adapt__label">Tradeoffs</p><ul class="facts-row">${factChips(costs, "")}</ul></div>` : ""}
    <div class="adapt__changes"><p class="adapt__label">${n === 1 ? "The change" : `${n} changes`}</p>${linesList(lines)}</div>
    <div class="adapt__actions">
      <button type="button" class="btn btn--primary" id="adapt-apply" data-action="adapt" data-args="${args([c.option])}">${n === 1 ? "Apply this change" : "Apply these changes"}</button>
      <button type="button" class="btn btn--link" data-action="preview" data-args="${args([c.option])}">See full preview</button>
    </div>
    <p class="note adapt__hint">Changes the ingredients and method below. Undo brings the original back.</p>
  </section>`;
}

/** After applying: what this version changes from the original, with Undo and Edit changes. */
function adaptedCard(recipe, e) {
  const cur = rs(e);
  const base = { portions: cur.portions, applied: [], versionKey: null };
  const c = compare(recipe, base, { kind: "state", applied: cur.applied, versionKey: cur.versionKey });
  const lines = changeLines(recipe, c);
  const { gains, costs } = changeFacts(c, focusNutrient());
  return `<section class="adapt adapt--done" aria-labelledby="adapt-h" id="adapt-done" tabindex="-1">
    <h2 class="h2 adapt__title" id="adapt-h">${icon("check", "icon adapt__check")}Adapted</h2>
    <p class="adapt__why">The ingredients and method below now include these changes. Compared with the original, per serving:</p>
    ${gains.length || costs.length ? `<ul class="facts-row" aria-label="Compared with the original">${factChips(gains, "fact--good")}${factChips(costs, "")}</ul>` : ""}
    ${linesList(lines)}
    <div class="adapt__actions">
      ${e.undo?.length ? `<button type="button" class="btn btn--secondary btn--with-icon" data-action="undo" data-args="[]">${icon("undo")}<span>Undo</span></button>` : `<button type="button" class="btn btn--secondary" data-action="revertOriginal" data-args="[]">Back to original</button>`}
      <button type="button" class="btn btn--link" data-action="swaps" data-args="[]">Edit changes</button>
    </div>
  </section>`;
}

// ------------------------------------------------------------ Explore swaps

const CHANGE_GROUPS = [
  { kind: "add", label: "Add an ingredient" },
  { kind: "replace", label: "Replace an ingredient" },
  { kind: "omit", label: "Leave something out" },
  { kind: "adjust", label: "Change amounts" },
];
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
  const focus = focusNutrient();
  const { singles, bundles, inUse } = swapRows(recipe, cur, focus);
  const all = [...singles, ...bundles];
  const avail = FILTERS.filter((f) => f.id === "all" || all.some((r) => r.reasonsFor.includes(f.id)));
  const filter = avail.some((f) => f.id === t.filter) ? t.filter : "all";
  const keep = (r) => filter === "all" || r.reasonsFor.includes(filter);
  const r0 = rankForFocus(singles.filter(keep), focus);
  const ranked = { matches: flaggedLast(r0.matches), others: flaggedLast(r0.others) };
  const bundleRows = flaggedLast(bundles.filter(keep));
  const ask = t.ask ? ingredientAnswer(recipe, cur, t.ask) : null;
  const label = versionLabel(recipe, cur);
  // Group by what the change does, so adding, replacing, leaving out and changing amounts
  // aren't all called a swap.
  const kindOf = (r) => (r.option.kind === "swap" ? changeKind(getSwap(r.option.id)) : "replace");
  const groups = CHANGE_GROUPS.map((g) => ({ ...g, rows: ranked.others.filter((r) => kindOf(r) === g.kind) })).filter((g) => g.rows.length);
  return `${appbar("Adapt", { close: "Close, keep the current recipe" })}
  <div class="screen">
    <h1 class="h1" tabindex="-1">Adapt ${esc(lowerFirst(recipe.title))}</h1>
    <p class="meta">Now: ${esc(label)} · ${plural(e.portions, "serving")}</p>
    ${avail.length > 2 ? `<div class="chips" role="group" aria-label="Filter changes">${avail.map((f) => `<button type="button" class="chip" data-action="filter" data-args="${args([f.id])}" aria-pressed="${f.id === filter}">${esc(f.label)}</button>`).join("")}</div>` : ""}

    ${inUse.length ? `<section class="section" aria-labelledby="inuse-h"><h2 class="h2" id="inuse-h">Your changes</h2>
      <ul class="applied">${inUse.map((u) => {
        const ing = u.id === "version" ? { id: null, name: u.name } : swapIngredient(recipe, { kind: "remove", id: u.id }, u.name);
        // With one change, removing it is just the original, so it goes straight back. With
        // more, removing one makes a new version, so it opens a preview first.
        const only = inUse.length === 1;
        const act = only ? `data-action="revertOriginal" data-args="[]"` : `data-action="preview" data-args="${args([{ kind: "remove", id: u.id }])}"`;
        return `<li class="applied__row">${ingredientAvatar(ing.id, ing.name)}<span class="applied__name">${esc(u.title ?? u.name)}</span>
          <button type="button" class="btn btn--secondary btn--sm btn--with-icon" ${act} aria-label="${esc(only ? `Undo ${lowerFirst(u.title ?? u.name)} and go back to the original` : u.aria)}">${icon("minus")}<span>${only ? "Undo" : "Remove"}</span></button></li>`;
      }).join("")}</ul>
      ${inUse.length === 1 ? `<p class="note">Undo goes straight back to the original.</p>` : ""}</section>` : ""}

    ${focus ? `<section class="section" aria-labelledby="focus-h"><h2 class="h2" id="focus-h">For your goals</h2>
      ${ranked.matches.length ? `<ul class="swap-list">${ranked.matches.map((r) => swapRow(r)).join("")}</ul>`
        : `<p class="note">No change here meets ${esc(goalsText())}${filter !== "all" ? " under this filter" : ""}.</p>`}</section>` : ""}

    ${groups.map((g) => `<section class="section" aria-labelledby="g-${g.kind}-h"><h2 class="h2" id="g-${g.kind}-h">${g.label}</h2>
      <ul class="swap-list">${g.rows.map((r) => swapRow(r)).join("")}</ul></section>`).join("")}

    ${bundleRows.length ? `<section class="section" aria-labelledby="bundles-h"><h2 class="h2" id="bundles-h">Combinations</h2>
      <p class="note">Written to be used together.${cur.applied.length ? " Choosing one replaces the changes it doesn't include." : ""}</p>
      <ul class="swap-list">${bundleRows.map((r) => swapRow(r)).join("")}</ul></section>` : ""}

    ${!singles.length && !bundles.length ? `<p class="body">No changes are written for this dish yet. It's ready to cook as written.</p>` : ""}

    ${recipe.model === "catalogue" ? `<section class="section" aria-labelledby="ask-h"><h2 class="h2" id="ask-h">Replace a specific ingredient</h2>
      <label class="label label--quiet" for="ask">Ingredient</label>
      <select id="ask" class="select" data-change="ask">
        <option value="">Choose an ingredient</option>
        ${recipe.raw.ingredients.map((i) => `<option value="${esc(i.slot)}" ${t.ask === i.slot ? "selected" : ""}>${esc(ITEMS[i.item]?.name ?? i.item)}</option>`).join("")}
      </select>
      ${ask ? `<div class="answer" aria-live="polite">
        ${ask.rows.length ? `<ul class="swap-list">${flaggedLast(ask.rows).map((r) => swapRow(r, { prefix: "ask" })).join("")}</ul>` : ""}
        ${ask.notes.map((n) => `<p class="body">${n.label ? `<span class="strong">${esc(n.label)}:</span> ` : ""}${esc(n.text)}${n.link ? ` ${btn(esc(n.link.label), "open", { kind: "link", a: [n.link.id] })}` : ""}</p>`).join("")}
        ${!ask.rows.length && !ask.notes.length ? `<p class="body">No replacement for ${esc(ask.name)} is written yet.</p>` : ""}
      </div>` : ""}
    </section>` : ""}

    <p class="note section">Not kitchen-tested yet. Figures are estimates.</p>
  </div>`;
}

// ------------------------------------------------------------ Preview

/**
 * The change as pictures: the dish plus what's added, the ingredient and its replacement,
 * or the dish minus what's left out. Decorative; the heading says the same in words.
 */
function changeVisual(recipe, c) {
  const s = c.option.kind === "bundle" ? getSwap(c.bundle?.swaps?.[0]) : c.option.kind === "swap" || c.option.kind === "remove" ? getSwap(c.option.id) : null;
  const dish = dishPhoto(recipe.id);
  const item = (inner, label, cls = "") => `<span class="cv__item ${cls}">${inner}<span class="cv__label">${esc(label)}</span></span>`;
  const dishItem = dish ? item(`<span class="cv__dish" data-initial="${ini(recipe.title)}">${photo({ ...dish, alt: "" }, { sizes: "72px" })}</span>`, recipe.title) : "";
  const ing = (id, cls = "") => item(ingredientAvatar(id, ITEMS[id]?.name ?? id, { size: "lg" }), upperFirst(ITEMS[id]?.short ?? ITEMS[id]?.name ?? id), cls);
  const slotItem = (slot) => recipe.raw.ingredients?.find((i) => i.slot === slot)?.item ?? null;
  const removing = c.option.kind === "remove";
  let parts = null;
  if (s?.replace && slotItem(s.replace.slot) && s.replace.with?.[0]) parts = removing ? [ing(s.replace.with[0].item, "is-out"), "→", ing(slotItem(s.replace.slot))] : [ing(slotItem(s.replace.slot), "is-out"), "→", ing(s.replace.with[0].item)];
  else if (s?.add?.[0]) parts = [dishItem, removing ? "−" : "+", ing(s.add[0].item, removing ? "is-out" : "")];
  else if (s?.omit && slotItem(s.omit)) parts = removing ? [dishItem, "+", ing(slotItem(s.omit))] : [dishItem, "−", ing(slotItem(s.omit), "is-out")];
  if (!parts || !parts[0]) return dish ? `<div class="cv" aria-hidden="true">${dishItem}</div>` : "";
  return `<div class="cv" aria-hidden="true">${parts.map((x) => (x.length === 1 ? `<span class="cv__op">${x}</span>` : x)).join("")}</div>`;
}

/** A difference as a short signed figure, "+7 g", "−120 kcal", "+15 min". */
function delta(d, unit) {
  if (d == null) return null;
  const v = unit === "kcal" ? Math.round(d / 10) * 10 : Math.round(d);
  return v === 0 ? "Same" : `${v > 0 ? "+" : "−"}${Math.abs(v)} ${unit}`;
}

/** Two bars for one figure: hatched for now, solid for the change, with the values at the end. */
function pairBars(label, a, b, unit, { aria } = {}) {
  if (a == null && b == null) return `<div class="mb"><div class="mb__head"><span class="mb__label">${esc(label)}</span><span class="mb__na">Unavailable</span></div></div>`;
  const max = Math.max(a ?? 0, b ?? 0) || 1;
  const w = (v) => (v == null ? 0 : ((v / max) * 100).toFixed(1));
  const fmt = (v) => (v == null ? "—" : unit === "kcal" ? `${Math.round(v / 10) * 10}` : `${Math.round(v)}`);
  const d = a == null || b == null ? null : delta(b - a, unit);
  return `<div class="mb" role="img" aria-label="${esc(aria ?? `${label}: ${fmt(a)} to ${fmt(b)} ${unit}`)}">
    <div class="mb__head"><span class="mb__label">${esc(label)}</span>${d ? `<span class="mb__delta">${esc(d)}</span>` : ""}</div>
    <div class="mb__row"><span class="mb__track"><span class="bar__fill bar__fill--a" style="width:${w(a)}%"></span></span><span class="mb__val">${fmt(a)}</span></div>
    <div class="mb__row"><span class="mb__track"><span class="bar__fill bar__fill--b" style="width:${w(b)}%"></span></span><span class="mb__val">${fmt(b)} <span class="unit">${esc(unit)}</span></span></div>
  </div>`;
}

function screenPreview(t) {
  const e = recEntry();
  const recipe = getRecipe(e.recipeId);
  const cur = rs(e);
  const focus = focusNutrient();
  const row = rowFor(recipe, cur, t.option, focus);
  const c = row.compare;
  const blocked = c.check.status === "blocked";
  const nameA = versionLabel(recipe, cur) === "Original" ? "Original" : "Now";
  const nameB = c.option.kind === "remove" ? "Without it" : "With this change";
  const goalNutrients = toGoals(focus).map((g) => g.key).filter((k) => k !== "minutes");
  const lead = goalNutrients.find((n) => gainOf(c, n) != null)
    ?? ["protein", "fiber"].filter((n) => gainOf(c, n) != null).sort((x, y) => Math.abs(gainOf(c, y)) - Math.abs(gainOf(c, x)))[0] ?? "protein";
  const shown = [...new Set([lead, "protein", "fiber", "kcal"])];
  const more = ["carbs", "fat"].filter((n) => !shown.includes(n));
  const dm = c.after.minutes != null && c.before.minutes != null ? c.after.minutes - c.before.minutes : null;
  const disc = c.disclosure;
  const avoided = (family) => state.flags.some((k) => ALLERGEN_FAMILIES.find((f) => f.key === k)?.label === family);
  const diffs = differences(c);
  const eat = diffs.filter((d) => ["Texture", "Taste", "Richness", "Acidity", "Stays the same"].includes(d.kind));
  const prep = diffs.filter((d) => ["Day before", "Before you start", "Prep and cooking", "Adjust"].includes(d.kind));
  const stepDiffs = diffs.filter((d) => ["New step", "Changed step", "Removed step"].includes(d.kind));
  const amount = (l) => (!l || l.omitted || !l.entries.length ? null : l.entries.map((x) => qty(x.qty, x.unit)).join(" + "));
  const ingOf = (r) => r.after?.entries[0] ?? r.before?.entries[0] ?? null;
  const ingName = (r) => { const x = ingOf(r); return x ? (x.itemId ? ITEMS[x.itemId]?.name ?? x.itemId : x.label) : r.slot; };
  const includes = includesShort(c.after);
  const met = goalsMet(c, focus);
  const applyLabel = c.option.kind === "remove" ? "Remove it" : c.check.status === "untested" ? "Apply untested change" : "Apply this change";
  // At a glance: what you gain, what it costs, what it adds. Good news is filled, costs are outlined.
  const lg = gainOf(c, lead);
  const glance = [
    lg != null && Math.abs(lg) >= 0.5 ? { text: `${delta(lg, "g")} ${lead}`, good: met.some((m) => m.goal.key === lead) || lg > 0 } : null,
    dm ? { text: `${delta(dm, "min")}`, ic: "clock", good: dm < 0 } : null,
    ...met.filter((m) => m.goal.key !== lead && m.goal.key !== "minutes").map((m) => ({ text: goalText(m), good: true })),
    ...disc.introduced.map((x) => ({ text: `Adds ${x.family}`, flag: true, warn: avoided(x.family) })),
    ...disc.removed.map((x) => ({ text: `No ${x}`, good: true })),
  ].filter(Boolean);
  return `${appbar("Preview", { close: "Close preview, keep the current recipe" })}
  <div class="screen screen--sheet">
    <p class="eyebrow">${esc(recipe.title)} · ${plural(e.portions, "serving")}</p>
    <h1 class="h1" tabindex="-1">${esc(c.option.kind === "remove" ? `Remove ${lowerFirst(getSwap(c.option.id) ? swapName(getSwap(c.option.id)).replace(/^Add /, "") : row.title)}` : row.title)}</h1>
    ${changeVisual(recipe, c)}
    ${glance.length ? `<ul class="glance" aria-label="At a glance">${glance.map((g) => `<li class="glance__item${g.good ? " is-good" : ""}${g.flag ? " is-flag" : ""}${g.warn ? " is-warn" : ""}">${g.ic ? icon(g.ic, "icon icon--glance") : ""}${esc(g.text)}</li>`).join("")}</ul>` : ""}
    ${row.replaces.length ? `<p class="callout"><span class="strong">Replaces:</span> ${esc(row.replaces.join(", "))}</p>` : ""}
    ${disc.introduced.some((x) => avoided(x.family)) ? `<p class="callout callout--allergen" id="allergen-note"><span class="strong">Adds something you avoid.</span> Check the label.</p>` : ""}
    ${blocked ? `<div class="warn" role="alert"><p class="strong">Can't apply this to the current recipe.</p><ul class="plain">${c.check.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div>` : ""}
    ${c.check.status === "untested" ? `<p class="warn"><span class="strong">Untested combination.</span> ${esc(c.check.untested.map(lowerFirst).join("; "))}.</p>` : ""}

    <section class="section" aria-labelledby="pv-pot-h"><h2 class="h2 h2--icon" id="pv-pot-h">${icon("pot", "icon icon--h2")}In the pot</h2>
      <ul class="pot">${c.rows.length ? c.rows.map((r) => { const x = ingOf(r); const was = amount(r.before); const now = amount(r.after); return `<li class="pot__row">
        ${ingredientAvatar(x?.itemId ?? null, ingName(r), { size: "sm" })}
        <span class="pot__name">${esc(ingName(r))}</span>
        <span class="pot__qty">${was ? `<s>${esc(was)}</s>` : `<span class="pot__new">New</span>`}${now ? ` ${esc(now)}` : ` <span class="pot__out">Left out</span>`}</span>
      </li>`; }).join("") : `<li class="pot__row"><span class="pot__name">No ingredient changes</span></li>`}</ul>
    </section>

    <section class="section" aria-labelledby="pv-num-h">
      <div class="block__head"><h2 class="h2 h2--icon" id="pv-num-h">${icon("list", "icon icon--h2")}Per serving</h2><span class="block__aside">Estimate${includes ? ` · ${esc(lowerFirst(includes))}` : ""}</span></div>
      <p class="legend" aria-hidden="true"><span><i class="sw sw--a"></i>${esc(nameA)}</span><span><i class="sw sw--b"></i>${esc(nameB)}</span></p>
      <div class="mbs">${shown.map((n) => pairBars(NUTRIENT_LABEL[n], c.perA[n]?.mid, c.perB[n]?.mid, n === "kcal" ? "kcal" : "g")).join("")}</div>
      ${more.length ? `<details class="disclosure"><summary>Carbs and fat</summary><div class="mbs">${more.map((n) => pairBars(NUTRIENT_LABEL[n], c.perA[n]?.mid, c.perB[n]?.mid, "g")).join("")}</div></details>` : ""}
    </section>

    <section class="section" aria-labelledby="pv-time-h">
      <h2 class="h2 h2--icon" id="pv-time-h">${icon("clock", "icon icon--h2")}Time</h2>
      <div class="mbs">${pairBars("Total", c.before.minutes, c.after.minutes, "min")}</div>
      ${prep.length ? `<ul class="plain">${prep.map((d) => `<li><span class="strong">${esc(d.kind)}:</span> ${esc(d.text)}</li>`).join("")}</ul>` : ""}
    </section>

    ${eat.length ? `<section class="section" aria-labelledby="pv-eat-h"><h2 class="h2 h2--icon" id="pv-eat-h">${icon("info", "icon icon--h2")}Will you like it?</h2>
      <dl class="facts facts--stack">${eat.map((d) => `<div><dt>${esc(d.kind)}${d.who ? ` · ${esc(d.who)}` : ""}</dt><dd>${esc(d.text)}</dd></div>`).join("")}</dl></section>` : ""}

    ${stepDiffs.length ? `<details class="disclosure"><summary>Method changes (${stepDiffs.length})</summary><ol class="method">${stepDiffs.map((d) => `<li><span class="diffs__kind">${esc(d.kind)}</span> ${skim(d.text)}${d.was ? `<span class="was">Was: ${esc(d.was)}</span>` : ""}</li>`).join("")}</ol></details>` : ""}
    <p class="note">Not kitchen-tested yet. Figures could be 15% higher or lower.</p>
  </div>
  <div class="sheet-actions">
    ${blocked ? "" : btn(applyLabel, "apply", { kind: "primary", id: "apply" })}
    ${btn(blocked ? "Close" : nameA === "Original" ? "Keep original" : "Keep as is", "back", { kind: "secondary" })}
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
        <dl class="nums">${numRows(per, ["protein", "fiber", "kcal"])}</dl><p class="note"><span class="tag">Estimate</span> Per container.</p></div>` : ""}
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

/** Card image: the dish photo in a 4:5 frame, or a monochrome initial when there's none. */
function cardImage(recipeId, title) {
  const p = dishPhoto(recipeId);
  return p ? `<span class="card-img" data-initial="${ini(title)}">${photo({ ...p, alt: "" }, { sizes: "(max-width: 420px) 45vw, 180px" })}</span>`
    : `<span class="card-img card-img--empty" aria-hidden="true">${ini(title)}</span>`;
}

function screenSaved() {
  const list = [...savedList()].sort((a, b) => (b.updatedAt ?? b.savedAt).localeCompare(a.updatedAt ?? a.savedAt));
  return `<div class="screen screen--root">
    <h1 class="h1" tabindex="-1">Saved</h1>
    ${list.length ? `<p class="meta">Kept at the size you saved them.</p>
      <ul class="cards">${list.map((f) => {
        const r = getRecipe(f.recipeId);
        const title = r?.title ?? f.recipeTitle;
        const st = { portions: f.portions, applied: f.applied ?? [], versionKey: f.versionKey ?? null };
        return `<li><button type="button" class="card" data-action="savedItem" data-args="${args([f.id])}">
          ${cardImage(f.recipeId, title)}
          <span class="card__name">${esc(title)}</span>
          <span class="card__change">${esc(versionOf(f))}</span>
          <span class="card__meta">${plural(f.portions, "serving")}${f.sample ? ` <span class="tag tag--demo">Demo</span>` : ""}</span>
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

function screenSavedItem(t) {
  const f = findSaved(t.id);
  if (!f) return `${appbar("Saved")}<div class="screen"><h1 class="h1" tabindex="-1">Not found</h1>${btn("Back to Saved", "back", { kind: "primary" })}</div>`;
  const r = getRecipe(f.recipeId);
  const p = dishPhoto(f.recipeId);
  const from = f.copiedFrom ? findSaved(f.copiedFrom) : null;
  const minus = `<button type="button" class="btn btn--step" data-action="copyStep" data-args="[-1]" aria-label="One fewer serving">−</button>`;
  const plus = `<button type="button" class="btn btn--step" data-action="copyStep" data-args="[1]" aria-label="One more serving">+</button>`;
  return `${appbar("Saved")}
  ${p ? `<figure class="hero"><span class="media media--wide" data-initial="${ini(r?.title ?? f.recipeTitle)}">${photo(p, { eager: true })}</span></figure>` : ""}
  <div class="screen">
    <h1 class="h1" tabindex="-1">${esc(r?.title ?? f.recipeTitle)}</h1>
    <dl class="facts">
      <div><dt>Version</dt><dd>${esc(versionOf(f))}</dd></div>
      <div><dt>Servings</dt><dd>${f.portions}</dd></div>
      <div><dt>Saved</dt><dd>${f.sample ? `<span class="tag tag--demo">Demo</span> For trying the app` : esc(date(f.savedAt))}</dd></div>
      ${from ? `<div><dt>Copied from</dt><dd>${plural(from.portions, "serving")} version</dd></div>` : ""}
    </dl>
    <div class="actions">${btn("Open this version", "openSaved", { kind: "primary" })}</div>
    <section class="block" aria-labelledby="copy-h">
      <h2 class="h2" id="copy-h">Make a different-sized copy</h2>
      <p class="note">Saves the same version at another size. This one stays at ${plural(f.portions, "serving")}.</p>
      <div class="servings">
        <label class="servings__label" for="copy-portions">Servings</label>
        <div class="stepper">${minus}<input id="copy-portions" class="stepper__input" type="text" inputmode="numeric" autocomplete="off" value="${esc(t.copyInput ?? f.portions)}" data-input="copy" ${t.copyError ? 'aria-invalid="true" aria-describedby="copy-error"' : ""}>${plus}</div>
        ${t.copyError ? `<p class="error" id="copy-error" role="alert">${esc(t.copyError)}</p>` : ""}
      </div>
      ${btn("Save copy", "copySave", { kind: "secondary" })}
      ${status(t.note, "copy-status")}
    </section>
  </div>`;
}

function screenHistory() {
  const list = allHistory();
  return `${appbar("Cooking history")}
  <div class="screen">
    <h1 class="h1" tabindex="-1">Cooking history</h1>
    <ul class="group">${list.map((b) => mediaRow(b.recipeId, `${esc(getRecipe(b.recipeId)?.title ?? b.recipeTitle)}${b.sample ? ` <span class="tag tag--demo">Demo</span>` : ""}`, versionOf(b),
      `Cooked ${date(b.cookedAt ?? b.savedAt)} · ${plural(b.plannedPortions, "serving")}${b.containers != null ? ` · ${plural(b.containers, "container")}` : ""}`, "historyItem", [b.id])).join("")}</ul>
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
    ${b.sample ? `<p class="note"><span class="tag tag--demo">Demo</span> For trying the app.</p>` : ""}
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

const chip = (label, action, arg, on, extra = "") => `<button type="button" class="chip" data-action="${action}" data-args="${args([arg])}" aria-pressed="${on}" ${extra}>${esc(label)}</button>`;
const goalChips = () => GOALS.map((g) => chip(g.label, "toggleGoal", g.id, state.goals.includes(g.id))).join("");
/** The ingredient each family's chip shows, from the shared ingredient photos; the rest show their initial. */
const FAMILY_PHOTO = { dairy: "milk", egg: "eggs", "tree-nut": "cashews", soy: "tofu", coconut: "coconut-milk" };
const flagChip = (f) => `<button type="button" class="chip chip--ing" data-action="toggleFlag" data-args="${args([f.key])}" aria-pressed="${state.flags.includes(f.key)}">${ingredientAvatar(FAMILY_PHOTO[f.key] ?? null, f.label, { size: "xs" })}${esc(upperFirst(f.label))}</button>`;
/**
 * Ingredients to flag, one set of choices: the families, anything typed, then Other ingredient,
 * which opens a search field in place. Typed ones sit with the rest and are removed by a tap too.
 */
function flagChips() {
  const other = termOpen
    ? `<span class="chip chip--search">${icon("search", "icon chip__icon")}<label class="visually-hidden" for="flag-term">Other ingredient</label><input id="flag-term" class="chip__field chip__field--wide" type="text" list="term-list" autocomplete="off" maxlength="30" placeholder="Search ingredients" value="${esc(termDraft)}" data-input="term" ${termError ? 'aria-invalid="true" aria-describedby="term-error"' : ""}><datalist id="term-list">${TERM_SUGGESTIONS.map((n) => `<option value="${esc(n)}"></option>`).join("")}</datalist><button type="button" class="chip__close" data-action="closeTerm" data-args="[]" aria-label="Close search">${icon("close", "icon")}</button></span>`
    : `<button type="button" class="chip chip--other" data-action="openTerm" data-args="[]">${icon("plus", "icon chip__icon")}Other ingredient</button>`;
  return `${ALLERGEN_FAMILIES.map(flagChip).join("")}${state.flagTerms.map(termChip).join("")}${other}`;
}
const flagError = () => (termError ? `<p class="error" id="term-error" role="alert">${esc(termError)}</p>` : "");
const linkRow = (label, action, meta = "") => `<li><button type="button" class="row row--link" data-action="${action}" data-args="[]"><span class="row__title">${esc(label)}</span><span class="row__meta">${esc(meta)}</span>${icon("next", "icon row__go")}</button></li>`;
function mediaRow(recipeId, title, sub, meta, action, a) {
  const p = dishPhoto(recipeId);
  return `<li><button type="button" class="row row--media" data-action="${action}" data-args="${args(a)}">
    ${p ? `<span class="thumb thumb--sm" data-initial="${ini(title)}">${photo({ ...p, alt: "" }, { sizes: "56px" })}</span>` : `<span class="thumb thumb--sm card-img--empty" aria-hidden="true">${ini(title)}</span>`}
    <span class="row__text"><span class="row__title">${title}</span>${sub ? `<span class="row__sub">${esc(sub)}</span>` : ""}${meta ? `<span class="row__meta">${esc(meta)}</span>` : ""}</span>
    ${icon("next", "icon row__go")}
  </button></li>`;
}
/** Ingredient names for "Add an ingredient" suggestions. Any ingredient can be added, listed or not. */
const TERM_SUGGESTIONS = [...new Set(Object.values(ITEMS).map((it) => (it.short ?? it.name.split(",")[0]).toLowerCase()))].sort();
/** The catalogue item a typed ingredient names, for its photo; null when none matches. */
function termItem(t) {
  const n = String(t).toLowerCase();
  const items = Object.entries(ITEMS);
  return items.find(([id, it]) => id.replace(/-/g, " ") === n || it.name.toLowerCase() === n || it.short?.toLowerCase() === n)?.[0]
    // "peas" → Frozen peas: a name that ends with the typed words, for the photo only
    ?? items.find(([, it]) => [it.name, it.short].some((s) => s && s.toLowerCase().split(",")[0].endsWith(` ${n}`)))?.[0] ?? null;
}
const termChip = (t) => `<button type="button" class="chip chip--ing" data-action="removeTerm" data-args="${args([t])}" aria-pressed="true" aria-label="${esc(upperFirst(t))}, flagged. Remove">${ingredientAvatar(termItem(t), t, { size: "xs" })}${esc(upperFirst(t))}${icon("close", "icon chip__x")}</button>`;

/** Default servings: As written, 2, 4, or Other, which becomes a number field in place. */
function servingsChips() {
  const custom = state.defaultServings != null && !SERVING_CHOICES.includes(state.defaultServings);
  const other = servingsEditing
    ? `<label class="visually-hidden" for="servings-other">Other number of servings</label><input id="servings-other" class="chip__field" type="text" inputmode="numeric" autocomplete="off" maxlength="2" placeholder="#" value="${custom ? state.defaultServings : ""}" data-input="servingsOther" ${servingsError ? 'aria-invalid="true" aria-describedby="servings-error"' : ""}>`
    : `<button type="button" class="chip" data-action="servingsOther" data-args="[]" aria-pressed="${custom}" ${custom ? `aria-label="Other: ${state.defaultServings} servings. Edit"` : ""}>${custom ? `Other: ${state.defaultServings}` : "Other"}</button>`;
  return `<div class="chips chips--one-line" role="group" aria-labelledby="servings-h">${SERVING_CHOICES.map((n) => chip(n == null ? "As written" : String(n), "setServings", n, !servingsEditing && state.defaultServings === n)).join("")}${other}</div>
    ${servingsError ? `<p class="error" id="servings-error" role="alert">${esc(servingsError)}</p>` : ""}`;
}

/** Goals and Ingredients to flag: the same choices in Profile and behind Home's Edit. */
const prefSections = () => `<section class="p-sec" aria-labelledby="goals-h">
      <h2 class="h2" id="goals-h">Your goals</h2>
      <p class="note">Pick any. Home and Adapt put what helps first.</p>
      <div class="chips" role="group" aria-labelledby="goals-h">${goalChips()}</div>
    </section>
    <section class="p-sec" aria-labelledby="flags-h">
      <h2 class="h2" id="flags-h">Ingredients to flag</h2>
      <p class="note">Home leaves out dishes that list them, and recipes show a way around them.</p>
      <div class="chips" role="group" aria-labelledby="flags-h">${flagChips()}</div>
      ${flagError()}
    </section>`;

function screenPrefs() {
  return `${appbar("Home")}
  <div class="screen profile">
    <h1 class="h1" tabindex="-1">Your preferences</h1>
    <p class="meta">These shape Picked for you on Home.</p>
    ${prefSections()}
    <p class="note p-foot">Saved as you choose. Settings never change a recipe you've already adapted or saved.</p>
  </div>`;
}

function screenProfile() {
  const hist = allHistory();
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

    ${prefSections()}

    <section class="p-sec" aria-labelledby="servings-h">
      <h2 class="h2" id="servings-h">Default servings</h2>
      <p class="note">For recipes you open from now on.</p>
      ${servingsChips()}
    </section>

    <section class="p-sec" aria-labelledby="history-h">
      <h2 class="visually-hidden" id="history-h">Cooking history</h2>
      <ul class="group">${linkRow("Cooking history", "history", plural(hist.length, "cook"))}</ul>
    </section>

    <section class="p-sec" aria-labelledby="about-h">
      <h2 class="h2" id="about-h">About</h2>
      <ul class="group">
        ${linkRow("How estimates work", "about")}
        ${linkRow("Allergens and labels", "labels")}
        ${linkRow("Photo credits", "credits")}
      </ul>
    </section>
    <p class="note p-foot">Settings never change a recipe you've already adapted or saved.</p>
  </div>`;
}

function screenLabels() {
  return `${appbar("About")}
  <div class="screen">
    <h1 class="h1" tabindex="-1">Allergens and labels</h1>
    <p class="body">app 01 marks allergen families only from the ingredient list each recipe was written with. It can't see the products you buy.</p>
    <ul class="plain">
      <li>Packaged ingredients, like stock, spice blends, paneer or tofu, can contain or be made alongside other allergens. Read the label every time.</li>
      <li>A recipe with no flag isn't safe for an allergy. It only means none of its listed ingredients carry that tag.</li>
      <li>A change can add an allergen. The preview says so before you apply it.</li>
      <li>If you're cooking for someone with an allergy, check with them and follow their guidance.</li>
    </ul>
  </div>`;
}

function screenCredits() {
  return `${appbar("About")}
  <div class="screen">
    <h1 class="h1" tabindex="-1">Photo credits</h1>
    <p class="body">${esc(PHOTO_CREDIT)}</p>
    <h2 class="h2 section">Dishes</h2>
    <ul class="rows">${Object.entries(DISH_PHOTOS).map(([id, p]) => { const c = DISH_CREDITS[id]; return `<li class="row"><span class="row__text"><span class="row__title">${esc(getRecipe(id)?.title ?? p.alt)}</span><span class="row__meta">${c ? `${esc(c.by)} · <a href="${esc(c.url)}" target="_blank" rel="noopener">Unsplash</a>` : "Pexels · photographer not yet recorded"}</span></span></li>`; }).join("")}</ul>
    <h2 class="h2 section">Ingredients</h2>
    <p class="note">Unsplash photos are used under the Unsplash licence.</p>
    <ul class="rows">${INGREDIENT_CREDITS.map((c) => `<li class="row"><span class="row__text"><span class="row__title">${esc(upperFirst(ITEMS[c.item]?.short ?? ITEMS[c.item]?.name ?? c.item))}</span><span class="row__meta">${c.url ? `${esc(c.by)} · <a href="${esc(c.url)}" target="_blank" rel="noopener">Unsplash</a>` : "Generated image, supplied for this project"}</span></span></li>`).join("")}</ul>
  </div>`;
}

function screenAbout(t) {
  return `${appbar("About")}
  <div class="screen">
    <h1 class="h1" tabindex="-1">How estimates work</h1>
    <section class="section"><h2 class="h2">How they're worked out</h2>
      <p class="body">Quantities are scaled from the original recipe, the whole pot is added up from typical values per 100 g of each ingredient, then divided by your servings. Rounding happens only for display.</p>
      <p class="body">They're estimates: not measured and not checked against a nutrition database. Each figure could be about 15% higher or lower. Where an ingredient has no value, the total shows as Unavailable rather than a guess.</p></section>
    <section class="section"><h2 class="h2">Testing</h2>
      <p class="body">The recipes are home-style versions written for this app. Neither the recipes nor the changes have been kitchen-tested yet.</p></section>
    <section class="section"><h2 class="h2">Photos</h2><p class="note">${esc(PHOTO_CREDIT)} Credits are under Profile.</p></section>
  </div>`;
}

// ------------------------------------------------------------ Onboarding
// Four short steps on a first visit, and from the Onboarding checkpoint or Profile.
// It only sets goals, flags and a name (all optional, all editable in Profile),
// starting from what's already set, so saved recipes and history are never touched.

const ONBOARDING = [
  { id: "welcome", title: "Your favourite Indian dishes, your way", copy: "Home-style recipes scaled to your table, with changes that fit how you eat.", cta: "Get started" },
  { id: "change", title: "See what a change does before you cook", copy: "" },
  { id: "prefs", title: "Anything to plan around?", copy: "Both optional. Edit them any time in Profile." },
  { id: "name", title: "What should we call you?", copy: "Optional. It's shown on Home and stays on this device.", cta: "Show my recommendations" },
];

/** The featured change, from the real data: chana masala with tofu added, not a tofu dish. */
function changeDemo() {
  const recipe = getRecipe(FEATURE.recipeId);
  const row = rowFor(recipe, original(recipe), { kind: "swap", id: FEATURE.swapId }, null);
  const c = row.compare;
  const ing = swapIngredient(recipe, row.option, row.title);
  const gain = gainOf(c, "protein");
  const dm = (c.after.minutes ?? 0) - (c.before.minutes ?? 0);
  return `<div class="demo">
    <div class="demo__pair" aria-hidden="true">
      <span class="thumb demo__dish" data-initial="${ini(recipe.title)}">${photo({ ...dishPhoto(recipe.id), alt: "" }, { sizes: "96px", eager: true })}</span>
      <span class="demo__plus">+</span>
      ${ingredientAvatar(ing.id, ing.name).replace('class="avatar', 'class="avatar demo__ing')}
    </div>
    <p class="demo__title">${esc(recipe.title)}, ${esc(lowerFirst(versionLabel(recipe, c.target)))}</p>
    <p class="demo__body">The chickpeas stay. Adding ${esc(ing.name)} gives an estimated ${Math.round(gain)} g more protein a serving${dm ? ` and takes ${dm} min longer` : ""}.</p>
    <p class="demo__body">Every change is optional, and the original is always there.</p>
  </div>`;
}

function screenOnboard(t) {
  const i = Math.min(ONBOARDING.length - 1, Math.max(0, t.step ?? 0));
  const st = ONBOARDING[i];
  const last = i === ONBOARDING.length - 1;
  let media = ""; let body = "";
  if (st.id === "welcome") media = `<figure class="onboard__media">${photo({ file: "thali-no-bg-01", ext: "webp", alt: "A steel thali with curries, roti, rice and raita" }, { eager: true, sizes: "(max-width: 420px) 80vw, 320px" })}</figure>`;
  if (st.id === "change") body = changeDemo();
  if (st.id === "prefs") body = `<div class="onboard__groups">
    <div class="onboard__group"><h2 class="h2" id="ob-focus-h">Your goals</h2>
      <div class="chips" role="group" aria-labelledby="ob-focus-h">${goalChips()}</div></div>
    <div class="onboard__group"><h2 class="h2" id="ob-flags-h">Ingredients to flag</h2>
      <div class="chips" role="group" aria-labelledby="ob-flags-h">${flagChips()}</div>
      ${flagError()}
      <p class="note">Always check labels.</p></div>
  </div>`;
  if (st.id === "name") body = `<div>
    <label class="visually-hidden" for="ob-name">Your name</label>
    <input id="ob-name" class="field field--big" type="text" maxlength="24" autocomplete="given-name" placeholder="Your name" value="${esc(state.name)}" data-input="name"></div>`;
  return `<div class="onboard onboard--${st.id}">
    <div class="onboard__top">
      ${i > 0 ? `<button type="button" class="btn btn--icon" data-action="onboardBack" data-args="[]" aria-label="Back">${icon("back")}</button>` : "<span></span>"}
      <div class="onboard__progress" role="progressbar" aria-label="Onboarding" aria-valuemin="1" aria-valuemax="${ONBOARDING.length}" aria-valuenow="${i + 1}" aria-valuetext="Step ${i + 1} of ${ONBOARDING.length}">${ONBOARDING.map((_, k) => `<span class="${k <= i ? "is-on" : ""}"></span>`).join("")}</div>
      ${last ? "<span></span>" : btn("Skip", "onboardDone", { kind: "link", a: ["skipped"] })}
    </div>
    <div class="onboard__body"><div class="onboard__block">
      ${media}
      <div class="onboard__text">
        <h1 class="h1" tabindex="-1">${esc(st.title)}</h1>
        ${st.copy ? `<p class="onboard__copy">${esc(st.copy)}</p>` : ""}
      </div>
      ${body}
    </div></div>
    <div class="onboard__cta">${last ? `<button type="button" class="btn btn--primary btn--hero btn--with-icon" data-action="onboardDone" data-args="${args(["done"])}"><span>${esc(st.cta)}</span>${icon("next")}</button>` : btn(st.cta ?? "Next", "onboardNext", { kind: "primary" })}</div>
  </div>`;
}

const SCREENS = {
  onboard: screenOnboard,
  home: screenHome, all: screenAll, recipe: screenRecipe, swaps: screenSwaps, preview: screenPreview, cook: screenCook,
  finish: screenFinish, saved: screenSaved, savedItem: screenSavedItem, history: screenHistory, historyItem: screenHistoryItem,
  profile: screenProfile, prefs: screenPrefs, about: screenAbout, labels: screenLabels, credits: screenCredits,
};
const MODAL = new Set(["swaps", "preview"]);
const FULL = new Set([...MODAL, "onboard"]); // no tab bar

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
    <h2 class="rail__title">Walk through app 01</h2>
    <p class="rail__sub">From choosing a dish to cooking it again.</p>
    <ol class="rail__list">${JOURNEYS.map((j, k) => { const at = JOURNEYS.findIndex((x) => x.id === state.current); return `<li class="rail__step${k < at ? " is-done" : ""}${k === at ? " is-on" : ""}"><button type="button" class="rail__item" data-action="journey" data-args="${args([j.id])}" ${j.id === state.current ? 'aria-current="step"' : ""}><span class="rail__dot" aria-hidden="true"></span><span>${esc(j.label)}</span></button></li>`; }).join("")}</ol>
    <button type="button" class="rail__restart" data-action="restart" data-args="[]">Restart this checkpoint</button>
    ${flashRail ? `<p class="rail__note" role="status">${esc(flashRail)}</p>` : ""}
    ${storageNotice ? `<p class="rail__note" role="alert">${esc(storageNotice)}</p>` : ""}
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

  const modal = FULL.has(e.screen);
  applyTheme();
  phoneEl.innerHTML = `<div class="app${modal ? " app--modal" : ""}${e.screen === "onboard" ? " app--onboard" : ""}" data-screen="${e.screen}"><div class="statusbar" aria-hidden="true"></div>${SCREENS[e.screen](e)}${modal ? "" : tabbar()}</div>`;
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
  root.dataset.theme = "light";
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
  if (servingsEditing && !["servingsOther", "setServings"].includes(t.dataset.action)) {
    const p = parseCount(document.getElementById("servings-other")?.value ?? "", { noun: "servings" });
    if (p.ok) state.defaultServings = p.value;
    servingsEditing = false; servingsError = null;
  }
  if (termOpen && !["openTerm", "closeTerm", "addTerm"].includes(t.dataset.action)) { termOpen = false; termDraft = ""; termError = null; }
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
  if (id === "copy") { t.copyInput = ev.target.value; t.copyError = null; t.note = null; }
  if (id === "again") { t.againInput = ev.target.value; t.againError = null; }
  if (id === "pack") { t.packInput = ev.target.value; t.packError = null; t.packed = false; }
  // Names and typed ingredients update state without re-rendering, so typing isn't interrupted.
  if (id === "name") { state.name = String(ev.target.value).slice(0, 24); persist(); return; }
  if (id === "term") {
    termDraft = ev.target.value; termError = null;
    // A suggestion picked from the list adds it straight away, like pressing Enter.
    const picked = ev.inputType === "insertReplacementText" || ev.inputType == null;
    if (picked && TERM_SUGGESTIONS.includes(cleanTerm(termDraft))) { activator = null; nav = null; actions.addTerm(); render(); }
    return;
  }
  if (id === "servingsOther") return; // read on Enter, so typing isn't interrupted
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
  const enter = { again: "again", copy: "copySave", pack: "packSave", term: "addTerm", servingsOther: "servingsOtherDone", name: top().screen === "onboard" ? "onboardDone" : "saveName" }[ev.target.dataset?.input];
  if (ev.key === "Escape" && ev.target.dataset?.input === "term") { activator = null; actions.closeTerm(); render(); return; }
  if (ev.key === "Escape" && ev.target.dataset?.input === "servingsOther") { servingsEditing = false; servingsError = null; nav = null; focusAfter = '[data-action="servingsOther"]'; render(); return; }
  if (ev.key === "Enter" && enter) { ev.preventDefault(); activator = null; nav = null; actions[enter](); render(); }
  if (ev.key === "Escape" && MODAL.has(top().screen)) { activator = null; actions.back(); render(); }
});

// A photo that fails to load (missing file, offline) becomes its frame's initial-letter
// placeholder instead of an empty box.
document.addEventListener("error", (ev) => {
  const img = ev.target;
  if (img?.tagName !== "IMG") return;
  const frame = img.closest("[data-initial]");
  if (frame) frame.classList.add("is-missing");
}, true);

window.addEventListener("hashchange", () => {
  const id = hashId(location.hash);
  if (id && id !== state.current) { actions.journey(id); render(); }
});

history.replaceState(null, "", `#/${state.current}`);
render();

// Exposed for verification only; not used by the UI.
window.__app01 = { get state() { return state; }, storageMode, EDITORIAL_RECORD, replacedBy };
