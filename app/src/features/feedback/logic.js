// logic.js — Feedback-Formular, reiner Teil (kein DOM, kein Netz): Entwurf, Angaben zum Gerät, Aufruf, E-Mail.

export const KINDS = ["bug", "idea", "other"];
export const MAX_MESSAGE = 2000; // wie fb_send in supabase/migrations
export const MAX_CONTACT = 120;
export const FEEDBACK_MAIL = "citchen.dev@gmail.com"; // steht auch in privacy/index.html

/** Leerer Entwurf. Die id bleibt beim erneuten Senden gleich: der Server ersetzt dann, statt doppelt zu speichern. */
export const newDraft = (id) => ({ id, kind: "bug", message: "", contact: "" });

/** „Android 16 · Chrome 143 · installed“ aus dem User-Agent; Unbekanntes fehlt einfach. */
export function deviceLine(ua = "", installed = false) {
  const os = [
    [/Android (\d+)/, "Android"], [/(?:iPhone|CPU) OS (\d+)/, "iOS"], [/Windows NT/, "Windows"],
    [/Mac OS X/, "macOS"], [/Linux/, "Linux"],
  ];
  const browser = [
    [/Edg(?:A|iOS)?\/(\d+)/, "Edge"], [/SamsungBrowser\/(\d+)/, "Samsung Internet"], [/(?:Firefox|FxiOS)\/(\d+)/, "Firefox"],
    [/(?:Chrome|CriOS)\/(\d+)/, "Chrome"], [/Version\/(\d+).*Safari/, "Safari"],
  ];
  const first = (list) => {
    for (const [re, name] of list) { const m = re.exec(ua); if (m) return m[1] ? `${name} ${m[1]}` : name; }
    return "";
  };
  return [first(os), first(browser), installed ? "installed" : "in the browser"].filter(Boolean).join(" · ");
}

/** Argumente für fb_send. */
export function feedbackArgs(draft, app, device) {
  return {
    p_id: draft.id, p_kind: draft.kind, p_message: draft.message.trim(),
    p_contact: draft.contact.trim() || null, p_app: app, p_device: device,
  };
}

/** Derselbe Inhalt als vorbereitete E-Mail, falls das Senden nicht klappt. */
export function mailtoUrl(draft, kindLabel, app, device) {
  const body = `${draft.message.trim()}\n\n${app}\n${device}`;
  return `mailto:${FEEDBACK_MAIL}?subject=${encodeURIComponent("Citchen feedback: " + kindLabel)}&body=${encodeURIComponent(body)}`;
}

/** Fehlercode aus rpc() → Text-Schlüssel unter feedback.err. */
export const errorKey = (code) => (code === "offline" || code === "rate" ? code : "failed");
