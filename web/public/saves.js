import { submitGuestWrite } from "./write-feedback.js";

const prompt = /** @type {HTMLDialogElement | null} */ (document.getElementById("save-paper"));
const savesPath = "/api/library/saves";

/** @param {Element} control @param {Set<string>} savedPapers */
function enableAccountSave(control, savedPapers) {
  const arxivId = control.getAttribute("data-paper-save");
  const button = control.querySelector("button");
  const mark = button?.querySelector("span");
  const feedback = control.querySelector("[role=alert]");
  if (!arxivId || !button?.disabled || !mark || !feedback) return;

  let saved = savedPapers.has(arxivId);
  const render = () => {
    mark.hidden = !saved;
    button.setAttribute("aria-pressed", String(saved));
  };
  button.addEventListener("click", async () => {
    if (button.hasAttribute("aria-disabled")) return;
    button.setAttribute("aria-disabled", "true");
    const changed = await submitGuestWrite(
      `${savesPath}/${encodeURIComponent(arxivId)}`, { method: saved ? "DELETE" : "PUT" },
      feedback, "Could not update your Reading List. Try again.", async () => true,
    );
    if (changed) {
      saved = !saved;
      render();
    }
    button.removeAttribute("aria-disabled");
  });
  render();
  feedback.textContent = "";
  button.disabled = false;
}

/** @param {ParentNode} root */
export async function initializeSaves(root) {
  const controls = [...root.querySelectorAll("[data-paper-save]:has(button:disabled)")];
  if (!controls.length || !navigator.onLine) return;

  if (prompt) {
    const title = prompt.querySelector("[data-save-paper-name]");
    const input = /** @type {HTMLInputElement | null} */ (prompt.querySelector("input[name=savePaper]"));
    for (const control of controls) {
      const button = control.querySelector("button");
      if (!button) continue;
      button.addEventListener("click", () => {
        if (title) title.textContent = control.closest("[data-carousel]")?.getAttribute("aria-label") ?? "";
        if (input) input.value = control.getAttribute("data-paper-save") ?? "";
        prompt.showModal();
      });
      button.setAttribute("aria-haspopup", "dialog");
      button.disabled = false;
    }
    return;
  }

  const query = new globalThis.URLSearchParams();
  for (const control of controls) query.append("paper", control.getAttribute("data-paper-save") ?? "");
  try {
    const response = await globalThis.fetch(`${savesPath}?${query}`);
    if (response.ok) {
      const { account, saved } = await response.json();
      if (account) {
        const savedPapers = new Set(/** @type {string[]} */ (saved));
        for (const control of controls) enableAccountSave(control, savedPapers);
      }
      return;
    }
  } catch {
    // The control stays disabled when its state is unavailable.
  }
  for (const control of controls) {
    const feedback = control.querySelector("[role=alert]");
    if (feedback) feedback.textContent = "Could not load your Reading List. Reload to try again.";
  }
}
