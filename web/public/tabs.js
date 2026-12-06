/** @param {Element} tablist */
function initializeTabs(tablist) {
  const tabs = [.../** @type {NodeListOf<HTMLAnchorElement>} */ (tablist.querySelectorAll("a[role=tab]"))];
  tablist.addEventListener("keydown", (event) => {
    if (!(event instanceof globalThis.KeyboardEvent)) return;
    const index = tabs.findIndex((tab) => tab === event.target);
    if (index < 0) return;

    const destinations = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    if (Object.hasOwn(destinations, event.key)) {
      event.preventDefault();
      tabs[index].tabIndex = -1;
      const next = tabs[destinations[/** @type {keyof typeof destinations} */ (event.key)]];
      next.tabIndex = 0;
      next.focus();
    } else if (event.key === " ") {
      event.preventDefault();
      tabs[index].click();
    }
  });

  tablist.addEventListener("focusout", (event) => {
    if (event instanceof globalThis.FocusEvent && event.relatedTarget instanceof globalThis.Node
      && tablist.contains(event.relatedTarget)) return;
    for (const tab of tabs) tab.tabIndex = tab.getAttribute("aria-selected") === "true" ? 0 : -1;
  });
}

document.querySelectorAll("[data-navigation-tabs]").forEach(initializeTabs);
