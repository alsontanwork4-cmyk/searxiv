import { submitGuestWrite } from "./write-feedback.js";

const sheet = document.getElementById("report-comment-sheet");
const form = sheet?.querySelector("form[data-comment-report]");
const alert = form?.querySelector("[role=alert]");
const submit = form?.querySelector("button");
const confirmation = sheet?.querySelector("p[role=status]");

if (sheet instanceof globalThis.HTMLDialogElement && form instanceof globalThis.HTMLFormElement &&
    confirmation instanceof globalThis.HTMLParagraphElement && alert && submit) {
  let action = "";
  document.getElementById("comments-sheet")?.addEventListener("click", (event) => {
    const trigger = event.target instanceof globalThis.Element && event.target.closest("button[data-report-comment]");
    if (!(trigger instanceof globalThis.HTMLButtonElement) || !trigger.dataset.reportComment) return;
    if (submit.disabled) {
      event.stopPropagation();
      return;
    }
    action = trigger.dataset.reportComment;
    form.reset();
    form.hidden = false;
    alert.textContent = "";
    confirmation.textContent = "";
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submit.disabled || !action) return;
    submit.disabled = true;
    const reason = new globalThis.FormData(form).get("reason");
    const result = await submitGuestWrite(action, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    }, alert, "Could not send the report. Try again.", (response) => response.json());
    submit.disabled = false;
    if (result) {
      form.hidden = true;
      confirmation.textContent = "Report sent.";
      if (sheet.open) confirmation.focus();
    } else if (sheet.open) {
      submit.focus();
    }
  });
}
