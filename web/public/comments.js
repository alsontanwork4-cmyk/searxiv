import { openSheet } from "./reader-sheets.js";
import { submitGuestWrite } from "./write-feedback.js";
import "./comment-reports.js";

const section = document.querySelector("#comments-sheet");
const thread = section?.querySelector("[data-comment-thread]");
const title = section?.querySelector("h2");
const trigger = document.querySelector("button[data-show-sheet=comments-sheet]");
const summary = document.querySelector("[data-comment-summary]");

if (section instanceof globalThis.HTMLDialogElement && thread && title && trigger instanceof globalThis.HTMLElement) {
  const openLinkedComments = () => {
    if (globalThis.location.hash === "#comments") openSheet("comments-sheet", trigger);
  };
  openLinkedComments();
  globalThis.addEventListener("hashchange", openLinkedComments);

  let pending = false;

  /** @param {HTMLButtonElement} button */
  function updateSubmit(button) {
    const draft = button.form?.querySelector("textarea");
    button.disabled = Boolean(draft && !draft.value);
    if (pending) button.setAttribute("aria-disabled", "true");
    else button.removeAttribute("aria-disabled");
  }

  const setPending = (/** @type {boolean} */ busy) => {
    pending = busy;
    section.querySelectorAll("button[type=submit]").forEach((button) => {
      if (button instanceof globalThis.HTMLButtonElement) updateSubmit(button);
    });
    if (!busy && section.open) {
      const focus = document.activeElement;
      if (!section.contains(focus) || (focus instanceof globalThis.HTMLButtonElement && focus.disabled)) {
        section.querySelector(".comment-composer")?.querySelector("textarea")?.focus();
      }
    }
  };
  setPending(false);

  section.addEventListener("input", ({ target }) => {
    if (!(target instanceof globalThis.HTMLTextAreaElement)) return;
    const button = target.form?.querySelector("button[type=submit]");
    if (button instanceof globalThis.HTMLButtonElement) updateSubmit(button);
  });

  section.addEventListener("submit", async (event) => {
    const form = event.target;
    if (!(form instanceof globalThis.HTMLFormElement)) return;
    const feedback = form.querySelector("[role=alert]");
    if (!feedback) return;
    event.preventDefault();
    if (pending) return;

    if (form.hasAttribute("data-comment-like")) {
      setPending(true);
      await toggleLike(form, feedback);
      setPending(false);
      return;
    }

    const method = form.dataset.method ?? "POST";
    const request = { method, headers: { Accept: "text/html" } };
    if (method === "POST") {
      const values = new globalThis.FormData(form);
      const slideIndex = values.get("slideIndex");
      Object.assign(request, {
        headers: { ...request.headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          body: values.get("body"),
          slideIndex: slideIndex ? Number(slideIndex) : null,
          parentId: values.get("parentId"),
        }),
      });
    }

    setPending(true);
    const markup = await submitGuestWrite(form.action, request, feedback, "Could not update the comments. Try again.",
      (response) => response.text());
    if (markup !== undefined) {
      form.reset();
      thread.innerHTML = markup;
      const count = thread.querySelector("[data-comment-count]")?.getAttribute("data-comment-count");
      if (count != null) {
        title.textContent = `Comments (${count})`;
        if (summary) summary.textContent = count === "0" ? "Add a comment" : `View all ${count} ${count === "1" ? "comment" : "comments"}`;
      }
    }
    setPending(false);
  });
}

/** @param {HTMLFormElement} form @param {Element} feedback */
async function toggleLike(form, feedback) {
  const button = form.querySelector("button");
  const count = form.querySelector("[data-comment-likes]");
  if (!button || !count) return;

  const method = button.getAttribute("aria-pressed") === "true" ? "DELETE" : "PUT";
  const state = await submitGuestWrite(form.action, { method }, feedback, "Could not update the like. Try again.",
    (response) => response.json());
  if (!state) return;

  button.setAttribute("aria-pressed", String(state.likedByMe));
  button.setAttribute("aria-description", `${state.likes} ${state.likes === 1 ? "like" : "likes"}`);
  count.textContent = String(state.likes);
}
