// wake.js — hält den Bildschirm an, solange der Kochmodus offen ist (Screen Wake Lock).
// Der Browser nimmt die Sperre jedes Mal weg, wenn die App in den Hintergrund geht oder das Handy
// gesperrt wird, und manchmal von sich aus (z. B. Energiesparmodus). Deshalb: neu anfordern bei
// Rückkehr, nach Wegnahme und, falls das Handy ablehnt, beim nächsten Antippen.

const RETRY_MS = 1000; // Pause nach einer Wegnahme, damit daraus keine Endlosschleife wird

/**
 * @param onChange(state) "on" = Bildschirm bleibt an; "off" = das Handy erlaubt es gerade nicht
 * @returns stop() — gibt die Sperre frei und hört auf, sie neu anzufordern
 */
export function keepAwake(onChange = () => {}, { nav = navigator, doc = document } = {}) {
  let lock = null, pending = false, again = false, stopped = false, retry = null;

  async function request() {
    if (stopped || lock || doc.visibilityState !== "visible") return;
    if (pending) { again = true; return; } // weg und wieder da, während noch angefragt wird
    pending = true;
    again = false;
    let got = null;
    try { got = await nav.wakeLock.request("screen"); } catch (e) { /* abgelehnt oder nicht unterstützt */ }
    pending = false;
    if (stopped) { free(got); return; } // Kochmodus inzwischen verlassen
    if (got && !got.released) {
      lock = got;
      got.addEventListener("release", () => lost(got));
      onChange("on");
    } else if (again) request();
    else if (doc.visibilityState === "visible") onChange("off");
  }

  function lost(which) {
    if (lock !== which) return;
    lock = null;
    if (stopped) return;
    clearTimeout(retry);
    retry = setTimeout(request, RETRY_MS); // im Hintergrund wirkungslos, dann holt onVisible sie zurück
  }

  function free(l) { try { if (l) Promise.resolve(l.release()).catch(() => {}); } catch (e) { /* egal */ } }

  function onVisible() {
    if (lock && lock.released) lock = null; // Ereignis "release" kommt evtl. erst danach
    request();
  }

  doc.addEventListener("visibilitychange", onVisible);
  doc.addEventListener("click", request, true);
  request();

  return () => {
    stopped = true;
    clearTimeout(retry);
    doc.removeEventListener("visibilitychange", onVisible);
    doc.removeEventListener("click", request, true);
    const l = lock;
    lock = null;
    free(l);
  };
}
