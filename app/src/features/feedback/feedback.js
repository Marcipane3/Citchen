// feedback.js — Feedback-Formular (#/feedback, US-24). Sendet über Supabase (fb_send); klappt das nicht,
// bleibt der Text stehen und lässt sich als E-Mail schicken.

import { rpc } from "../../data/supabase.js";
import { esc, appHeader, wireHeader, buildLine } from "../../ui/helpers.js";
import { navigate } from "../../router.js";
import { BUILD } from "../../version.js";
import { t } from "../../i18n.js";
import { KINDS, MAX_MESSAGE, MAX_CONTACT, newDraft, deviceLine, feedbackArgs, mailtoUrl, errorKey } from "./logic.js";

// Überlebt den Wechsel zu einer anderen Ansicht: wer einen Fehler beschreibt, schaut oft noch einmal nach.
let draft = null;

const appLine = () => `${BUILD} · ${location.hostname}`;
const device = () => deviceLine(navigator.userAgent, matchMedia("(display-mode: standalone)").matches || navigator.standalone === true);

export function renderFeedback(container) {
  draft ||= newDraft(crypto.randomUUID());
  const d = draft; // diese Ansicht bleibt bei ihrem Entwurf, auch wenn das Senden erst nach einem Wechsel fertig wird
  container.innerHTML = `
    ${appHeader({
      left: `<button class="icon-btn" id="backBtn" aria-label="${esc(t("common.back"))}" title="${esc(t("common.back"))}">←</button>`,
      title: t("feedback.title"),
      source: "feedback",
    })}
    <main class="app-main">
      <form class="card set-card" id="fb-form">
        <p class="set-note">${t("feedback.intro")}</p>
        <div role="radiogroup" aria-label="${esc(t("feedback.kindLabel"))}">
          ${KINDS.map((k) => `<label class="check"><input type="radio" name="fb-kind" value="${k}" ${d.kind === k ? "checked" : ""}/> ${t("feedback.kind." + k)}</label>`).join("")}
        </div>
        <label class="set-label" for="fb-message">${t("feedback.message")}</label>
        <textarea class="f" id="fb-message" rows="6" maxlength="${MAX_MESSAGE}" placeholder="${esc(t("feedback.placeholder"))}">${esc(d.message)}</textarea>
        <label class="set-label" for="fb-contact">${t("feedback.contact")}</label>
        <input class="f" id="fb-contact" type="text" inputmode="email" autocomplete="email" maxlength="${MAX_CONTACT}" value="${esc(d.contact)}" />
        <p class="set-note" style="margin-top:10px">${esc(t("feedback.sentAlong", { app: appLine(), device: device() }))}
          <a href="../privacy/#feedback" target="_blank" rel="noopener">${t("feedback.privacy")}</a></p>
        <button class="btn-primary" id="fb-send" type="submit" style="width:100%">${t("feedback.send")}</button>
        <p class="set-note" id="fb-status" role="status" style="margin-top:10px"></p>
        <a class="btn-sec" id="fb-mail" style="display:none;text-align:center;text-decoration:none">${t("feedback.byMail")}</a>
      </form>
      ${buildLine()}
    </main>`;

  wireHeader(container, "feedback");
  const $ = (sel) => container.querySelector(sel);
  $("#backBtn").onclick = () => navigate("settings");

  const form = $("#fb-form"), message = $("#fb-message"), status = $("#fb-status"), mail = $("#fb-mail");
  const mailHref = () => { mail.href = mailtoUrl(d, t("feedback.kind." + d.kind), appLine(), device()); };
  form.oninput = () => {
    d.kind = form.elements["fb-kind"].value;
    d.message = message.value;
    d.contact = $("#fb-contact").value;
    mailHref();
  };

  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!d.message.trim()) { status.textContent = t("feedback.empty"); message.focus(); return; }
    const btn = $("#fb-send");
    btn.disabled = true;
    mail.style.display = "none";
    status.textContent = t("feedback.sending");
    try {
      await rpc("fb_send", feedbackArgs(d, appLine(), device()));
    } catch (err) {
      console.warn("Feedback nicht gesendet:", err);
      btn.disabled = false;
      status.textContent = t("feedback.err." + errorKey(err.code));
      mailHref();
      mail.style.display = "block";
      return;
    }
    if (draft === d) draft = null;
    form.innerHTML = `
      <h3 tabindex="-1" id="fb-done">${t("feedback.thanks")}</h3>
      <p class="set-note">${t("feedback.thanksNote")}</p>
      <button class="btn-sec" id="fb-again" type="button" style="width:100%">${t("feedback.again")}</button>`;
    form.querySelector("#fb-again").onclick = () => renderFeedback(container);
    form.querySelector("#fb-done").focus();
  };
}
