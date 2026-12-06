const notice = document.querySelector(".paper-link-notice");
const dismiss = notice?.querySelector("button");

if (notice instanceof globalThis.HTMLElement && dismiss) {
  dismiss.addEventListener("click", () => {
    notice.hidden = true;
    const slide = document.querySelector("[data-carousel] [data-slide]:not([hidden])");
    if (slide instanceof globalThis.HTMLElement) slide.focus({ preventScroll: true });
  });
  dismiss.hidden = false;
}
