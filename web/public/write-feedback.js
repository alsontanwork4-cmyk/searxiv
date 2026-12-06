import { offlineMessage } from "./offline.js";

/**
 * Report rejected writes in the supplied alert. An undefined result lets the caller restore its previous state.
 * @template T
 * @param {string} url
 * @param {RequestInit} request
 * @param {Element} feedback
 * @param {string} fallbackMessage
 * @param {(response: Response) => Promise<T>} readResult
 * @returns {Promise<T | undefined>}
 */
export async function submitGuestWrite(url, request, feedback, fallbackMessage, readResult) {
  if (!navigator.onLine) {
    feedback.textContent = offlineMessage;
    return;
  }
  feedback.textContent = "";
  try {
    const response = await globalThis.fetch(url, request);
    if (response.ok) return await readResult(response);
    if (response.status >= 400 && response.status < 500) {
      const body = await response.json();
      if (typeof body?.error === "string" && body.error.trim()) {
        feedback.textContent = body.error;
        return;
      }
    }
  } catch {
    // A network error or unreadable response still needs a visible message.
  }
  feedback.textContent = navigator.onLine ? fallbackMessage : offlineMessage;
}
