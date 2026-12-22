// baseLang.js — Prüfungen für die übersetzten Starter-Rezepte (B2). Nur noch von den Werkzeugen genutzt
// (tools/build-snapshots.mjs, tools/check-snapshots.mjs); die App zeigt seit E2 (#196) den gespeicherten Text.
// Übersetzt sind nur name, ingredients[], steps[], tips. Fällt mit den Wörterbüchern in E3 (#198) weg.

/**
 * Überlagert die übersetzten Inhaltsfelder auf ein deutsches Basis-Rezept.
 * Fehlt/leer eine Übersetzung, bleibt der deutsche Wert (graceful fallback).
 * Genutzt vom Generator, um vollständige Sprach-Snapshots zu bauen.
 */
export function overlayTranslation(base, tr) {
  const out = { ...base };
  if (!tr || typeof tr !== "object") return out;
  if (typeof tr.name === "string" && tr.name.trim()) out.name = tr.name;
  if (Array.isArray(tr.ingredients) && tr.ingredients.length) out.ingredients = tr.ingredients.slice();
  if (Array.isArray(tr.steps) && tr.steps.length) out.steps = tr.steps.slice();
  if (typeof tr.tips === "string" && tr.tips.trim()) out.tips = tr.tips;
  return out;
}

/** Zählt 🛒-Einkaufsmarker in den Zutaten — Generator-Schutz gegen Marker-Verlust. */
export function countShoppingMarkers(recipe) {
  const join = (recipe && Array.isArray(recipe.ingredients) ? recipe.ingredients : []).join(" ");
  return (join.match(/🛒/g) || []).length;
}

/**
 * Validiert eine Übersetzung gegen das deutsche Original. Gibt Warnungen zurück
 * (leeres Array = sauber). Der Generator nutzt das als Qualitäts-Gate.
 */
export function checkTranslation(base, tr) {
  const warns = [];
  if (!tr || typeof tr !== "object") return ["Übersetzung fehlt komplett"];
  if (!tr.name || !String(tr.name).trim()) warns.push("name leer");
  const baseIng = Array.isArray(base.ingredients) ? base.ingredients.length : 0;
  const trIng = Array.isArray(tr.ingredients) ? tr.ingredients.length : 0;
  if (baseIng !== trIng) warns.push(`Zutaten-Anzahl ${trIng}≠${baseIng}`);
  const baseSteps = Array.isArray(base.steps) ? base.steps.length : 0;
  const trSteps = Array.isArray(tr.steps) ? tr.steps.length : 0;
  if (baseSteps !== trSteps) warns.push(`Schritt-Anzahl ${trSteps}≠${baseSteps}`);
  const baseMk = countShoppingMarkers(base);
  const trMk = countShoppingMarkers({ ingredients: tr.ingredients });
  if (baseMk !== trMk) warns.push(`🛒-Marker ${trMk}≠${baseMk}`);
  return warns;
}
