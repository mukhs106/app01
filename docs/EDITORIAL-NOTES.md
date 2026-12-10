# Editorial notes

Display wording in the demo that differs from the source files, and why. The sources in `sources/` are never edited. Every change here is made in `src/`.

## Firm tofu vs extra-firm tofu (cm-tofu)

- **Source:** the MiseMatch swap `cm-tofu` (`sources/misematch/swaps.js`) is labelled "Add firm tofu". The ingredient it adds is the catalogue item `tofu` (`sources/misematch/items.js`), named "Extra-firm tofu".
- **Demo:** the suggestion card and the version name use the item's name: "Add 200 g extra-firm tofu to the pot", and "With extra-firm tofu" once applied. Swap rows also lead with the scaled change ("Add 200 g extra-firm tofu"). The source label "Add firm tofu" survives only in data and in the research log.
- **Why:** the item record is the one that carries the quantity, nutrition and allergen data, so its name is the one that matches what's being estimated. The mismatch is left in the source for whoever owns MiseMatch to settle. It matters in the kitchen: firm and extra-firm tofu press and fry differently.
- **Where:** `changeSummary` and `versionLabel` in `src/engine.js`.

## Version names for rules that only add an ingredient

- **Source:** rules that only add an ingredient are labelled as instructions: "Add paneer", "Add firm tofu", "Add frozen spinach".
- **Demo:** as a version name (the recipe header, My batches, Undo) they read as the state they leave the dish in, built from the catalogue item names, e.g. "With extra-firm tofu" or "With frozen spinach". Rules that replace or leave out an ingredient keep their source label ("Canned tomatoes", "Coconut milk for cream"). Authored bundles keep their bundle label. Saved records are relabelled the same way when shown, so older records read like new ones.
- **Where:** `versionLabel` in `src/engine.js`.

## Suggestion card wording

- **Headline:** built from the comparison's changed ingredient rows, scaled to the batch: "Add <amount> <item> to the pot", "Use <amount> <item> instead of <amount> <item>", or "Leave out the <item>". When an authored version changes more than two ingredients, the headline names two and counts the rest.
- **Second line:** the per-portion protein and fiber change, the extra minutes (the rule's `minutesDelta`), then the rule's `planAhead` and `requires` text with the first letter lower-cased and the full stop dropped (e.g. "press the tofu for 10 minutes before frying"). Protein or fiber changes under 2 g a portion are left out of the card because they fall within the estimate's own range. The comparison screen still shows them.
- Nothing on the card is hard-coded per recipe. It all comes from `compare()`.

## Inline amounts in cook-view steps

- Measured amounts read "<amount> <item>" and drop a leading "the": "Add the {chickpeas}" becomes "Add 480 g chickpeas".
- Counted items keep the noun and put the count in brackets, so no plural is guessed: "Add the onion (2)", "a squeeze of lemon (½)".
- Item names in steps use the catalogue's short name, as the source steps already did.
- Free-text amounts are listed in `docs/METHOD-AMOUNTS-AUDIT.md`. Only the audited liquids in `PROSE_AMOUNTS` change (see below); every other free-text amount is left as written.

## Comparison: "What you'll do differently"

- The source's per-rule `effects` (texture, aroma, richness, acidity, cooking, unchanged), `requires`, `planAhead`, `balance` and the step changes are merged into one list in the order the cook meets them. `aroma` is shown as "Taste" and `unchanged` as "Stays the same".
- `effects.quantity` (e.g. "Adds 200 g tofu for 4 servings") isn't repeated there, because its numbers are written for 4 portions. The "For the whole batch" table shows the same change scaled to the batch.
- For authored versions (Base44 prototype), changed steps don't show "Was:" text. Those versions rewrite the whole method, so pairing steps by position would show the wrong old step.

## Parallel work in the method (STEP_TEXT)

- **Source:** `cm-tofu` adds a step after s6: "Pan-fry the {tofu} in a little oil until golden, about 6 minutes, then fold it in for the last 2 minutes."
- **Demo:** "While the chickpeas simmer, pan-fry the {tofu} in a little oil until golden, about 6 minutes. Fold it in for the last 2 minutes of simmering." The amount still comes from the placeholder. The rule's `minutesDelta` (15 min) is unchanged, so the time cost shown is the source figure, not a re-estimate.
- **Where:** `STEP_TEXT` in `src/catalogue.js`, applied in `deriveCatalogue`.

## Free-text amounts that scale (PROSE_AMOUNTS)

- Rows marked "scales with batch" in `docs/METHOD-AMOUNTS-AUDIT.md` for published recipes: chana masala's "about 250 ml" water, dried chickpeas' "a cup of the cooking liquid" (240 ml), paneer butter masala's "about 60 ml" blending water and goat curry's "500 ml" hot water.
- At the base yield the source words show unchanged. At other sizes the phrase becomes the scaled amount, rounded like the ingredient list ("about 500 ml" at 8 servings). Judgment-call times and by-eye amounts are left as written.

## Ingredient questions

- **Garam masala:** the source `noSwap` reason is replaced by "No suggested substitute for this blend." (`NO_SWAP_SHORT`).
- **Lentils in chana masala:** the source `unsupported` reason is shortened and links to masoor dal tadka (`RELATED_DISH`). Paneer butter masala's chickpea note links to chana masala the same way. Other `unsupported` entries keep their source reason.
- **Black chickpeas and foxtail millet:** these exist only as general-library rules. General rules are no longer shown, so neither appears. Dried chickpeas (an authored rule) is the only chickpea swap offered.

## Rule names in running text

- Add-only rules read as "Add extra-firm tofu" when named as a change (Replaces…, Undo, untested pairings), built from the catalogue item, for the same reason as the version names above.
- "per portion" is now "per serving" throughout, to match the Servings control.

## Home and empty state

- The onboarding screens are gone; Home shows a real dish and a real change instead. The Saved empty state says "Nothing saved yet" with an "Explore recipes" action. This copy is demo-only, with no source equivalent.

## Version names by kind of change (Dec 2026)

- **Source:** rule labels are mostly bare nouns ("Extra-firm tofu", "Canned tomatoes") or instructions ("Add firm tofu").
- **Demo:** version names say what kind of change was made, built from the data: "Tofu added" (adds), "Tofu instead of paneer" (replaces), "Canned tomatoes instead of fresh" (another form of the same ingredient, `FORM_WORD`), "Cashews left out" (omits), "More paneer" (one amount changed). Rules that change several amounts keep their source label ("More dal, less rice"); authored bundles keep their bundle label. Replaces "With extra-firm tofu", which user testing read as a tofu-based dish.

## Shorter combination names (Dec 2026)

- **Source:** some authored bundle labels are long, e.g. "Plant-based, nut-free, with coconut, more tofu".
- **Demo:** `BUNDLE_SHORT` in `src/catalogue.js` drops only filler words. Every element someone cooks or avoids by stays: plant-based, nut-free, coconut (present or not), cashews, dairy, extra tofu, fresh tomatoes.
  - "No fresh tomatoes, more protein without dairy" → "No fresh tomatoes, more protein, no dairy"
  - "More protein and fiber without dairy" → "More protein and fiber, no dairy"
  - "Plant-based, nut-free, with coconut" → "Plant-based, nut-free, coconut"
  - "Plant-based, nut-free, with coconut, more tofu" → "Plant-based, nut-free, coconut, more tofu"
  - "Plant-based, keeping the cashews" → "Plant-based, with cashews"
  - Kept as written: "Plant-based, nut-free, no coconut" and "…, no coconut, more tofu" (nothing can go without losing meaning), and every label of 32 characters or fewer.
