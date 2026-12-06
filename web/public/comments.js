import { submitGuestWrite } from "./write-feedback.js";

const section = document.querySelector("#comments");
const thread = section?.querySelector("[data-comment-thread]");

if (section && thread) {
  let pending = false;
  const setPending = (/** @type {boolean} */ busy) => {
    pending = busy;
    section.querySelectorAll("button[type=submit]").forEach((button) => {
      button.toggleAttribute("disabled", busy);
    });
  };
  setPending(false);

  section.addEventListener("submit", async (event) => {
    const form = event.target;
    if (!(form instanceof globalThis.HTMLFormElement)) return;
    event.preventDefault();

    const feedback = form.querySelector("[role=alert]");
    if (pending || !feedback) return;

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
  count.textContent = `${state.likes} ${state.likes === 1 ? "like" : "likes"}`;
}
