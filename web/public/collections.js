import { openSheet } from "./reader-sheets.js";
import { submitGuestWrite } from "./write-feedback.js";

const collectionsPath = "/api/library/collections";

/** @typedef {(saved: boolean, feedback: Element) => Promise<boolean>} ChangeSave */

/** @param {string} id @param {string} arxivId @param {boolean} saved @param {Element} feedback */
async function changeCollectionSave(id, arxivId, saved, feedback) {
  const path = `${collectionsPath}/${encodeURIComponent(id)}/papers/${encodeURIComponent(arxivId)}`;
  return Boolean(await submitGuestWrite(path, { method: saved ? "PUT" : "DELETE" },
    feedback, "Could not update this collection. Try again.", async () => true));
}

/**
 * @param {HTMLTemplateElement} template @param {string} name @param {boolean} saved
 * @param {ChangeSave} change @param {Element} feedback
 */
function collectionChoice(template, name, saved, change, feedback) {
  const row = /** @type {DocumentFragment} */ (template.content.cloneNode(true));
  const checkbox = row.querySelector("input");
  const title = row.querySelector("[data-collection-name]");
  if (!checkbox || !title) return row;
  title.textContent = name;
  checkbox.checked = saved;
  checkbox.addEventListener("change", async () => {
    checkbox.checked = saved;
    if (checkbox.hasAttribute("aria-disabled")) return;
    checkbox.setAttribute("aria-disabled", "true");
    if (await change(!saved, feedback)) saved = !saved;
    checkbox.checked = saved;
    checkbox.removeAttribute("aria-disabled");
  });
  return row;
}

/**
 * @param {HTMLButtonElement} trigger @param {string} arxivId
 * @param {() => boolean} readingListSaved @param {ChangeSave} changeReadingList
 */
export function enableCollectionPicker(trigger, arxivId, readingListSaved, changeReadingList) {
  const sheet = document.getElementById(trigger.dataset.collectionPicker ?? "");
  if (!(sheet instanceof globalThis.HTMLDialogElement)) return;
  const title = sheet.querySelector("[data-collection-paper-title]");
  const container = sheet.querySelector("[data-collection-choices]");
  const template = sheet.querySelector("template");
  if (!title || !container || !template) return;

  trigger.addEventListener("click", async () => {
    if (sheet.open) return;
    title.textContent = trigger.closest("[data-carousel]")?.getAttribute("aria-label") ?? "";
    const choices = document.createElement("div");
    const loading = document.createElement("p");
    loading.className = "sheet-note";
    loading.setAttribute("role", "status");
    loading.textContent = "Loading collections…";
    choices.append(loading);
    container.replaceChildren(choices);
    openSheet(sheet.id, trigger);

    try {
      const response = await globalThis.fetch(`${collectionsPath}?paper=${encodeURIComponent(arxivId)}`);
      if (!response.ok) throw new Error("Collections unavailable");
      const { items } = await response.json();
      /** @type {{ id: string, name: string, saved: boolean }[]} */
      const collections = items;
      const feedback = document.createElement("p");
      feedback.className = "sheet-note";
      feedback.setAttribute("role", "alert");
      choices.replaceChildren(
        collectionChoice(template, "Reading List", readingListSaved(), changeReadingList, feedback),
        ...collections.map(({ id, name, saved }) => collectionChoice(template, name, saved,
          (nextSaved, alert) => changeCollectionSave(id, arxivId, nextSaved, alert), feedback)),
        feedback,
      );
    } catch {
      loading.textContent = "Could not load your collections. Close the sheet and try again.";
    }
  });
  trigger.hidden = false;
}

const create = document.querySelector("form[data-create-collection]");
if (create instanceof globalThis.HTMLFormElement) {
  const submit = create.querySelector("button");
  const alert = create.querySelector("[role=alert]");
  if (submit && alert) {
    submit.disabled = false;
    create.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      submit.disabled = true;
      const name = new globalThis.FormData(create).get("name");
      const collection = await submitGuestWrite(collectionsPath, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }),
      }, alert, "Could not create your collection. Try again.", (response) => response.json());
      submit.disabled = false;
      if (collection) globalThis.location.assign(`/library?tab=collections&collection=${encodeURIComponent(collection.id)}`);
    });
  }
}

/** @param {HTMLFormElement} form */
function enableRemoval(form) {
  const { collectionId, paperId } = form.dataset;
  const submit = form.querySelector("button");
  const alert = form.querySelector("[role=alert]");
  if (!collectionId || !paperId || !submit || !alert) return;
  submit.disabled = false;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submit.hasAttribute("aria-disabled")) return;
    submit.setAttribute("aria-disabled", "true");
    if (await changeCollectionSave(collectionId, paperId, false, alert)) globalThis.location.reload();
    else submit.removeAttribute("aria-disabled");
  });
}

document.querySelectorAll("form[data-remove-collection-paper]").forEach((form) => {
  if (form instanceof globalThis.HTMLFormElement) enableRemoval(form);
});
