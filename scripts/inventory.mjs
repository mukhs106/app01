// Source inventory and pre/post comparison.
//
//   npm run inventory                      compare the repo copies with the recorded pre-build snapshot
//   MISEMATCH_DIR=… ROZANA_DIR=… npm run inventory -- --capture-pre
//                                          (re)capture the pre-build snapshot from the original projects
//
// Records are compared by source ID (or derived ID where the source has none) and by
// a SHA-256 of their content. Output: docs/source-inventory.json and docs/SOURCE-INVENTORY.md.

import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join, resolve } from "node:path";

const repo = resolve(new URL("..", import.meta.url).pathname);
const PRE = join(repo, "docs/source-inventory.pre.json");
const hash = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 16);
const slug = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function collect(mmDir, rzDir) {
  const imp = (p) => import(pathToFileURL(p).href);
  const { RECIPES } = await imp(join(mmDir, "recipes.js"));
  const { SWAPS } = await imp(join(mmDir, "swaps.js"));
  const { BUNDLES } = await imp(join(mmDir, "bundles.js"));
  const { ITEMS } = await imp(join(mmDir, "items.js"));
  const { RECIPE_SEED } = await imp(join(rzDir, "recipeSeed.js"));
  const { DEMO_RECIPES } = await imp(join(rzDir, "demoRecipes.js"));
  const { SWAP_LIBRARY } = await imp(join(rzDir, "swapLibrary.js"));
  const recs = [];
  const mm = "MiseMatch prototype collection (published in local app); not kitchen-tested";
  for (const r of RECIPES) recs.push({ source: "misematch/recipes.js", type: "recipe", id: r.id, title: r.title, publication: mm, deps: [...new Set(r.ingredients.map((i) => `item:${i.item}`))], hash: hash(r) });
  for (const s of SWAPS) recs.push({ source: "misematch/swaps.js", type: "swap", id: s.id, title: s.label, publication: "suggested (no kitchen testing)", deps: [`recipe:${s.recipe}`, ...(s.replace?.with ?? []).map((w) => `item:${w.item}`), ...(s.add ?? []).map((a) => `item:${a.item}`)], hash: hash(s) });
  for (const b of BUNDLES) recs.push({ source: "misematch/bundles.js", type: "bundle", id: b.id, title: b.label, publication: "suggested (no kitchen testing)", deps: [`recipe:${b.recipe}`, ...b.swaps.map((x) => `swap:${x}`)], order: b.swaps, hash: hash(b) });
  for (const [id, it] of Object.entries(ITEMS)) recs.push({ source: "misematch/items.js", type: "item", id, title: it.name, publication: "fixture", deps: [], hash: hash(it) });
  for (const r of RECIPE_SEED) recs.push({ source: "rozana/recipeSeed.js", type: "recipe", id: `rozana-seed:${slug(r.title)}`, idDerived: true, title: r.title, publication: "seed; live Base44 status unverified", deps: [], hash: hash(r) });
  for (const r of DEMO_RECIPES) {
    recs.push({ source: "rozana/demoRecipes.js", type: "recipe", id: `rozana-demo:${slug(r.title)}`, idDerived: true, title: r.title, publication: "demo-only fixture", deps: [], hash: hash(r) });
    for (const v of r.variations ?? []) recs.push({ source: "rozana/demoRecipes.js", type: "version", id: `rozana-demo:${slug(r.title)}#${v.key}`, title: v.name, publication: "demo-only fixture", deps: [`recipe:rozana-demo:${slug(r.title)}`], hash: hash(v) });
    for (const s of r.swaps ?? []) recs.push({ source: "rozana/demoRecipes.js", type: "recipe-swap", id: s.key, title: `${s.from} to ${s.to}`, publication: "demo-only; held as development material", deps: [`recipe:rozana-demo:${slug(r.title)}`], hash: hash(s) });
  }
  for (const s of SWAP_LIBRARY) recs.push({ source: "rozana/swapLibrary.js", type: "general-swap", id: s.key, title: `${s.from} to ${s.to}`, publication: "general rule; ingredient role and bounds unconfirmed, ineligible", deps: [], hash: hash(s) });
  return recs;
}

async function exposure(recs) {
  const cat = await import(pathToFileURL(join(repo, "src/catalogue.js")).href);
  const eng = await import(pathToFileURL(join(repo, "src/engine.js")).href);
  const where = new Map();
  for (const r of cat.RECIPE_LIST) {
    const published = cat.isPublished(r);
    where.set(`recipe:${r.id}`, published ? "public catalogue" : "retained in data; not published, so not in the catalogue (opens from a saved record only)");
    const o = eng.allOptions(r, eng.defaultState(r));
    for (const x of [...o.singles, ...o.bundles]) where.set(`${x.kind === "swap" ? "swap" : "bundle"}:${x.id}`, published ? "offered in Explore swaps" : "retained in data");
    for (const v of o.versions) where.set(`version:${r.id}#${v.sourceKey}`, published ? "offered in Explore swaps" : "retained in data; recipe not published");
    for (const g of o.general) where.set(`general-swap:${g.id}`, "retained in data; not offered (role, quantity and serving range unconfirmed)");
    for (const h of o.holds) where.set(`recipe-swap:${h.id}`, "retained in data as development material; not offered");
  }
  return (rec) => {
    if (rec.type === "item") return "used by engine";
    const k = `${rec.type}:${rec.id}`;
    if (where.has(k)) return where.get(k);
    if (rec.type === "general-swap") return "retained in data; no exact ingredient match in any recipe";
    return "NOT REACHABLE";
  };
}

const args = process.argv.slice(2);
if (args.includes("--capture-pre")) {
  const mm = process.env.MISEMATCH_DIR; const rz = process.env.ROZANA_DIR;
  if (!mm || !rz) { console.error("Set MISEMATCH_DIR (…/js/data) and ROZANA_DIR (…/src/lib)."); process.exit(1); }
  const recs = await collect(mm, rz);
  await writeFile(PRE, JSON.stringify({ capturedAt: new Date().toISOString(), records: recs }, null, 1));
  console.log(`Captured ${recs.length} pre-build records.`);
  process.exit(0);
}

if (!existsSync(PRE)) { console.error("No pre-build snapshot. Run with --capture-pre first."); process.exit(1); }
const pre = JSON.parse(await readFile(PRE, "utf8")).records;
const post = await collect(join(repo, "sources/misematch"), join(repo, "sources/rozana"));
const where = await exposure(post);
const key = (r) => `${r.source}|${r.type}|${r.id}`;
const preMap = new Map(pre.map((r) => [key(r), r]));
const postMap = new Map(post.map((r) => [key(r), r]));
const missing = pre.filter((r) => !postMap.has(key(r)));
const added = post.filter((r) => !preMap.has(key(r)));
const changed = post.filter((r) => preMap.has(key(r)) && preMap.get(key(r)).hash !== r.hash);
const unreachable = post.filter((r) => where(r) === "NOT REACHABLE");

const UNAVAILABLE = [
  { what: "Live Base44 Recipe rows: palak paneer, chana masala, dal tadka, aloo gobi", need: "A recipe-only export of the Base44 Recipe entity (fields: id, title, status, base_servings, base_ingredients, base_instructions, variations, swaps, nutrition, nutrition_per_serving, ingredients_structured), with no user, household, plan or grocery data." },
  { what: "Live publication status of the 14 Base44 prototype seed recipes (rajma masala, kadhi pakora, Kerala coconut stew and others)", need: "The same Recipe export, to confirm which seeds exist as rows and whether each is published or draft." },
  { what: "Signed-in records (saved versions, planned meals, user-added recipes)", need: "Not requested: private user data stays out of the public demo." },
  { what: "Blended tofu in roti dough ratio", need: "Notion page \"Blended tofu instead of water in roti dough\" (Rozana / Swap library) exists but records no ratio. Kept as development material." },
];

const counts = (list) => Object.entries(list.reduce((m, r) => ((m[`${r.source} ${r.type}`] = (m[`${r.source} ${r.type}`] ?? 0) + 1), m), {})).map(([k, v]) => `| ${k} | ${v} |`).join("\n");
const md = `# Source inventory

Generated by \`npm run inventory\` on ${new Date().toISOString().slice(0, 10)}. Pre-build snapshot: \`docs/source-inventory.pre.json\`.

## Sources

| Source | Location at capture | Revision | Status |
| --- | --- | --- | --- |
| MiseMatch data (recipes, swaps, bundles, items) | \`~/Desktop/MiseMatch/js/data\` | git 69caec4, data files clean | Copied byte for byte to \`sources/misematch/\` |
| Base44 prototype (formerly Rozana): seed, demo recipes, swap library, image map, sample | \`~/Downloads/rozana/src/lib\` | git daa9f08, files clean | Copied byte for byte to \`sources/rozana/\` |
| Notion: Rozana / Swap library | Notion workspace | page edited 17 Nov 2026 | Read only; blended tofu roti entry has no ratio |
| Base44 live database | not exported | — | Unavailable (see below) |

Reconciliation targets from the brief: 39 swaps and 11 bundles (MiseMatch: ${post.filter((r) => r.type === "swap").length} swaps, ${post.filter((r) => r.type === "bundle").length} bundles); 14 seeds and 21 general swaps (Base44 prototype: ${post.filter((r) => r.source === "rozana/recipeSeed.js").length} seeds, ${post.filter((r) => r.type === "general-swap").length} general swaps).

## Record counts (post-build)

| Source and type | Records |
| --- | ---: |
${counts(post)}

## Pre/post comparison by source ID and content hash

- Missing (in pre, not post): **${missing.length}**${missing.map((r) => `\n  - ${r.source} ${r.type} ${r.id}`).join("")}
- Added (in post, not pre): **${added.length}**${added.map((r) => `\n  - ${r.source} ${r.type} ${r.id}`).join("")}
- Content changed: **${changed.length}**${changed.map((r) => `\n  - ${r.source} ${r.type} ${r.id}`).join("")}
- Not reachable in the demo UI: **${unreachable.length}**${unreachable.map((r) => `\n  - ${r.source} ${r.type} ${r.id}`).join("")}

New demo content is additive and lives outside \`sources/\`: \`DEMO_EDITORIAL\` (chana masala lead suggestion), \`DEVELOPMENT_HOLDS\`, \`EDITORIAL_RECORD\` and the display layer (\`STEP_TEXT\`, \`PROSE_AMOUNTS\`, \`NO_SWAP_SHORT\`, \`RELATED_DISH\`) in \`src/catalogue.js\`, plus one example cooking-history entry in \`src/app.js\`. Only published recipes (\`PUBLISHED\`) appear in the app's catalogue.

## Unavailable

${UNAVAILABLE.map((u) => `- **${u.what}.** ${u.need}`).join("\n")}

## Records

| Source | Type | ID | Title | Publication / state | Demo |
| --- | --- | --- | --- | --- | --- |
${post.filter((r) => r.type !== "item").map((r) => `| ${r.source} | ${r.type} | \`${r.id}\`${r.idDerived ? " (derived)" : ""} | ${r.title} | ${r.publication} | ${where(r)} |`).join("\n")}

Items (${post.filter((r) => r.type === "item").length}) are used by the engine for names, aliases, allergen tags and fixture nutrition and are listed in \`docs/source-inventory.json\`.
`;
await writeFile(join(repo, "docs/source-inventory.json"), JSON.stringify({ missing, added, changed, unreachable, unavailable: UNAVAILABLE, records: post.map((r) => ({ ...r, demo: where(r) })) }, null, 1));
await writeFile(join(repo, "docs/SOURCE-INVENTORY.md"), md);
console.log(`pre ${pre.length} · post ${post.length} · missing ${missing.length} · added ${added.length} · changed ${changed.length} · unreachable ${unreachable.length}`);
if (missing.length || changed.length || unreachable.length) process.exitCode = 1;
