# app01 demo

Explore ingredient swaps for your favorite Indian recipes. See how each change affects nutrition, flavor, and cooking time, then save the version you love.

A working demo: a checkpoint selector on the left and a phone-sized app on the right. Static HTML, CSS and JavaScript with no build step and no dependencies.

## Run

```bash
npm start
```

Open http://localhost:8080/. The app opens on Home. Checkpoints have their own routes: `#/onboarding` (Onboarding), `#/start` (Explore recipes), `#/adjust` (Compare a change), `#/cook` (Cook a version) and `#/again` (Reopen a favorite). Older links still work: `#/plan` opens Explore recipes. A server is needed because the app uses ES modules; opening `index.html` from disk won't work. Any static host serves it as-is, since every path is relative.

```bash
npm test          # engine, saved-record and preservation checks (node --test)
npm run inventory # source inventory and pre/post comparison -> docs/SOURCE-INVENTORY.md
```

Node 20.6 or newer.

## Layout

- `sources/`: byte-for-byte copies of the original data. Never edit these.
  - `misematch/`: recipes, swaps, bundles and items from MiseMatch (git 69caec4).
  - `rozana/`: seed, demo recipes, swap library, image map and sample from the earlier Base44 prototype (formerly named Rozana, git daa9f08). The folder and record IDs keep the old name so they still match the originals.
- `src/catalogue.js`: wraps the sources in one shape. `PUBLISHED` is the public catalogue (published recipes only). Holds the additive demo content: the editorial lead suggestion, development holds, the editorial record and the display layer (`STEP_TEXT`, `PROSE_AMOUNTS`, `NO_SWAP_SHORT`, `RELATED_DISH`).
- `src/engine.js`: pure logic. Derivation (linear scaling by servings ÷ base yield), nutrition from unrounded quantities, combination checks (supported, untested, blocked), serving limits, allergen disclosures, exact ingredient matching, swap rows, replace options for clashing swaps, focus ranking, the one opportunity, ingredient questions and dish search.
- `src/images.js`: which photo goes where, and why. Dish photos appear only on the dish they show.
- `src/app.js`: tabs, screens and actions. `src/store.js` handles persistence: localStorage, then sessionStorage, then memory, with a notice at each fallback.
- `src/batches.js`: Saved favorites (save, dedupe, copy at another size) and cooking history (log, migrate, cook again), as pure functions.
- `docs/SOURCE-INVENTORY.md`: every record with its source, ID, publication state and where it appears.
- `docs/EDITORIAL-NOTES.md`: display wording that differs from the sources, and why.
- `docs/METHOD-AMOUNTS-AUDIT.md`: free-text quantities, times and ratios in method steps.

## Behaviour notes

- **Onboarding.** Three short steps: welcome, what a change does (chana masala with tofu added, figures from `compare()`), and two optional choices, nutrition focus and ingredients you avoid, which write to the same Profile settings and start from what's already set. Shown on a first visit with no checkpoint in the link, from the Onboarding checkpoint in Demo controls, and from Profile → See onboarding again. Skipping or finishing lands on Home in Explore recipes. It never touches Saved or cooking history.
- **Changes, not "swaps".** Each change is named by what it does, from its data: added ("Tofu added"), replaced ("Tofu instead of paneer"), left out ("Cashews left out") or an amount changed ("More paneer"). The Adapt sheet groups changes the same way. A change chosen only for the nutrition focus is suggested, never applied for you: the recipe opens as written with that change first, marked Optional. A change needed to leave out something you avoid is a requirement: from Home it opens applied with a note and Undo, and on an original that lists it, it's shown first under "To leave out …".
- **Navigation.** Three bottom tabs: Home (recipe browser), Saved and Profile. Each tab keeps its own stack, scroll position and selection, so switching tabs or going Back returns you where you were. Tapping the current tab again returns to its first screen. Explore swaps and Preview are full-screen sheets with Close; they hide the tab bar and pin their actions to the bottom.
- **Home.** Asks "What do you feel like cooking?", then three parts. **Recommendations** come from `recommend()` in the engine. Flags in Profile are a hard exclusion: a version that lists a flagged family is never recommended, but a dish can still appear through a supported swap that leaves it out, and the reason says so. The nutrition focus is a flexible goal: dishes rank by the nutrient per serving, and a swap is chosen only when it adds at least 2 g. Default servings set the size every figure is worked out at. With nothing set, the section is titled "Good places to start" and says it isn't personalised; dishes are as written, each with the swap its page leads with. Tapping a recommendation opens the version its reason describes, with Undo back to the original. **Cook again** shows your own cooked and saved versions, newest first; with none yet, **Everyday classics** shows well-known dishes as written, leaving out ones already recommended or that list something you flag. **Browse all recipes** opens the full catalogue. Search covers dish names, descriptions and ingredient names (with aliases) across the published catalogue. There is no pantry data in the app, so recommendations don't use it.
- **Catalogue.** Only the 10 published MiseMatch recipes are listed. The 17 Base44 prototype recipes (publication unverified or demo-only) stay in the data and still open from a saved or cooked record.
- **Recipe screen.** Dish, current version, time and a compact Servings control first; original yield, multiplier and serving definition sit under Serving details. Then the decision: one specific opportunity, Explore swaps, Start cooking and Save recipe. Once a change is applied, its name and Undo appear and Start cooking moves to full width. Nutrition is grouped as "Estimated per serving" with one Estimate details disclosure (foods included, serving basis, source and ±15% ranges).
- **Adapt sheet.** Each row names the ingredient change for this batch, one outcome and its cost, and opens a preview. Apply commits; Close keeps the current recipe; Undo steps back one version at a time. When a change clashes with one already applied (tofu and paneer), it is offered as a replacement if the result is supported, and the preview names what it replaces. General-library rules, unresolved matches (foxtail millet, black chickpeas) and development holds are never offered. Asking about an ingredient answers with the actionable swaps, a short no-substitute line (garam masala), or a link to the closer dish (lentils → masoor dal tadka).
- **Nutrition focus.** Profile offers No preference, More protein or More fiber, saved on this device. Swaps that add at least 2 g of the focus nutrient a serving come first, with the reason. Smaller gains sit inside the estimate's range, so they don't count. Everything else stays listed. Changing focus never changes an applied or saved version.
- **Estimates.** Figures come from per-100 g values, shown with a ±15% range and labelled illustrative wherever they appear. Carbs aren't in the MiseMatch values, and bone-in goat has no protein or energy value, so those show "Unavailable".
- **Reopen a favorite checkpoint.** While nothing is saved, this checkpoint's Saved tab shows one read-only example (chana masala, tofu added), marked Example. It's never stored and disappears once anything real is saved; other checkpoints show the normal empty state.
- **Saved and history.** Saved holds favorites by dish, version and servings. Saving the same version at the same size twice keeps one record; "Make a different-sized copy" saves another size and leaves the first alone. Cooking history lists every cook with its date, servings and any containers. Records from the earlier one-list format are split on load: saved-but-not-cooked records move to Saved, cooked records stay in history with their original dates and yields. One example history entry is always shown.
- **Cook view.** Method first, with scaled amounts in each step and durations in bold. Parallel work is placed where it starts (the tofu is fried while the chickpeas simmer). Audited free-text liquids scale with the batch (`PROSE_AMOUNTS`). Tapping a step keeps your place, and the Ingredients jump returns to it. After "Done cooking", packing into containers is optional; "Done" finishes without it.
- **Research log.** Previews, applies, saves, cooks and focus changes are logged to `state.events` in browser storage for research. They're never shown in the UI.
- **Demo controls.** On desktop the checkpoint selector sits beside the phone. Below 760 px the app fills the screen, opens on Home, and the checkpoints are tucked behind "Demo controls" under the app.
- **Photos.** One image system: 3:2 wide frames (recipe hero, lead recommendation), 4:5 cards (shelves, Saved), 80 px square thumbnails (list rows), all with a 4 px radius and aligned to the text column. Ingredients keep a circle. Dish photos are found Pexels images; their page links and photographer credits are still pending in `assets/images/manifest.json`. Ingredient photos (`assets/images/ingredients/`, 160 and 320 px) are Unsplash images with photographer and page recorded in `src/images.js` and listed under Profile → Photo credits; ingredients without one show their initial. Where a variation is shown, a base-dish photo is captioned "Photo shows the original dish".
- **Storage.** Browser data saved under the old `rozana-demo:v1` key is read once and carried over to `app01-demo:v1`.
