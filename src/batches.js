// Saved versions ("My batches"): pure record logic, no DOM, so it can be tested in node.
//
// A record is one recipe version someone wants to keep:
//   { id, savedAt, updatedAt, recipeId, recipeTitle, versionLabel, applied, versionKey,
//     plannedPortions, cooked, cookedAt, madeFrom, containers? }
// `containers` exists only on batches saved before packing was parked. It is kept as
// read-only history and never used for nutrition.

import { getRecipe } from "./catalogue.js";
import { versionLabel } from "./engine.js";

/** Same recipe, same rules, same authored version: the same version. Portions don't matter. */
export function versionSig(recipeId, applied, versionKey) {
  return `${recipeId}|${[...(applied ?? [])].sort().join(",")}|${versionKey ?? ""}`;
}

/**
 * Bring an older record up to the current shape. A batch that recorded containers was
 * cooked and packed, so it counts as cooked on the day it was saved. Never mutates.
 */
export function migrateBatch(b) {
  if (!b || typeof b !== "object") return b;
  if (typeof b.cooked === "boolean") return { cookedAt: null, ...b };
  const packed = b.containers != null;
  return { ...b, cooked: packed, cookedAt: packed ? b.savedAt ?? null : null };
}

/**
 * Save the current version, or update the record this draft already saved for it.
 * `saved` maps versionSig → record ID for one draft. Returns new arrays and maps; the
 * inputs are left untouched, and no other record is changed.
 * @param {object[]} batches
 * @param {{ saved: Record<string,string>, recipeId: string, portions: number, applied: string[],
 *   versionKey: string|null, cooked: boolean, now: string, madeFrom?: string|null, newId: () => string }} input
 * @returns {{ batches: object[], saved: Record<string,string>, record: object, created: boolean }}
 */
export function saveVersion(batches, { saved = {}, recipeId, portions, applied, versionKey, cooked, now, madeFrom = null, newId }) {
  const recipe = getRecipe(recipeId);
  const sig = versionSig(recipeId, applied, versionKey);
  const label = versionLabel(recipe, { portions, applied, versionKey });
  const existingId = saved[sig];
  const at = existingId ? batches.findIndex((b) => b.id === existingId) : -1;
  if (at !== -1) {
    const prev = batches[at];
    const record = {
      ...prev, updatedAt: now, plannedPortions: portions, versionLabel: label,
      // Saving again after cooking never un-cooks it.
      cooked: prev.cooked || cooked, cookedAt: cooked ? now : prev.cookedAt ?? null,
    };
    const next = batches.slice(); next[at] = record;
    return { batches: next, saved: { ...saved }, record, created: false };
  }
  const record = {
    id: newId(), savedAt: now, updatedAt: now, recipeId, recipeTitle: recipe.title, versionLabel: label,
    applied: [...applied], versionKey: versionKey ?? null, plannedPortions: portions,
    cooked, cookedAt: cooked ? now : null, madeFrom,
  };
  return { batches: [...batches, record], saved: { ...saved, [sig]: record.id }, record, created: true };
}

/** Starting state for "Make it again": a fresh draft from a record. The record is not touched. */
export function againFrom(batch, portions) {
  return { recipeId: batch.recipeId, portions, applied: [...batch.applied], versionKey: batch.versionKey ?? null, sourceBatchId: batch.id, saved: {} };
}

// ------------------------------------------------------------ Saved (favorites)
// A favorite is a version someone wants to keep, at a number of servings:
//   { id, savedAt, updatedAt, recipeId, recipeTitle, versionLabel, applied, versionKey, portions, copiedFrom? }
// Cooking history stays in the batch records above. Favorites never change when a
// recipe is cooked, when a nutrition focus changes, or when another copy is made.

/** Same version at the same number of servings: the same favorite. */
export const favoriteSig = (f) => `${versionSig(f.recipeId, f.applied, f.versionKey)}|${f.portions}`;

export function findFavorite(list, { recipeId, applied, versionKey, portions }) {
  const sig = favoriteSig({ recipeId, applied, versionKey, portions });
  return list.find((f) => favoriteSig(f) === sig) ?? null;
}

/**
 * Save a version as a favorite. A repeated save of the same version at the same servings
 * returns the existing record (created: false) and changes nothing. Never mutates.
 */
export function saveFavorite(list, { recipeId, portions, applied = [], versionKey = null, now, newId, copiedFrom = null }) {
  const existing = findFavorite(list, { recipeId, applied, versionKey, portions });
  if (existing) return { list, record: existing, created: false };
  const recipe = getRecipe(recipeId);
  const record = {
    id: newId(), savedAt: now, updatedAt: now, recipeId, recipeTitle: recipe?.title ?? recipeId,
    versionLabel: recipe ? versionLabel(recipe, { portions, applied, versionKey }) : "Original",
    applied: [...applied], versionKey: versionKey ?? null, portions, copiedFrom,
  };
  return { list: [...list, record], record, created: true };
}

/**
 * Split stored records into favorites and cooking history. Version 1 kept both in one
 * list: a record saved but never cooked was a favorite, so it moves to Saved with its
 * planned portions as its servings. Cooked records stay in history with their dates and
 * yields. Records already split pass through. Never mutates.
 */
export function splitRecords({ batches = [], saved = [] } = {}) {
  const migrated = batches.map(migrateBatch);
  const moved = migrated.filter((b) => !b.cooked).map((b) => ({
    id: b.id, savedAt: b.savedAt, updatedAt: b.updatedAt ?? b.savedAt, recipeId: b.recipeId, recipeTitle: b.recipeTitle,
    versionLabel: b.versionLabel, applied: [...(b.applied ?? [])], versionKey: b.versionKey ?? null, portions: b.plannedPortions, copiedFrom: null,
  }));
  let list = [...saved];
  for (const m of moved) if (!findFavorite(list, m)) list.push(m);
  return { saved: list, batches: migrated.filter((b) => b.cooked) };
}
