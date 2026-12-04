# Editorial notes

Display wording in the demo that differs from the source files, and why. The sources in `sources/` are never edited. Every change here is made in `src/`.

## Firm tofu vs extra-firm tofu (cm-tofu)

- **Source:** the MiseMatch swap `cm-tofu` (`sources/misematch/swaps.js`) is labelled "Add firm tofu". The ingredient it adds is the catalogue item `tofu` (`sources/misematch/items.js`), named "Extra-firm tofu".
- **Demo:** the suggestion card and the version name use the item's name: "Add 200 g extra-firm tofu to the pot", and "With extra-firm tofu" once applied. The All swaps list still shows the source label "Add firm tofu", since that's the rule's own name.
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
- Free-text amounts are never touched. They're listed in `docs/METHOD-AMOUNTS-AUDIT.md`.

## Comparison: "What you'll do differently"

- The source's per-rule `effects` (texture, aroma, richness, acidity, cooking, unchanged), `requires`, `planAhead`, `balance` and the step changes are merged into one list in the order the cook meets them. `aroma` is shown as "Taste" and `unchanged` as "Stays the same".
- `effects.quantity` (e.g. "Adds 200 g tofu for 4 servings") isn't repeated there, because its numbers are written for 4 portions. The "For the whole batch" table shows the same change scaled to the batch.
- For authored versions (Base44 prototype), changed steps don't show "Was:" text. Those versions rewrite the whole method, so pairing steps by position would show the wrong old step.

## Onboarding and empty state

- The second onboarding screen ("Pack it, then see what each one holds") and the My batches empty state described packing. With packing parked they now describe cooking and keeping a version. This copy is demo-only, with no source equivalent.
