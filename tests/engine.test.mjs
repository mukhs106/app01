import { test } from "node:test";
import assert from "node:assert/strict";
import { getSwap, getRecipe, RECIPE_LIST, SWAPS, BUNDLES, SWAP_LIBRARY, ITEMS } from "../src/catalogue.js";
import {
  derive, potNutrition, perShare, compare, checkTarget, leadSuggestion, allOptions, matchTerm,
  parseCount, disclosureDiff, versionLabel, flaggedIn, ALLERGEN_FAMILIES, recommend, MIN_FOCUS_GAIN,
  changeKind, flagAlternative,
} from "../src/engine.js";

const cm = getRecipe("chana-masala");
const S = (portions, applied = [], versionKey = null) => ({ portions, applied, versionKey });
const qtyOf = (d, slot) => d.lines.find((l) => l.slot === slot).entries.reduce((n, e) => n + e.qty, 0);
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test("catalogue keeps every source record: 10 + 17 recipes, 39 swaps, 11 bundles, 21 general rules", () => {
  assert.equal(RECIPE_LIST.filter((r) => r.model === "catalogue").length, 10);
  assert.equal(RECIPE_LIST.filter((r) => r.model === "authored").length, 17);
  assert.equal(SWAPS.length, 39);
  assert.equal(BUNDLES.length, 11);
  assert.equal(SWAP_LIBRARY.length, 21);
  assert.ok(getRecipe("punjabi-kadhi") && getRecipe("rozana-seed:kadhi-pakora"), "kadhi with and without pakoras stay distinct");
  assert.ok(getRecipe("masoor-dal") && getRecipe("rozana-seed:masoor-dal"), "masoor dal tadka and masoor dal stay distinct");
  assert.ok(!RECIPE_LIST.some((r) => /egg stir/i.test(r.title)), "tomato and egg stir-fry stays removed");
});

test("doubling 4 to 8 doubles every underlying quantity and keeps nutrition per planned portion", () => {
  for (const applied of [[], ["cm-tofu"], ["cm-canned-tomatoes", "cm-spinach"]]) {
    const a = derive(cm, S(4, applied)); const b = derive(cm, S(8, applied));
    a.lines.forEach((l, i) => l.entries.forEach((e, j) => close(b.lines[i].entries[j].qty, e.qty * 2)));
    const pa = perShare(potNutrition(a), 4); const pb = perShare(potNutrition(b), 8);
    for (const n of ["protein", "fiber", "kcal", "fat"]) close(pa[n].mid, pb[n].mid);
  }
});

test("packing the same pot into 3 containers gives one third of its totals each; quantities unchanged", () => {
  const d = derive(cm, S(4, ["cm-tofu"]));
  const pot = potNutrition(d);
  const per3 = perShare(pot, 3);
  for (const n of ["protein", "fiber", "kcal", "fat"]) close(per3[n].mid, pot.nutrients[n].total / 3);
  close(qtyOf(d, "chickpeas"), 480);
  close(qtyOf(d, "tofu"), 200);
  assert.equal(perShare(pot, 3).carbs.mid, null, "carbs aren't in the fixtures: unavailable, not zero");
});

test("lead suggestion: one option for chana masala at 4, with a concrete per-portion outcome, no goal assumed", () => {
  const lead = leadSuggestion(cm, S(4));
  assert.equal(lead.option.id, "cm-tofu");
  assert.match(lead.outcome, /about 7 g more protein/i);
  assert.equal(leadSuggestion(cm, S(4, ["cm-tofu"])), null, "not shown once a version is in use");
  assert.equal(leadSuggestion(getRecipe("masala-chai"), S(2)), null, "nothing protein/fiber-authored, nothing shown");
});

test("preview never changes the recipe; apply then undo restores ingredients, steps and estimates", () => {
  const cur = S(4);
  const before = JSON.stringify(derive(cm, cur));
  const c = compare(cm, cur, { kind: "swap", id: "cm-tofu" });
  assert.equal(JSON.stringify(derive(cm, cur)), before, "comparison leaves the current state alone");
  assert.deepEqual(c.target.applied, ["cm-tofu"]);
  assert.equal(c.steps.length, 1);
  assert.equal(c.steps[0].id, "cm-tofu-step");
  const applied = derive(cm, c.target);
  assert.ok(applied.lines.some((l) => l.slot === "tofu"));
  assert.ok(applied.steps.some((s) => s.id === "cm-tofu-step"));
  assert.ok(perShare(potNutrition(applied), 4).protein.mid > perShare(potNutrition(derive(cm, cur)), 4).protein.mid);
  assert.equal(JSON.stringify(derive(cm, { ...c.target, applied: [] })), before, "undo is exact");
});

test("authored bundle: canned tomatoes + tofu is supported, keeps rule order and the spinach-before-tofu note", () => {
  const c = compare(cm, S(4), { kind: "bundle", id: "cm-b-tofu-spinach" });
  assert.equal(c.check.status, "supported");
  assert.deepEqual(c.target.applied, ["cm-tofu", "cm-spinach"]);
  assert.match(c.bundle.notes, /spinach before the tofu/);
  assert.equal(versionLabel(cm, c.target), "More protein and fiber, no dairy", "short display name; the source label is unchanged");
});

test("unsupported combination is blocked with the authored reason; untested is labelled", () => {
  const blocked = checkTarget(cm, S(4, ["cm-paneer", "cm-tofu"]));
  assert.equal(blocked.status, "blocked");
  assert.match(blocked.reasons[0], /Pick one protein addition/);
  const untested = checkTarget(cm, S(4, ["cm-dried-chickpeas", "cm-paneer"]));
  assert.equal(untested.status, "untested");
  const opts = allOptions(cm, S(4, ["cm-paneer"]));
  assert.equal(opts.singles.find((o) => o.id === "cm-tofu").check.status, "blocked");
});

test("serving-limit boundary: sunflower seeds valid at 2 and 8, blocked at 1 and 9", () => {
  const pbm = getRecipe("paneer-butter-masala");
  for (const n of [2, 8]) assert.equal(checkTarget(pbm, S(n, ["pbm-sunflower"])).status, "supported");
  for (const n of [1, 9]) {
    const r = checkTarget(pbm, S(n, ["pbm-sunflower"]));
    assert.equal(r.status, "blocked");
    assert.match(r.reasons[0], /2 to 8 servings/);
  }
  assert.match(checkTarget(pbm, S(1, ["pbm-sunflower"])).reasons[0], /8 g of seeds/);
  assert.equal(checkTarget(pbm, S(4, ["pbm-tofu", "pbm-coconut", "pbm-oil", "pbm-sunflower"])).status, "supported");
});

test("a blocked change can't be applied and leaves the last valid recipe intact", () => {
  const cur = S(4, ["cm-paneer"]);
  const before = JSON.stringify(derive(cm, cur));
  const c = compare(cm, cur, { kind: "swap", id: "cm-tofu" });
  assert.equal(c.check.status, "blocked");
  assert.equal(JSON.stringify(derive(cm, cur)), before);
});

test("exact matching: no substrings, ambiguous terms flagged", () => {
  assert.equal(matchTerm("potato", "Sweet potato"), "none");
  assert.equal(matchTerm("potato", "Potato"), "exact");
  assert.equal(matchTerm("potato", { itemId: "potato" }), "exact");
  assert.equal(matchTerm("rice", "Rice flour"), "none");
  assert.equal(matchTerm("rice", { itemId: "basmati" }), "ambiguous");
  assert.equal(matchTerm("egg", "Eggplant"), "none");
  assert.equal(matchTerm("egg", "Veggie stock"), "none");
  assert.equal(matchTerm("egg", { itemId: "eggs", label: "Eggs, large" }), "none");
  assert.equal(matchTerm("mutton", { itemId: "goat-bone-in" }), "ambiguous");
  assert.equal(matchTerm("methi", { itemId: "kasuri-methi" }), "ambiguous");
  assert.equal(matchTerm("dal", { itemId: "red-lentils" }), "ambiguous");
  assert.equal(matchTerm("aloo", { itemId: "potato" }), "exact", "confirmed alias");
  // general library rules never attach to the wrong ingredient
  const stew = getRecipe("rozana-seed:kerala-coconut-stew");
  const general = allOptions(stew, S(4)).general.map((g) => g.id);
  assert.ok(general.includes("lib-potato-sweet"));
  assert.ok(allOptions(getRecipe("rozana-seed:vegetable-pulao"), S(4)).general.every((g) => g.id !== "lib-rice-millet" || /ambiguous|confirmed/.test(g.reason)));
});

test("ghee to mustard oil discloses mustard (test-only rule; no such authored rule exists)", () => {
  const md = getRecipe("masoor-dal");
  const before = derive(md, S(4));
  const after = structuredClone(before);
  after.lines.find((l) => l.slot === "ghee").entries = [{ itemId: "mustard-oil", qty: 2, unit: "tbsp" }];
  const diff = disclosureDiff(before, after);
  assert.deepEqual(diff.introduced.map((x) => x.family), ["mustard"]);
  assert.ok(diff.removed.includes("dairy"));
  assert.ok(ITEMS["mustard-oil"].contains.includes("mustard"));
});

test("unknown allergen data propagates as unknown, and label checks are carried to the preview", () => {
  const before = derive(cm, S(4));
  const after = structuredClone(before);
  after.lines.push({ slot: "x", group: "main", entries: [{ itemId: "unlisted-stock-cube", qty: 1, unit: "", label: "Stock cube" }], changedBy: [], omitted: false });
  assert.deepEqual(disclosureDiff(before, after).unknown, ["Stock cube"]);
  const pbm = getRecipe("paneer-butter-masala");
  const c = compare(pbm, S(4), { kind: "swap", id: "pbm-coconut" });
  assert.ok(c.disclosure.introduced.some((x) => x.family === "coconut"));
  assert.ok(c.disclosure.labelChecks.some((x) => /coconut/.test(x.ingredient)));
  const soy = compare(cm, S(4), { kind: "swap", id: "cm-tofu" });
  assert.equal(soy.disclosure.introduced[0].family, "soy");
});

test("bone-in curry nutrition stays unknown; Base44 prototype fiber is unavailable", () => {
  const per = perShare(potNutrition(derive(getRecipe("goat-curry"), S(4))), 4);
  assert.equal(per.protein.mid, null);
  assert.equal(per.kcal.mid, null);
  const rajma = perShare(potNutrition(derive(getRecipe("rozana-seed:rajma-masala"), S(8))), 8);
  close(rajma.protein.mid, 16);
  assert.equal(rajma.fiber.mid, null);
});

test("authored version: palak tofu applies ingredients, method and nutrition together", () => {
  const pp = getRecipe("rozana-demo:palak-paneer");
  const c = compare(pp, S(4), { kind: "version", id: "palak-tofu" });
  assert.equal(c.check.status, "supported");
  close(c.perB.protein.mid, 17);
  assert.ok(c.after.lines.some((l) => l.entries[0].label === "Firm tofu"));
  assert.ok(c.after.steps[0].text.startsWith("Press the tofu"));
  assert.ok(c.disclosure.introduced.some((x) => x.family === "soy"));
});

test("roti tofu entries are held as development material, never offered", () => {
  const roti = getRecipe("rozana-demo:soft-roti");
  const o = allOptions(roti, S(4));
  assert.equal(o.singles.length + o.versions.length + o.bundles.length, 0);
  assert.equal(o.holds.length, 2);
  assert.equal(leadSuggestion(roti, S(4)), null);
});

test("input validation: empty, zero, negative, decimal and over-limit are rejected", () => {
  for (const [v, re] of [["", /Enter/], ["0", /zero/], ["-2", /whole/], ["2.5", /whole/], ["13", /12 or fewer/], ["abc", /whole/]]) {
    const r = parseCount(v);
    assert.equal(r.ok, false, v);
    assert.match(r.error, re);
  }
  assert.deepEqual(parseCount(" 3 "), { ok: true, value: 3 });
});

test("source recipe objects are never mutated by derivation", () => {
  const snap = JSON.stringify(cm.raw);
  derive(cm, S(7, ["cm-tofu", "cm-spinach"]));
  compare(cm, S(4), { kind: "bundle", id: "cm-b-canned-paneer" });
  assert.equal(JSON.stringify(cm.raw), snap);
});

// ------------------------------------------------------------ phase 1: decide, cook, keep

import { migrateBatch, saveVersion, againFrom, versionSig } from "../src/batches.js";
import { changeSummary, differences } from "../src/engine.js";

const ids = () => { let n = 0; return () => `t-${++n}`; };

test("migration: an old batch with containers becomes cooked on the day it was saved; containers kept", () => {
  const old = { id: "b-old", savedAt: "2026-11-20T10:00:00.000Z", recipeId: "chana-masala", applied: ["cm-tofu"], versionKey: null, plannedPortions: 4, containers: 3, madeFrom: null };
  const snap = JSON.stringify(old);
  const m = migrateBatch(old);
  assert.equal(m.cooked, true);
  assert.equal(m.cookedAt, "2026-11-20T10:00:00.000Z");
  assert.equal(m.containers, 3, "kept as read-only history");
  assert.equal(JSON.stringify(old), snap, "migration doesn't mutate");
  const noPack = migrateBatch({ id: "b2", savedAt: "2026-11-21T10:00:00.000Z", recipeId: "chana-masala", applied: [], versionKey: null, plannedPortions: 4 });
  assert.equal(noPack.cooked, false);
  assert.equal(noPack.cookedAt, null);
  const current = { ...m, cooked: false, cookedAt: null };
  assert.deepEqual(migrateBatch(current), current, "already-migrated records pass through unchanged");
});

test("saving a version (cooked: false) then marking it cooked updates one record, no duplicate", () => {
  const newId = ids();
  const base = { recipeId: "chana-masala", portions: 4, applied: ["cm-tofu"], versionKey: null, newId };
  const a = saveVersion([], { ...base, saved: {}, cooked: false, now: "2026-12-03T10:00:00.000Z" });
  assert.equal(a.created, true);
  assert.equal(a.batches.length, 1);
  assert.equal(a.record.cooked, false);
  assert.equal(a.record.cookedAt, null);
  assert.equal(a.record.versionLabel, "Tofu added");
  const again = saveVersion(a.batches, { ...base, saved: a.saved, cooked: false, now: "2026-12-03T10:01:00.000Z" });
  assert.equal(again.batches.length, 1, "a repeated save updates");
  const done = saveVersion(again.batches, { ...base, portions: 6, saved: again.saved, cooked: true, now: "2026-12-03T12:00:00.000Z" });
  assert.equal(done.created, false);
  assert.equal(done.batches.length, 1);
  assert.equal(done.record.id, a.record.id);
  assert.equal(done.record.cooked, true);
  assert.equal(done.record.cookedAt, "2026-12-03T12:00:00.000Z");
  assert.equal(done.record.plannedPortions, 6);
  assert.equal(done.record.savedAt, "2026-12-03T10:00:00.000Z", "first save time kept");
  const later = saveVersion(done.batches, { ...base, saved: done.saved, cooked: false, now: "2026-12-04T09:00:00.000Z" });
  assert.equal(later.record.cooked, true, "saving again never un-cooks");
  const other = saveVersion(done.batches, { ...base, applied: [], saved: done.saved, cooked: false, now: "2026-12-03T13:00:00.000Z" });
  assert.equal(other.batches.length, 2, "a different version is a different record");
  assert.notEqual(versionSig("chana-masala", ["cm-tofu"], null), versionSig("chana-masala", [], null));
});

test("Make it again starts a fresh record and leaves the source record unchanged", () => {
  const newId = ids();
  const first = saveVersion([], { recipeId: "chana-masala", portions: 4, applied: ["cm-spinach"], versionKey: null, saved: {}, cooked: true, now: "2026-11-24T12:30:00.000Z", newId });
  const source = first.record;
  const snap = JSON.stringify(first.batches);
  const start = againFrom(source, 8);
  assert.deepEqual(start.saved, {}, "the new draft has saved nothing yet");
  assert.equal(start.sourceBatchId, source.id);
  start.applied.push("cm-tofu");
  assert.deepEqual(source.applied, ["cm-spinach"], "the draft's arrays are copies");
  start.applied.pop();
  const next = saveVersion(first.batches, { recipeId: start.recipeId, portions: start.portions, applied: start.applied, versionKey: start.versionKey, saved: start.saved, cooked: true, now: "2026-12-03T12:00:00.000Z", madeFrom: start.sourceBatchId, newId });
  assert.equal(next.created, true);
  assert.equal(next.batches.length, 2);
  assert.equal(next.record.madeFrom, source.id);
  assert.equal(next.record.plannedPortions, 8);
  assert.equal(JSON.stringify(first.batches), snap, "the earlier record is unchanged");
  assert.deepEqual(next.batches[0], source);
});

test("inline step amounts use the ingredient list's rounding: 480 g at 4 portions, 960 g at 8", () => {
  const s6 = (p) => derive(cm, S(p)).steps.find((s) => s.id === "s6").cookText;
  assert.equal(s6(4), "Add 480 g chickpeas and about 250 ml water. Simmer for 10 to 15 minutes, mashing a few chickpeas to thicken the sauce.");
  assert.equal(s6(8), "Add 960 g chickpeas and about 500 ml water. Simmer for 10 to 15 minutes, mashing a few chickpeas to thicken the sauce.", "audited free-text water scales with the batch");
  const tofu = (p) => derive(cm, S(p, ["cm-tofu"])).steps.find((s) => s.id === "cm-tofu-step").cookText;
  assert.match(tofu(4), /^While the chickpeas simmer, pan-fry 200 g tofu/, "parallel work is placed where it starts");
  assert.match(tofu(8), /pan-fry 400 g tofu/);
  assert.match(derive(cm, S(4)).steps.find((s) => s.id === "s3").cookText, /Add the onion \(2\)/, "counts keep the noun and don't guess a plural");
  assert.equal(derive(cm, S(4)).steps.find((s) => s.id === "s6").text, "Add the chickpeas and about 250 ml water. Simmer for 10 to 15 minutes, mashing a few chickpeas to thicken the sauce.", "plain text unchanged for comparisons");
  const authored = derive(getRecipe("rozana-seed:rajma-masala"), S(8));
  assert.ok(authored.steps.every((s) => s.cookText === s.text), "free-text recipes are left as written");
});

test("suggestion summary: headline from the scaled added item, detail from the compare result", () => {
  const c4 = compare(cm, S(4), { kind: "swap", id: "cm-tofu" });
  const s4 = changeSummary(c4);
  assert.equal(s4.headline, "Add 200 g extra-firm tofu to the pot", "item display name, not the source label's 'firm'");
  assert.match(s4.detail, /^About 7 g more protein per serving · about 15 min longer · press the tofu/);
  assert.match(changeSummary(compare(cm, S(8), { kind: "swap", id: "cm-tofu" })).headline, /400 g extra-firm tofu/);
  assert.equal(versionLabel(cm, S(4, ["cm-tofu"])), "Tofu added");
  const order = differences(c4).map((x) => x.kind);
  assert.ok(order.indexOf("Before you start") < order.indexOf("New step") && order.indexOf("New step") < order.indexOf("Texture"), "listed in the order the cook meets them");
});

// ------------------------------------------------------------ recipe swaps: browse, compare, focus, save

import { PUBLISHED, isPublished } from "../src/catalogue.js";
import { optionFor, swapRows, rankForFocus, opportunity, ingredientAnswer, searchRecipes, rowFor, replacedBy } from "../src/engine.js";
import { saveFavorite, findFavorite, splitRecords } from "../src/batches.js";

test("public catalogue holds only published recipes; drafts stay resolvable", () => {
  assert.equal(PUBLISHED.length, 10);
  assert.ok(PUBLISHED.every(isPublished));
  assert.ok(!PUBLISHED.some((r) => r.id.startsWith("rozana-")));
  assert.ok(getRecipe("rozana-demo:palak-paneer"), "demo records stay in the data");
});

test("home feature numbers come from the data: about 7 g more protein a serving, 15 min longer for the whole recipe", () => {
  const r = rowFor(cm, S(4), { kind: "swap", id: "cm-tofu" });
  assert.equal(r.title, "Add 200 g extra-firm tofu");
  assert.equal(r.outcome, "About 7 g more protein per serving");
  assert.deepEqual(r.cost, ["15 min longer"]);
  assert.deepEqual(r.adds, ["soy"], "the introduced allergen travels with the row");
  assert.equal(r.aria, "Preview adding extra-firm tofu");
  assert.equal(Math.round(r.compare.perA.protein.mid), 16);
  assert.equal(Math.round(r.compare.perB.protein.mid), 23);
});

test("tofu and paneer: adding paneer to the tofu version is offered as a supported replacement", () => {
  const cur = S(4, ["cm-tofu"]);
  const opt = optionFor(cm, cur, "cm-paneer");
  assert.deepEqual(opt.replaces, ["cm-tofu"]);
  const row = rowFor(cm, cur, opt);
  assert.equal(row.title, "Replace tofu with paneer");
  assert.equal(row.status, "supported");
  assert.deepEqual(row.replaces, ["Add extra-firm tofu"]);
  assert.deepEqual(row.compare.target.applied, ["cm-paneer"]);
  assert.ok(row.compare.disclosure.introduced.some((x) => x.family === "dairy"));
  assert.ok(row.compare.disclosure.removed.includes("soy"));
  // a combination preview says which existing change it replaces
  const b = rowFor(cm, cur, { kind: "bundle", id: "cm-b-canned-paneer" });
  assert.deepEqual(replacedBy(b.compare), ["Add extra-firm tofu"]);
});

test("swap rows never offer general-library matches, development holds or black chickpeas", () => {
  const { singles, bundles } = swapRows(cm, S(4));
  const text = JSON.stringify([...singles, ...bundles].map((r) => [r.title, r.aria, r.outcome]));
  assert.doesNotMatch(text, /black chickpea|millet|kala chana/i);
  assert.equal(singles.length, 6);
  assert.equal(bundles.length, 3);
  const ask = ingredientAnswer(cm, S(4), "chickpeas");
  assert.deepEqual(ask.rows.map((r) => r.option.id), ["cm-dried-chickpeas"], "only the actionable substitution");
  assert.deepEqual(ask.notes[0].link, { id: "masoor-dal", label: "Try masoor dal tadka" });
  assert.equal(ingredientAnswer(cm, S(4), "garam").notes[0].text, "No suggested substitute for this blend.");
  const pulao = getRecipe("rozana-seed:vegetable-pulao");
  assert.equal(JSON.stringify(swapRows(pulao, S(4))).includes("millet"), false, "unresolved foxtail millet stays hidden");
});

test("focus reorders only where the data supports it, and never changes the recipe state", () => {
  const cur = S(4);
  const snap = JSON.stringify(cur);
  const rows = swapRows(cm, cur, "protein").singles;
  const ranked = rankForFocus(rows, "protein");
  assert.deepEqual(ranked.matches.map((r) => r.option.id), ["cm-paneer", "cm-tofu"]);
  assert.equal(ranked.matches.length + ranked.others.length, rows.length, "other options stay listed");
  assert.equal(rankForFocus(swapRows(cm, cur, "fiber").singles, "fiber").matches.length, 0, "spinach adds under 2 g fiber a serving, so nothing qualifies");
  assert.equal(opportunity(cm, cur, "fiber"), null);
  assert.equal(opportunity(cm, cur, null).option.id, "cm-tofu");
  assert.equal(opportunity(cm, cur, "protein").option.id, "cm-paneer");
  assert.equal(opportunity(cm, S(4, ["cm-tofu"]), "protein"), null, "no opportunity once a change is applied");
  assert.equal(JSON.stringify(cur), snap);
});

test("search covers dish names and ingredients, and returns nothing for no match", () => {
  assert.deepEqual(searchRecipes("lentils").map((r) => r.id), ["masoor-dal"]);
  assert.deepEqual(searchRecipes("Chana").map((r) => r.id), ["chana-masala", "chana-palak"]);
  assert.ok(searchRecipes("paneer").length >= 2);
  assert.equal(searchRecipes("pizza").length, 0);
  assert.equal(searchRecipes("  ").length, PUBLISHED.length);
});

test("saving a version twice keeps one record; another size is a separate copy", () => {
  const newId = ids();
  const a = saveFavorite([], { recipeId: "chana-masala", portions: 4, applied: ["cm-tofu"], now: "2026-12-03T10:00:00.000Z", newId });
  const b = saveFavorite(a.list, { recipeId: "chana-masala", portions: 4, applied: ["cm-tofu"], now: "2026-12-03T10:05:00.000Z", newId });
  assert.equal(b.created, false);
  assert.equal(b.list.length, 1);
  const copy = saveFavorite(b.list, { recipeId: "chana-masala", portions: 6, applied: ["cm-tofu"], now: "2026-12-03T10:06:00.000Z", newId, copiedFrom: a.record.id });
  assert.equal(copy.list.length, 2);
  assert.equal(copy.record.copiedFrom, a.record.id);
  assert.equal(a.record.versionLabel, "Tofu added");
  assert.ok(findFavorite(copy.list, { recipeId: "chana-masala", portions: 4, applied: ["cm-tofu"], versionKey: null }));
  assert.equal(copy.list[0].portions, 4, "the original stays at its size");
});

test("version 1 records split: saved-not-cooked moves to Saved, cooked stays in history with its date", () => {
  const v1 = [
    { id: "b1", savedAt: "2026-11-20T10:00:00.000Z", recipeId: "chana-masala", applied: ["cm-tofu"], versionKey: null, plannedPortions: 4, containers: 3 },
    { id: "b2", savedAt: "2026-11-21T10:00:00.000Z", recipeId: "chana-masala", applied: [], versionKey: null, plannedPortions: 6, cooked: false, cookedAt: null },
  ];
  const snap = JSON.stringify(v1);
  const { saved, batches } = splitRecords({ batches: v1 });
  assert.deepEqual(batches.map((b) => b.id), ["b1"]);
  assert.equal(batches[0].cookedAt, "2026-11-20T10:00:00.000Z");
  assert.equal(batches[0].plannedPortions, 4);
  assert.deepEqual(saved.map((f) => [f.id, f.portions]), [["b2", 6]]);
  assert.equal(JSON.stringify(v1), snap, "never mutates");
  const again = splitRecords({ batches, saved });
  assert.equal(again.saved.length, 1, "already-split data passes through");
});

test("flagged families come only from the engine's tags; a change can add one; nothing flagged without flags", () => {
  assert.deepEqual(ALLERGEN_FAMILIES.map((f) => f.key), ["dairy", "egg", "gluten", "peanut", "tree-nut", "soy", "sesame", "mustard", "coconut"]);
  const base = derive(cm, S(4));
  const tofu = derive(cm, S(4, ["cm-tofu"]));
  assert.deepEqual(flaggedIn(base, []), []);
  assert.deepEqual(flaggedIn(base, ["soy"]), [], "original chana masala lists no soy");
  assert.deepEqual(flaggedIn(tofu, ["soy", "peanut"]).map((h) => [h.key, h.via]), [["soy", ["tofu"]]]);
  const pbm = derive(getRecipe("paneer-butter-masala"), S(4));
  assert.ok(flaggedIn(pbm, ["dairy"])[0].via.length > 0);
  assert.equal(JSON.stringify(derive(cm, S(4))), JSON.stringify(base), "flag lookup never changes the recipe");
});

test("recommend: without preferences it is honest and unpersonalised, dishes as written, no drinks", () => {
  const r = recommend();
  assert.equal(r.personalised, false);
  assert.equal(r.items.length, 4);
  for (const it of r.items) {
    assert.equal(it.option, null, "fallback recommends the dish as written");
    assert.notEqual(it.recipe.course, "drink");
  }
  assert.equal(r.items[0].recipe.id, "chana-masala");
});

test("recommend: flags are a hard exclusion, never traded for a nutrition gain", () => {
  const all = ALLERGEN_FAMILIES.map((f) => f.key);
  for (const flags of [["dairy"], ["dairy", "gluten"], ["soy", "dairy"], ["egg"], all]) {
    for (const focus of [null, "protein", "fiber"]) {
      const r = recommend({ focus, flags });
      assert.ok(r.personalised);
      for (const it of r.items) {
        assert.deepEqual(flaggedIn(derive(it.recipe, it.target), flags), [], `${it.recipe.id} with ${flags} / ${focus}`);
      }
    }
  }
  // Paneer bhurji lists dairy as written, but its tofu swap doesn't: recommended as the adaptation.
  const bhurji = recommend({ flags: ["dairy"], count: 10 }).items.find((it) => it.recipe.id === "paneer-bhurji");
  assert.ok(bhurji && bhurji.adapted && bhurji.option, "adapted through a supported swap");
  assert.match(bhurji.reason, /No dairy listed/);
  assert.ok(recommend({ flags: ["dairy"] }).excluded.some((x) => x.recipe.id === "punjabi-kadhi"), "no dairy-free kadhi version exists");
});

test("recommend: a focus ranks by the nutrient and only takes a swap that adds at least 2 g", () => {
  const r = recommend({ focus: "protein", count: 10 });
  const vals = r.items.map((it) => it.value);
  assert.deepEqual(vals, [...vals].sort((a, b) => b - a), "highest protein first");
  for (const it of r.items) {
    const asWritten = perShare(potNutrition(derive(it.recipe, S(it.portions))), it.portions).protein.mid;
    if (it.option) assert.ok(it.value - asWritten >= MIN_FOCUS_GAIN - 1e-9, `${it.recipe.id} swap adds enough`);
    else close(it.value, asWritten);
  }
  assert.ok(r.unranked.some((x) => x.recipe.id === "goat-curry"), "no protein value recorded for goat, so it isn't ranked");
});

test("recommend: figures follow the size the recipe will open at", () => {
  const r = recommend({ focus: "protein", portionsFor: () => 2 });
  assert.ok(r.items.every((it) => it.portions === 2 && it.target.portions === 2));
});

test("changes are named by what they do: added, instead of, left out, amounts", () => {
  const name = (rid, id) => versionLabel(getRecipe(rid), S(4, [id]));
  assert.equal(changeKind(getSwap("cm-tofu")), "add");
  assert.equal(name("chana-masala", "cm-tofu"), "Tofu added", "tofu joins the chickpeas; it doesn't replace them");
  assert.equal(changeKind(getSwap("pbm-tofu")), "replace");
  assert.equal(name("paneer-butter-masala", "pbm-tofu"), "Tofu instead of paneer");
  assert.equal(name("chana-masala", "cm-canned-tomatoes"), "Canned tomatoes instead of fresh");
  assert.equal(changeKind(getSwap("pbm-no-cashew")), "omit");
  assert.equal(name("paneer-butter-masala", "pbm-no-cashew"), "Cashews left out");
  assert.equal(changeKind(getSwap("pbm-more-protein")), "adjust");
  assert.equal(name("paneer-butter-masala", "pbm-more-protein"), "More paneer");
  assert.equal(name("masoor-dal", "md-more-dal"), "More dal, less rice");
});

test("recommend: optional focus changes are marked optional; flag adaptations are not", () => {
  for (const it of recommend({ focus: "protein", count: 10 }).items) assert.equal(it.optional, !!it.option);
  for (const it of recommend({ focus: "protein", flags: ["dairy"], count: 10 }).items) {
    if (it.adapted) assert.ok(it.option && !it.optional);
  }
});

test("flagAlternative: the fewest-change supported version without what's flagged, only when needed", () => {
  const bhurji = getRecipe("paneer-bhurji");
  assert.equal(flagAlternative(cm, S(4), ["dairy"]), null, "chana masala lists no dairy as written");
  const alt = flagAlternative(bhurji, S(2), ["dairy"]);
  assert.ok(alt && alt.status === "supported");
  assert.deepEqual(flaggedIn(alt.compare.after, ["dairy"]), []);
  assert.equal(flagAlternative(getRecipe("punjabi-kadhi"), S(4), ["dairy"]), null, "none exists for kadhi");
});

test("ingredients someone types are matched by whole word, alongside allergen families", async () => {
  const { flaggedIn: f, derive: d, getRecipe: g } = await import("../src/engine.js");
  const cm = g("chana-masala");
  const base = d(cm, { portions: 4, applied: [], versionKey: null });
  const hits = f(base, ["term:onion"]);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].key, "term:onion");
  assert.deepEqual(f(base, ["term:oni"]), [], "part of a word never matches");
});

test("flaggedIn takes typed terms as a third argument, matched by whole word", () => {
  const base = derive(getRecipe("chana-masala"), { portions: 4, applied: [], versionKey: null });
  const onion = flaggedIn(base, [], ["Onion"]);
  assert.equal(onion.length, 1);
  assert.equal(onion[0].key, "term:onion");
  assert.deepEqual(flaggedIn(base, [], ["oni"]), [], "part of a word never matches");
  assert.deepEqual(flaggedIn(base, [], ["xyzzy"]), [], "an ingredient no recipe uses flags nothing");
  const tofu = derive(getRecipe("chana-masala"), { portions: 4, applied: ["cm-tofu"], versionKey: null });
  assert.deepEqual(flaggedIn(tofu, ["soy"], ["tofu"]).map((h) => h.key), ["soy", "term:tofu"], "families first, then typed terms");
  assert.deepEqual(flaggedIn(tofu, ["soy", "term:tofu"], ["tofu"]).map((h) => h.key), ["soy", "term:tofu"], "the same term twice is one hit");
  const pav = derive(getRecipe("pav-bhaji"), { portions: getRecipe("pav-bhaji").servings, applied: [], versionKey: null });
  assert.ok(flaggedIn(pav, [], ["onion"]).some((h) => h.key === "term:onion"), "a typed onion flags pav bhaji");
});

test("every goal has data behind it, so choosing one never empties Home", async () => {
  const { GOALS: G, recommend: rec } = await import("../src/engine.js");
  for (const g of G) assert.ok(rec({ focus: [g.id], count: 10 }).items.length, `${g.label} still recommends dishes`);
  // Carbs have no values in the ingredient data yet, so Fewer carbs (from the redesign branch) isn't offered.
  assert.ok(!G.some((g) => g.key === "carbs"));
});

test("several goals: a change counts only when it meets one by enough, and recommend reports them", async () => {
  const { compare: c, goalsMet, recommend: rec, getRecipe: g } = await import("../src/engine.js");
  const cm = g("chana-masala");
  const tofu = c(cm, { portions: 4, applied: [], versionKey: null }, { kind: "swap", id: "cm-tofu" });
  assert.ok(goalsMet(tofu, ["protein"]).some((m) => m.goal.id === "protein"));
  assert.ok(!goalsMet(tofu, ["quicker"]).length, "tofu takes longer, so it isn't quicker");
  const r = rec({ focus: ["protein", "lighter"], count: 10 });
  assert.ok(r.personalised && r.items.length);
  for (const it of r.items) if (it.option && !it.adapted) assert.ok(it.met.length, `${it.recipe.id} suggests a change that meets a goal`);
});

test("a change that brings in an ingredient already listed shows it once, amounts added", async () => {
  const { derive: d, getRecipe: g, nutrition: _n } = await import("../src/engine.js");
  const pbm = g("paneer-butter-masala");
  const v = d(pbm, { portions: 4, applied: ["pbm-oil"], versionKey: null });
  const oil = v.lines.filter((l) => l.entries.some((e) => e.itemId === "neutral-oil"));
  assert.equal(oil.length, 1, "one oil line");
  assert.equal(oil[0].entries[0].qty, 3, "2 tbsp from the butter swap + 1 tbsp already listed");
  assert.ok(oil[0].changedBy.includes("pbm-oil"), "marked as changed");
  const s2 = v.steps.find((s) => s.id === "s2");
  assert.ok(!/neutral oil with the neutral oil/.test(s2.text) && !/oil with \d/.test(s2.cookText), s2.text);
  const orig = d(pbm, { portions: 4, applied: [], versionKey: null });
  assert.equal(orig.lines.length, pbm.raw.ingredients.length, "the original is untouched");
});

test("compare can describe the original against a whole applied version", () => {
  const r = getRecipe("paneer-butter-masala");
  const base = { portions: 4, applied: [], versionKey: null };
  const applied = [...BUNDLES.find((b) => b.id === "pbm-b-vegan-nutfree-protein").swaps];
  const c = compare(r, base, { kind: "state", applied, versionKey: null });
  assert.deepEqual(c.target.applied, applied);
  assert.equal(c.newSwaps.length, applied.length);
  // The same rows the combination itself shows: tofu at 600 g in place of 400 g paneer.
  const paneer = c.rows.find((x) => x.slot === "paneer");
  assert.equal(paneer.after.entries[0].itemId, "tofu");
  assert.equal(paneer.after.entries[0].qty, 600);
});
