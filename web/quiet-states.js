import { html } from "hono/html";
import { sheetIcon } from "./reader-sheets.js";

export const quietStateStyles = html`<link rel="stylesheet" href="/quiet-states.css">`;

export const offlineBand = html`
  <p class="offline-band" role="status" data-offline-feedback hidden>
    ${sheetIcon("offline")}<span data-offline-message></span>
  </p>
`;

export const retryToast = html`
  <div class="reader-toast" data-like-retry-toast hidden>
    <span role="alert"></span>
    <button type="button">Try again</button>
  </div>
`;

/** @param {string} address */
export function notFoundContent(address) {
  const deckAddress = address.startsWith("/p/");
  const title = deckAddress ? "There is no deck at this address" : "Page not found";
  return {
    title,
    content: html`
      <section class="not-found" aria-labelledby="not-found-title">
        <h1 id="not-found-title">${title}</h1>
        <p>Nothing is published at ${address}. ${deckAddress
          ? "The link may be mistyped, or the deck was taken down for a correction."
          : "The link may be mistyped, or the page may have moved."}</p>
        <div class="not-found-actions">
          <a class="button-primary" href="/">Go to the feed</a>
          <a href="/explore#paper-search">Search for a paper</a>
        </div>
      </section>
    `,
  };
}
