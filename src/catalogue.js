// Demo catalogue: wraps the untouched source files in one shape the app can use.
// Nothing here rewrites source content. Source files live in /sources and are
// byte-for-byte copies (see docs/SOURCE-INVENTORY.md for revisions and checksums).
//
// Two recipe models are kept apart because their data is different in kind:
//   "catalogue"  MiseMatch recipes: ingredient IDs from items.js, authored swap
//                rules and bundles, nutrition computed from per-100 g fixtures.
//   "authored"   Base44 prototype recipes: ingredient names with authored allergen tags,
//                authored versions, an authored per-serving nutrition figure.

import { RECIPES, HERO_RECIPE_ID } from "../sources/misematch/recipes.js";
import { SWAPS, EVIDENCE } from "../sources/misematch/swaps.js";
import { BUNDLES } from "../sources/misematch/bundles.js";
import { ITEMS, AMBIGUOUS, ALLERGEN_LABEL, NUTRITION_SOURCE } from "../sources/misematch/items.js";
import { RECIPE_SEED } from "../sources/rozana/recipeSeed.js";
import { DEMO_RECIPES } from "../sources/rozana/demoRecipes.js";
import { SWAP_LIBRARY } from "../sources/rozana/swapLibrary.js";

export { ITEMS, AMBIGUOUS, ALLERGEN_LABEL, NUTRITION_SOURCE, EVIDENCE, SWAPS, BUNDLES, SWAP_LIBRARY, HERO_RECIPE_ID };

export const slug = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const MISEMATCH_STATUS = {
  publication: "Published in the MiseMatch prototype collection (local app, revision 69caec4)",
  testing: "Not kitchen-tested. Written for the prototype from common home versions.",
};

const misematch = RECIPES.map((r) => ({
  id: r.id,
  model: "catalogue",
  source: { system: "MiseMatch", file: "sources/misematch/recipes.js", sourceId: r.id, idDerived: false, ...MISEMATCH_STATUS },
  title: r.title,
  subtitle: r.subtitle,
  servings: r.servings,
  minutes: r.minutes,
  servingDef: r.servingDef,
  course: r.course ?? "main",
  raw: r,
}));

// Base44 prototype seed records were never created as rows from this file ("Recipe records are
// live app data and cannot be written from a branch"), so they carry no source ID.
// The demo derives a stable ID from the title and says so.
const rozana = [
  ...RECIPE_SEED.map((r) => ({ r, kind: "seed" })),
  ...DEMO_RECIPES.map((r) => ({ r, kind: "demo" })),
].map(({ r, kind }) => ({
  id: `rozana-${kind}:${slug(r.title)}`,
  model: "authored",
  source: {
    system: "Base44 prototype",
    file: kind === "seed" ? "sources/rozana/recipeSeed.js" : "sources/rozana/demoRecipes.js",
    sourceId: null,
    idDerived: true,
    publication: kind === "seed"
      ? "Seed for the Base44 Recipe entity. Publication status unverified: the live record was not exported."
      : "Demo-only fixture (\"never reach Base44\"). Not a published record.",
    testing: "No kitchen-testing record in the source.",
  },
  title: r.title,
  subtitle: r.subtitle,
  servings: r.base_servings,
  minutes: r.cook_minutes ?? null,
  servingDef: null,
  course: (r.tags ?? []).includes("side") ? "side" : "main",
  raw: r,
}));

export const RECIPE_LIST = [...misematch, ...rozana];
export const getRecipe = (id) => RECIPE_LIST.find((r) => r.id === id) ?? null;
export const getSwap = (id) => SWAPS.find((s) => s.id === id) ?? null;
export const getBundle = (id) => BUNDLES.find((b) => b.id === id) ?? null;
export const swapsFor = (recipeId) => SWAPS.filter((s) => s.recipe === recipeId);
export const bundlesFor = (recipeId) => BUNDLES.filter((b) => b.recipe === recipeId);

// Development material that must not be offered as a working swap.
export const DEVELOPMENT_HOLDS = [
  {
    id: "notion:blended-tofu-roti-dough",
    recipeIds: ["rozana-demo:soft-roti"],
    label: "Blended tofu instead of water in roti dough",
    source: "Notion, swap library (page 41bd4054…f8c3), unverified",
    reason: "In development. The tofu-to-flour ratio and the soft versus firm tofu difference are not recorded yet, so it isn't offered. Adds soy.",
  },
  {
    id: "roti-yogurt-tofu",
    recipeIds: ["rozana-demo:soft-roti"],
    label: "Silken tofu for the yogurt (demo code)",
    source: "sources/rozana/demoRecipes.js, swap key roti-yogurt-tofu",
    reason: "Demo-only code entry that differs from the Notion note (it replaces yogurt, not water) and has no recorded testing. Held as development material.",
  },
];

// Editorial choices made for this demo. Additive; the source rules are unchanged.
// The engine still checks that the rule is valid for the selected batch.
export const DEMO_EDITORIAL = {
  leadSuggestion: {
    "chana-masala": { swap: "cm-tofu", why: "Editorial pick for the demo: the dairy-free protein option that two authored chana bundles build on." },
  },
};

// Recorded editorial decisions carried forward from the sources.
export const EDITORIAL_RECORD = [
  "Tomato and egg stir-fry was removed from MiseMatch on 2 Nov 2026 (outside the South Asian focus). It is not restored here.",
  "Punjabi kadhi (no pakoras, MiseMatch) and Kadhi pakora (Base44 prototype seed) are separate dishes.",
  "Masoor dal tadka (MiseMatch), Masoor dal (Base44 prototype seed) and Dal tadka (live Base44, not exported) are separate dishes.",
];
