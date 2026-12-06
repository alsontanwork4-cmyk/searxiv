import { openSheet } from "./reader-sheets.js";

/** @param {HTMLElement} trigger @param {HTMLDialogElement} sheet @param {string} path @param {Element} status */
export async function downloadSlides(trigger, sheet, path, status) {
  status.textContent = "Preparing download…";
  try {
    const response = await globalThis.fetch(path);
    if (response.status === 401) {
      if (sheet.open) {
        sheet.close();
        openSheet("download-sign-in", trigger);
      }
      return;
    }
    const filename = response.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1];
    if (!response.ok || !filename) throw new Error("The download is unavailable.");
    const url = globalThis.URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    globalThis.setTimeout(() => globalThis.URL.revokeObjectURL(url), 1000);
    status.textContent = "Download started.";
  } catch {
    status.textContent = "Could not download. Try again.";
  }
}
