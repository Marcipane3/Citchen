// logic.js — reine Logik der „Longevity Kitchen“ (ohne DOM, getestet in test-longevity.js).

export const RATINGS = ["strong", "mixed", "weak", "guideline"];

/** Rezepte eines Themas, die es im Kochbuch noch gibt, in der Reihenfolge des Themas. */
export function recipesFor(topic, recipes) {
  return topic.recipes.map((id) => recipes.find((r) => r.id === id)).filter(Boolean);
}
