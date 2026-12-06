import { offlineDeckPreference } from "./offline.js";

for (const form of document.querySelectorAll("form[data-save-choice]")) {
  if (!(form instanceof globalThis.HTMLFormElement)) continue;
  const save = form.querySelector("button[type=submit]");
  // Keep the submit button if a reader has already changed the choice while the module loaded.
  if (save instanceof globalThis.HTMLButtonElement && !form.querySelector("input:checked:not([checked])")) {
    save.hidden = true;
  }
  form.addEventListener("change", () => form.requestSubmit());
}

const displayName = document.querySelector("form[data-display-name] input");
const saveName = document.querySelector("form[data-display-name] button");
if (displayName instanceof globalThis.HTMLInputElement && saveName instanceof globalThis.HTMLButtonElement) {
  const syncName = () => { saveName.disabled = displayName.value.trim() === displayName.defaultValue; };
  displayName.addEventListener("input", syncName);
  syncName();
}
const offlineSwitch = document.querySelector("[data-offline-switch]");
const offlineError = document.querySelector("[data-offline-switch-error]");
if (offlineSwitch instanceof globalThis.HTMLButtonElement && offlineError instanceof globalThis.HTMLElement) {
  const toggle = offlineSwitch;
  const error = offlineError;

  /** @param {boolean | "get"} choice */
  async function updateOfflinePreference(choice) {
    toggle.setAttribute("aria-disabled", "true");
    const enabled = await offlineDeckPreference(choice).catch(() => null);
    if (typeof enabled === "boolean") {
      toggle.setAttribute("aria-checked", String(enabled));
      toggle.disabled = false;
      error.hidden = true;
    } else {
      error.textContent = "Could not load or change offline reading on this device.";
      error.hidden = false;
    }
    toggle.removeAttribute("aria-disabled");
  }

  toggle.addEventListener("click", () => {
    if (toggle.getAttribute("aria-disabled") === "true") return;
    void updateOfflinePreference(toggle.getAttribute("aria-checked") !== "true");
  });
  void updateOfflinePreference("get");
}
