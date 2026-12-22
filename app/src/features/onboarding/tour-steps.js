// tour-steps.js — die Schritte der Tour (#200) samt KI-Schritt (#201) und der Regel, wann sie von selbst startet.

import { state } from "../../store.js";
import { t } from "../../i18n.js";
import { currentRoute } from "../../router.js";
import { startTour } from "../../ui/tour.js";
import { isPremium } from "../../ai/gate.js";
import { openDetail } from "../cookbook/detail.js";
import { connectionHtml, wireConnection } from "../settings/aiSettings.js";

const TOUR_KEY = "kochv2_tour"; // "new" = frisch installiert, Tour steht noch aus · "seen" = lief schon

function aiPanel(el, { setNext, setBusy }) {
  const label = () => setNext(t(isPremium() ? "tour.next" : "tour.aiSkip"));
  el.innerHTML = connectionHtml();
  wireConnection(el, { onChange: label, onBusy: setBusy });
  label();
}

export function tourSteps(recipes) {
  const r = recipes.find((x) => x.ingredients?.length && x.steps?.length);
  const step = (k, rest) => ({ title: t(`tour.${k}T`), text: t(`tour.${k}B`), ...rest });
  return [
    step("cookbook", { route: "cookbook", target: ".app-header .search-wrap, #chips" }),
    ...(r ? [
      step("recipe", { route: "cookbook", open: () => openDetail(r.id), target: ".sheet .add-ing-shop" }),
      step("cooking", { route: "cook/" + encodeURIComponent(r.id), target: ".cook-top .modeswitch" }),
    ] : []),
    step("lager", { route: "lager", target: "#pantry-groups .lager-cat:first-child + .stock-grid" }),
    step("shopping", { route: "shopping", target: "#shop-sync .sl-sync" }),
    step("planner", { route: "planner", target: ".plan-controls" }),
    step("capture", { route: "capture", target: "#card-photo h3, #cap-photo" }),
    step("assistant", { route: "assistant", target: '.tabbar .tab[data-go="assistant"]' }),
    step("ai", { route: "assistant", panel: aiPanel }),
    step("google", { route: "cookbook", target: "#menuBtn" }),
  ];
}

const markSeen = () => { try { localStorage.setItem(TOUR_KEY, "seen"); } catch (e) { /* privater Modus */ } };

/** Erst das Ende zählt als gesehen: schließt das Handy die App zwischendurch, kommt die Tour beim nächsten Start wieder. */
export const showTour = () => startTour(tourSteps(state.recipes), { onEnd: markSeen });

/** Nur nach einer Neuinstallation (leerer Speicher), nicht bei bestehenden Nutzern nach einem Update. */
export function markFirstRun() {
  try { if (!localStorage.getItem(TOUR_KEY)) localStorage.setItem(TOUR_KEY, "new"); } catch (e) { /* privater Modus: keine Tour */ }
}

/** Startet die Tour nach der Installation. Wer über einen direkten Link kommt oder schon etwas geöffnet hat, sieht sie beim nächsten Start. */
export function maybeShowTour() {
  try {
    if (localStorage.getItem(TOUR_KEY) !== "new") return;
  } catch (e) { return; }
  if (currentRoute()?.segments[0] === "cookbook" && !document.querySelector(".overlay")) showTour();
}
