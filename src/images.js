// Photos used in the app, and the job each one does. Dish photos are found Pexels
// images (see assets/images/manifest.json; their credits are still pending).
// Ingredient photos are Unsplash images or generated images supplied for this project,
// credited below and on the Photo credits screen.
// A photo appears only where it helps someone recognise a dish or understand
// a step. Recipes without a matching photo show none: no placeholders.

const WEB = "./assets/images/web/";
const ING = "./assets/images/ingredients/";

/** Dish photos, keyed by recipe ID. Only dishes the photo actually shows. */
export const DISH_PHOTOS = {
  // `pos` is the object-position that keeps the food in the middle of any crop.
  "chana-masala": { file: "channa-masala-01", ext: "jpg", pos: "58% 50%", alt: "Chana masala with rice and coriander" },
  "chana-palak": { file: "chana-palak-02", ext: "jpg", pos: "45% 62%", alt: "Spinach and chickpeas in a cast-iron pan, with rice and flatbread" },
  "paneer-butter-masala": { file: "butter-paneer-01", ext: "jpg", pos: "57% 38%", alt: "Paneer butter masala in a white bowl" },
  "punjabi-kadhi": { file: "punjabi-kadhi-02", ext: "jpg", pos: "64% 42%", alt: "Kadhi in a black bowl, with rice and cucumber" },
  "pav-bhaji": { file: "pav-bhaji-01", ext: "jpg", pos: "42% 62%", alt: "Pav bhaji with buttered rolls, onion and lemon" },
  "aloo-paratha": { file: "aloo-paratha-02", ext: "jpg", pos: "50% 38%", alt: "Stacked aloo parathas on a white plate" },
  "goat-curry": { file: "mutton-curry-rice-01", ext: "jpg", pos: "50% 45%", alt: "Mutton curry beside a bowl of rice" },
  "masala-chai": { file: "chai-01", ext: "jpg", pos: "50% 45%", alt: "Masala chai in clay cups, with fresh ginger" },
};

/** Dish photos from Unsplash, credited on the Photo credits screen only. */
export const DISH_CREDITS = {
  "chana-palak": { by: "Jannis Brandt", url: "https://unsplash.com/photos/green-vegetables-and-cooked-rice-in-black-frying-pan-kFOjJHCcuKo" },
  "aloo-paratha": { by: "Rimsha Noor", url: "https://unsplash.com/photos/a-plate-of-flat-bread-on-a-wooden-table-uOcFC1NH5h0" },
  "punjabi-kadhi": { by: "fuseviews", url: "https://unsplash.com/photos/a-plate-of-food-with-rice-cucumbers-and-sauce-5ecB_FyJrk0" },
};

/** Onboarding and empty states: photos that explain a step, not a dish. */
export const STORY_PHOTOS = {
  cook: { file: "thali-no-bg-01", ext: "webp", alt: "A steel thali with curries, roti, rice and raita", cutout: true },
  pack: { file: "thali-02", ext: "jpg", alt: "Food served into the sections of a steel plate" },
  choose: { file: "spices-05", ext: "jpg", alt: "Whole and ground spices on a dark surface" },
  batches: { file: "spices-06", ext: "jpg", alt: "" }, // decorative in the empty state: the text carries the meaning
};

export const PHOTO_CREDIT = "Dish photos are from Pexels and Unsplash. Ingredient photos are from Unsplash, or are generated images supplied for this project.";

/**
 * <img> markup with 480/960 sources. `sizes` defaults to the phone's width.
 * @param {{file:string, ext:string, alt:string}} p
 */
export function photo(p, { cls = "", sizes = "(max-width: 420px) 100vw, 392px", eager = false } = {}) {
  if (!p) return "";
  const [lo, hi] = p.w ?? [480, 960]; // dish photos 480/960, ingredient photos 160/320 or one small size
  const src = (w) => `${p.dir ?? WEB}${p.file}-${w}.${p.ext}`;
  const set = hi ? `srcset="${src(lo)} ${lo}w, ${src(hi)} ${hi}w" sizes="${sizes}"` : "";
  return `<img class="${cls}" src="${src(lo)}" ${set} ${p.pos ? `style="object-position:${p.pos}"` : ""} alt="${p.alt.replace(/"/g, "&quot;")}" ${eager ? "" : 'loading="lazy"'} decoding="async">`;
}

export const dishPhoto = (recipeId) => DISH_PHOTOS[recipeId] ?? null;

// ------------------------------------------------------------ ingredient images
// One place for ingredient pictures. Swap rows show a 44px circle: a local photo
// when one is listed here, otherwise a monochrome placeholder with the ingredient's
// initial. Only local files belong in this map. The Base44 prototype's remote image
// URLs (sources/rozana/ingredientImages.js) are never loaded.

/** Ingredient photos from Unsplash: [item ID from sources/misematch/items.js, photographer, Unsplash photo slug]. */
const ING_CREDITS = [
  ["tofu", "Kamala Bright", "a-pile-of-tofu-cubes-sitting-on-top-of-a-cutting-board-SGSJOJcEIL8"],
  ["canned-tomatoes", "stephan de MARANTHI", "tomato-sauce-being-stirred-with-a-wooden-spoon-GDn4iLAJijo"],
  ["dried-chickpeas", "engin akyurt", "a-close-up-of-a-bunch-of-brown-and-black-speckles-DPB7dwhnV5I"],
  ["ground-ginger", "David Gabrielyan", "brown-powder-on-white-surface-rzrfWXiEWVc"],
  ["spinach-frozen", "chiara conti", "green-leaves-4TY1uOJ5LG4"],
  ["spinach-fresh", "Shutter Sphere Collective", "fresh-green-spinach-leaves-6AAptb2kBak"],
  ["kale", "Deborah Rainford", "green-leaves-in-macro-lens-3uJcymbLnYA"],
  ["fresh-tomatoes", "engin akyurt", "red-tomatoes-on-brown-wooden-table-eb26eV-ys_k"],
  ["frozen-peas", "Artie Kostenko", "green-round-fruits-in-close-up-photography-Sgnhru4-z78"],
  ["brown-basmati", "Utsman Media", "a-close-up-of-a-pile-of-brown-rice-tyVcPQfncrg"],
  ["eggs", "Erol Ahmed", "brown-chicken-eggs-in-carton-leOh1CzRZVQ"],
  ["moong-dal", "Jaspreet Kalsi", "a-close-up-of-a-pile-of-yellow-corn-fG-hTySl7kI"],
  ["red-lentils", "Łukasz Rawa", "brown-and-black-dried-leaves-HoEYJxkVJk8"],
  ["neutral-oil", "jonathan ocampo", "oil-dispenser-bottle-iCgfwfqgdzo"],
  ["coconut-milk", "Tijana Drndarski", "white-round-cake-with-white-cream-on-brown-wooden-round-tray-BNZrKnocA3c"],
  ["oat-milk", "Eiliv Aceron", "person-pours-milk-into-glass-_8bnn1GqX70"],
  ["soy-milk", "Mae Mu", "white-powder-in-bowl-3d4VRbKaYBE"],
  ["sunflower-seeds", "Łukasz Rawa", "brown-and-black-dried-leaves-NDro8tjU4e0"],
  ["cashews", "Kischmisch", "a-pile-of-cashews-sitting-on-top-of-a-table-Su__nb7MsEo"],
  ["lamb-bone-in", "Usman Yousaf", "raw-meat-on-blue-ceramic-bowl-eOktYr3tAMo"],
];

/**
 * Generated ingredient photos supplied with the project (assets/images/manifest.json lists
 * each source file): [item ID, size in px]. Cropped square from 119 px originals and kept at
 * that size, which covers the 44 px circle; one file each, no srcset.
 */
const ING_GENERATED = [
  ["paneer", 80],
  ["potato", 84],
  ["cauliflower", 80],
  ["chana-dal", 84],
  ["basmati", 80],
  ["ghee", 76],
  ["yogurt", 84],
  ["soy-yogurt", 80],
  ["milk", 84],
];

/** Local ingredient photos, keyed by item ID. */
export const INGREDIENT_PHOTOS = Object.fromEntries([
  ...ING_CREDITS.map(([id]) => [id, { file: id, ext: "jpg", dir: ING, w: [160, 320], alt: "" }]),
  ...ING_GENERATED.map(([id, px]) => [id, { file: id, ext: "jpg", dir: ING, w: [px], alt: "" }]),
]);

/** Credits for the ingredient photos, for the Photo credits screen. Generated ones have no `url`. */
export const INGREDIENT_CREDITS = [
  ...ING_CREDITS.map(([id, by, slug]) => ({ item: id, by, url: `https://unsplash.com/photos/${slug}` })),
  ...ING_GENERATED.map(([id]) => ({ item: id, by: "Generated image", url: null })),
];

/**
 * 44px circle for an ingredient: a local photo if one exists, else its initial.
 * Always decorative: the row's text names the ingredient.
 * @param {string|null} itemId
 * @param {string} name readable name, used for the initial
 */
export function ingredientAvatar(itemId, name, { size = "" } = {}) {
  const p = itemId ? INGREDIENT_PHOTOS[itemId] : null;
  const cls = `avatar${size ? ` avatar--${size}` : ""}`;
  const initial = (String(name ?? "").trim().charAt(0).toUpperCase() || "·").replace(/[<>&"']/g, "");
  if (p) return `<span class="${cls}" data-initial="${initial}" aria-hidden="true">${photo(p, { sizes: "64px" })}</span>`;
  return `<span class="${cls} avatar--initial" aria-hidden="true">${initial}</span>`;
}
