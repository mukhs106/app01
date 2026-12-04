# app01 demo

A working demo: a journey selector on the left and a phone-sized batch-cooking app on the right. Static HTML, CSS and JavaScript with no build step and no dependencies.

## Run

```bash
npm start
```

Open http://localhost:8080/. "Get started" opens a three-screen onboarding (no inputs, skippable). Journeys have their own routes: `#/start`, `#/plan`, `#/adjust`, `#/cook` and `#/again`. A server is needed because the app uses ES modules; opening `index.html` from disk won't work. Any static host serves it as-is, since every path is relative.

```bash
npm test          # engine and preservation checks (node --test)
npm run inventory # source inventory and pre/post comparison -> docs/SOURCE-INVENTORY.md
```

Node 20.6 or newer.

## Layout

- `sources/`: byte-for-byte copies of the original data. Never edit these.
  - `misematch/`: recipes, swaps, bundles and items from MiseMatch (git 69caec4).
  - `rozana/`: seed, demo recipes, swap library, image map and sample from the earlier Base44 prototype (formerly named Rozana, git daa9f08). The folder and record IDs keep the old name so they still match the originals.
- `src/catalogue.js`: wraps the sources in one shape. Holds the additive demo content: the editorial lead suggestion, development holds and the editorial record.
- `src/engine.js`: pure logic. Covers derivation (linear scaling by portions ÷ base yield), nutrition from unrounded quantities, combination checks (supported, untested, blocked), serving limits, allergen disclosures, exact ingredient matching, the one suggestion, and the "All swaps" list.
- `src/images.js`: which photo goes where, and why. Dish photos appear only on the dish they show; onboarding and empty states use the rest.
- `src/app.js`: journeys, screens and actions. `src/store.js` handles persistence: localStorage, then sessionStorage, then memory, with a notice at each fallback.
- `docs/SOURCE-INVENTORY.md`: every record with its source, ID, publication state and where it appears in the demo.

## Behaviour notes

- **Scaling.** Every quantity is scaled linearly, as the brief specifies. MiseMatch's `pan` and `taste` scaling hints are kept as cooking notes on those lines, not as different arithmetic.
- **Estimates.** MiseMatch figures come from per-100 g fixture values, shown with the source's ±15% range. Base44 prototype figures are authored per-serving estimates with no range. Carbs aren't in MiseMatch's fixtures, and fiber isn't in the Base44 prototype's records, so both show as "Unavailable". Bone-in goat stays unknown.
- **Suggestion.** It is shown once, at the portions decision, and only when the recipe is in its original version. Chana masala's "Add firm tofu" is an editorial pick (`DEMO_EDITORIAL`), still checked against the batch. Other recipes rank authored protein and fiber rules by per-portion change.
- **Research log.** Declines, comparisons and applies are logged to `state.events` in browser storage for research. They're never shown in the UI.
- **Batches.** Saved batches are shared across journeys and survive "Restart journey". The sample batch is a fixed fixture.
- **Numbers and sources.** The recipe page shows a one-line estimate per portion under the portion stepper. Where the numbers come from, what they cover, testing status and photo credits live on one "About these numbers" screen, not on the main screens.
- **Photos.** Found Pexels images. Licence page links and photographer credits are still pending in `assets/images/manifest.json`, so clear them before publishing. Web sizes (480/960) live in `assets/images/web/`. The apps load only those, never the originals.
- **Rename.** Browser data saved under the old `rozana-demo:v1` key is read once and carried over to `app01-demo:v1`.
