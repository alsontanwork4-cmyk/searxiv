const help = /** @type {HTMLDialogElement | null} */ (document.getElementById("keyboard-shortcuts"));
const savePrompt = /** @type {HTMLDialogElement | null} */ (document.getElementById("save-paper"));
const savePaperName = savePrompt?.querySelector("[data-save-paper-name]");
const cards = document.querySelector("[data-feed-cards]");
const flow = document.querySelector(".flow-screen");
const paperDirections = new Map([["ArrowDown", 1], ["j", 1], ["ArrowUp", -1], ["k", -1]]);
const slideControls = new Map([
  ["ArrowRight", "[data-next-slide]"], ["l", "[data-next-slide]"],
  ["ArrowLeft", "[data-previous-slide]"], ["h", "[data-previous-slide]"],
]);
const zoomControl = "[data-slide]:not([hidden]) button[data-zoom-figure]";
const deckControls = new Map([
  ["f", "[data-paper-likes] button"],
  ["o", "a[data-open-pdf]"],
  ["z", zoomControl],
  [" ", zoomControl],
]);

/** @type {(() => Promise<void> | undefined) | undefined} */
let loadFeedPage;

/** @param {() => Promise<void> | undefined} load */
export function setFeedPageLoader(load) {
  loadFeedPage = load;
}

/** @param {Element | null | undefined} deck */
export function openSavePrompt(deck) {
  const name = deck?.getAttribute("aria-label");
  if (!savePrompt || !savePaperName || !name) return false;
  savePaperName.textContent = name;
  savePrompt.showModal();
  return true;
}

if (help) {
  for (const button of document.querySelectorAll("button[data-show-shortcuts]")) {
    if (!(button instanceof globalThis.HTMLButtonElement)) continue;
    button.addEventListener("click", () => help.showModal());
    button.hidden = false;
  }
}

/** @param {Element | null} focus */
function currentDeck(focus) {
  const focused = focus?.closest("[data-carousel]") ??
    focus?.closest("[data-feed-cards] > article")?.querySelector("[data-carousel]");
  if (cards) {
    const focusedCard = focused?.closest("article")?.getBoundingClientRect();
    if (focusedCard && focusedCard.bottom > 0 && focusedCard.top < globalThis.innerHeight) return focused;
    const decks = [...cards.querySelectorAll("[data-carousel]")];
    return decks.find((deck) => deck.getBoundingClientRect().bottom > globalThis.innerHeight / 2) ?? decks.at(-1);
  }
  if (focused) return focused;
  if (focus === document.body || focus?.closest(".flow-screen")) return document.querySelector("[data-carousel]");
}

/** @param {Element | null | undefined} card */
function focusCard(card) {
  const slide = card?.querySelector("[data-slide]:not([hidden])");
  if (!(slide instanceof globalThis.HTMLElement)) return;
  slide.focus({ preventScroll: true });
  slide.scrollIntoView({ block: "start" });
}

/** @param {KeyboardEvent} event @param {number} direction @param {Element | null} focus */
function movePaper(event, direction, focus) {
  const forwards = direction > 0;
  const link = flow?.querySelector(forwards ? "a[data-next-paper]" : "a[data-previous-paper]");
  if (link instanceof globalThis.HTMLAnchorElement) {
    event.preventDefault();
    link.click();
    return;
  }
  if (!cards) return;
  const card = currentDeck(focus)?.closest("article");
  if (!card) return;

  const adjacent = forwards ? card.nextElementSibling : card.previousElementSibling;
  if (adjacent) {
    event.preventDefault();
    focusCard(adjacent);
  } else if (forwards) {
    const loading = loadFeedPage?.();
    if (!loading) return;
    event.preventDefault();
    void loading.then(() => {
      if (document.activeElement === focus && !document.querySelector("dialog[open]")) focusCard(card.nextElementSibling);
    });
  }
}

/** @param {KeyboardEvent} event @param {Element | null} focus @param {string} selector */
function moveSlide(event, focus, selector) {
  if (event.key.startsWith("Arrow")) {
    const region = focus?.closest("[data-slide-scroll]");
    if (region && region.scrollWidth > region.clientWidth) return;
  }
  const button = currentDeck(focus)?.querySelector(`button${selector}`);
  if (!(button instanceof globalThis.HTMLButtonElement) || button.closest("[hidden]")) return;
  event.preventDefault();
  button.click();
}

document.addEventListener("keydown", (event) => {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
  if ((event.shiftKey && event.key !== "?") || document.querySelector("dialog[open]")) return;
  const focus = document.activeElement;
  if (focus?.closest("input, textarea, select") || (focus instanceof globalThis.HTMLElement && focus.isContentEditable)) return;

  const slideControl = slideControls.get(event.key);
  if (slideControl) return moveSlide(event, focus, slideControl);
  if (event.repeat) return;

  const direction = paperDirections.get(event.key);
  if (direction) return movePaper(event, direction, focus);
  if (event.key === "?" && help) {
    event.preventDefault();
    help.showModal();
    return;
  }
  if (event.key === "s" && openSavePrompt(currentDeck(focus))) {
    event.preventDefault();
    return;
  }

  if (event.key === " " && focus?.closest("button, a[href], summary, [role=button], [role=link], [role=tab]")) return;
  const deckControl = deckControls.get(event.key);
  const control = deckControl && currentDeck(focus)?.querySelector(deckControl);
  if (control instanceof globalThis.HTMLElement && !control.matches(":disabled, [hidden]")) {
    event.preventDefault();
    control.click();
  }
});
