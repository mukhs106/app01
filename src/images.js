// Photos used in the app, and the job each one does. Every photo is a found
// Pexels image (see assets/images/manifest.json); credits are still pending.
// A photo appears only where it helps someone recognise a dish or understand
// a step. Recipes without a matching photo show none: no placeholders.

const WEB = "./assets/images/web/";

/** Dish photos, keyed by recipe ID. Only dishes the photo actually shows. */
export const DISH_PHOTOS = {
  "chana-masala": { file: "channa-masala-01", ext: "jpg", alt: "Chana masala with rice and coriander" },
  "chana-palak": { file: "palak-channa-01", ext: "jpg", alt: "Chana palak in a steel bowl, with roti" },
  "paneer-butter-masala": { file: "butter-paneer-01", ext: "jpg", alt: "Paneer butter masala in a white bowl" },
  "punjabi-kadhi": { file: "punjabi-kadhi-01", ext: "jpg", alt: "Kadhi in a stone bowl with a ladle" },
  "pav-bhaji": { file: "pav-bhaji-01", ext: "jpg", alt: "Pav bhaji with buttered rolls, onion and lemon" },
  "aloo-paratha": { file: "paratha-01", ext: "jpg", alt: "Stacked parathas beside a glass of chai" },
  "goat-curry": { file: "mutton-curry-rice-01", ext: "jpg", alt: "Mutton curry beside a bowl of rice" },
  "masala-chai": { file: "chai-01", ext: "jpg", alt: "Masala chai in clay cups, with fresh ginger" },
};

/** Onboarding and empty states: photos that explain a step, not a dish. */
export const STORY_PHOTOS = {
  cook: { file: "thali-no-bg-01", ext: "webp", alt: "A steel thali with curries, roti, rice and raita", cutout: true },
  pack: { file: "thali-02", ext: "jpg", alt: "Food served into the sections of a steel plate" },
  choose: { file: "spices-05", ext: "jpg", alt: "Whole and ground spices on a dark surface" },
  batches: { file: "spices-06", ext: "jpg", alt: "" }, // decorative in the empty state: the text carries the meaning
};

export const PHOTO_CREDIT = "Photos from Pexels, used under the Pexels licence. Photographer credits are still to be recorded.";

/**
 * <img> markup with 480/960 sources. `sizes` defaults to the phone's width.
 * @param {{file:string, ext:string, alt:string}} p
 */
export function photo(p, { cls = "", sizes = "(max-width: 420px) 100vw, 392px", eager = false } = {}) {
  if (!p) return "";
  const src = (w) => `${WEB}${p.file}-${w}.${p.ext}`;
  return `<img class="${cls}" src="${src(480)}" srcset="${src(480)} 480w, ${src(960)} 960w" sizes="${sizes}" alt="${p.alt.replace(/"/g, "&quot;")}" ${eager ? "" : 'loading="lazy"'} decoding="async">`;
}

export const dishPhoto = (recipeId) => DISH_PHOTOS[recipeId] ?? null;
