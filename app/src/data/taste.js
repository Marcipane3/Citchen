// taste.js — „How was it?“ nach dem Kochen: 👍 👌 👎 sind dieselbe Bewertung wie die Sterne im Rezept (`rating`), nur schneller
// getippt. Hier steht auch, was die Vorschläge (Wochenplan, Wischkarten) daraus lesen. Rein, ohne DOM/DB.

/** Bewertung → Sterne. */
export const VERDICTS = Object.freeze({ up: 5, ok: 3, down: 1 });

/** Welcher der drei Knöpfe passt zu den Sternen? null = noch nicht bewertet. */
export const verdictOf = (rating) => (!(rating > 0) ? null : rating >= 4 ? "up" : rating > 2 ? "ok" : "down");

/** Sterne nach dem Tippen; passen sie schon zum Knopf, bleiben sie (4 Sterne werden durch 👍 nicht zu 5). */
export const ratingFor = (verdict, rating) => (verdictOf(rating) === verdict ? rating : VERDICTS[verdict]);

/** 1–2 Sterne: wird nicht mehr vorgeschlagen, auch mit ♥. */
export const isDisliked = (r) => verdictOf(r.rating) === "down";

/** ♥ oder ab 4 Sternen: wird öfter vorgeschlagen. */
export const isLoved = (r) => !isDisliked(r) && (!!r.favorite || verdictOf(r.rating) === "up");
