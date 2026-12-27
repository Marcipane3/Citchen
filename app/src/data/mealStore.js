// mealStore.js — Ess-Protokoll und Wochenziele im Gerätespeicher (kv). Regeln in mealLog.js.
import * as db from "./db.js";
import { LOG_KEY, TARGETS_KEY, addMeals, cleanMeals, cleanTargets, dropMoved } from "./mealLog.js";

export const getMeals = async () => cleanMeals(await db.kvGet(LOG_KEY, []));
export const logMeals = (meals) => db.kvUpdate(LOG_KEY, (log) => addMeals(log, meals), []);
export const dropMovedLeftovers = (plan, today) => db.kvUpdate(LOG_KEY, (log) => dropMoved(log, plan, today), []);
export const removeMeal = (id) => db.kvUpdate(LOG_KEY, (log) => cleanMeals(log).filter((m) => m.id !== id), []);

export const getTargets = async () => cleanTargets(await db.kvGet(TARGETS_KEY, null));
export const setTargets = (targets) => db.kvSet(TARGETS_KEY, cleanTargets(targets));
export const resetTargets = () => db.kvDel(TARGETS_KEY);
