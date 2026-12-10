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

- **Onboarding.** Four short steps: welcome, what a change does (chana masala with tofu added, figures from `compare()`), goals and ingredients you avoid (both optional, written to the same Profile settings and starting from what's already set), then "What should we call you?" (optional; Home greets you by name). The last step ends on a larger "Show my recommendations" button. Shown on a first visit with no checkpoint in the link, from the Onboarding checkpoint and from Profile → See onboarding again. Skipping or finishing lands on Home. It never touches Saved or cooking history.
- **Changes, not "swaps".** Each change is named by what it does, from its data: added ("Tofu added"), replaced ("Tofu instead of paneer"), left out ("Cashews left out") or an amount changed ("More paneer"). The Adapt sheet groups changes the same way. **Recipes always open as written**, never already adapted. A change for your goals is suggested first, marked Optional; a change needed to leave out something you avoid is shown first under "To leave out …". Nothing is applied until you apply it. When a change brings in an ingredient the recipe already lists (butter → neutral oil where there's oil already), it's listed once with the amounts added together, and the method names it once.
- **Navigation.** Three bottom tabs: Home (recipe browser), Saved and Profile. Each tab keeps its own stack, scroll position and selection, so switching tabs or going Back returns you where you were. Tapping the current tab again returns to its first screen. Adapt and Preview are full-screen sheets with Close; they hide the tab bar and pin their actions to the bottom. The active tab is shown by weight and a solid icon, with no underline. Hover only changes opacity.
- **Home.** A greeting when you've given a name, "What do you feel like cooking?", search, then three parts. **Recommendations** come from `recommend()` in the engine. What you avoid is a hard exclusion: a version that lists it is never recommended, but a dish can still appear when a supported change leaves it out ("Can be made without dairy"). Goals are flexible: dishes rank by the first goal, and a change is suggested only when it meets at least one goal by enough to matter and sets none of the others back by as much. Reasons are short pills, with the ingredient's circle for a suggested change. Your profile shows as small tags under the heading. With nothing set, the section is "Good places to start" and each dish is described as written. **Cook again** shows your own cooked and saved versions; with none yet, **Everyday classics** shows well-known dishes as written. **Browse all recipes** opens the full catalogue. Search covers dish names, descriptions and ingredient names (with aliases).
- **Catalogue.** Only the 10 published MiseMatch recipes are listed. The 17 Base44 prototype recipes (publication unverified or demo-only) stay in the data and still open from a saved or cooked record.
- **Recipe screen.** Dish, current version, time and a compact Servings control first; original yield, multiplier and serving definition sit under Serving details. Then the decision: a required or optional change, Adapt recipe, Start cooking and Save recipe. Once a change is applied, its name and Undo appear and Start cooking moves to full width. Nutrition is grouped as "Estimated per serving" with one Estimate details disclosure (foods included, serving basis, source and ±15% ranges).
- **Adapt sheet.** "Your changes" lists what's applied, each with its ingredient circle. With one change, Undo goes straight back to the original, since removing it is just the original; with more, Remove opens a preview of the result. Below that, changes that meet your goals come first ("For your goals", with the goals each meets as pills), then the rest grouped by kind. Each row names the change, one outcome and its cost, and opens a preview. When a change clashes with one already applied (tofu and paneer), it is offered as a replacement if the result is supported. General-library rules, unresolved matches (foxtail millet, black chickpeas) and development holds are never offered. Asking about an ingredient answers with the actionable changes, a short no-substitute line (garam masala), or a link to the closer dish (lentils → masoor dal tadka).
- **Preview.** Pictures first, then figures. The change is shown with circles (the dish + what's added, the old ingredient crossed out → the new one), then an at-a-glance row: gains filled, costs outlined, anything added that you avoid bordered. In the pot lists each changed ingredient with its circle and the old amount struck through. Per serving and Time use the same paired bars throughout: hatched for now, solid for the change, with the difference at the right.
- **Goals.** Profile offers any number of: More protein, More fiber, Fewer calories, Less fat and Quicker to cook (`GOALS` in the engine). A change meets a goal only by enough to matter, about the size of the estimate's own range: 2 g protein or fiber, 60 kcal, 3 g fat or 10 minutes a serving. There's no carbs goal, because the data has no carb values. Older saves with one nutrition focus carry over as one goal. Changing goals never changes an applied or saved version.
- **Ingredients you avoid.** Allergen chips plus "Add your own" (onion, garlic…), with suggestions from the ingredient list. Typed ingredients match an ingredient's name or alias as a whole word only. Both read the recipe's ingredient list, never the products you buy, so the app always says to check labels and never calls a dish safe.
- **Estimates.** Figures come from per-100 g values, shown with a ±15% range and labelled illustrative wherever they appear. Carbs aren't in the MiseMatch values, and bone-in goat has no protein or energy value, so those show "Unavailable".
- **Demo recipe.** Saved always shows one read-only recipe (chana masala, tofu added), tagged Demo, alongside anything you save. It's never stored. The example cooking-history entry is tagged Demo too.
- **Saved and history.** Saved holds favorites by dish, version and servings. Saving the same version at the same size twice keeps one record; "Make a different-sized copy" saves another size and leaves the first alone. Cooking history lists every cook with a thumbnail, its date, servings and any containers; Profile shows the latest three. Records from the earlier one-list format are split on load.
- **Cook view.** Method first, with scaled amounts in each step and durations in bold. Parallel work is placed where it starts (the tofu is fried while the chickpeas simmer). Audited free-text liquids scale with the batch (`PROSE_AMOUNTS`). Tapping a step keeps your place, and the Ingredients jump returns to it. After "Done cooking", packing into containers is optional; "Done" finishes without it.
- **Research log.** Previews, applies, saves, cooks and goal and avoid changes are logged to `state.events` in browser storage for research. They're never shown in the UI.
- **Demo controls.** On desktop, "Walk through app 01" sits beside the phone: a vertical line with a dot per checkpoint (done and current dots filled, the rest outlined) and an outlined Restart this checkpoint button. Below 760 px the app fills the screen, opens on Home, and the checkpoints are tucked behind "Demo controls" under the app.
- **Photos.** One image system: 3:2 wide frames (recipe hero, lead recommendation), 4:5 cards (shelves, Saved), square thumbnails (list rows), all with a 4 px radius. Each dish photo has a focal point (`pos` in `src/images.js`) so the food stays centred in any crop. Ingredients use circles, on Home pills, in Adapt and in Preview. Credits are listed only under Profile → Photo credits, never beside a photo. Chana palak, aloo paratha and punjabi kadhi are Unsplash photos; the other dish photos are Pexels images whose page links and photographer credits are still pending. Ingredient photos (`assets/images/ingredients/`, 160 and 320 px) are Unsplash images; ingredients without one show their initial.
- **Storage.** Browser data saved under the old `rozana-demo:v1` key is read once and carried over to `app01-demo:v1`.
