const open = document.querySelector("[data-open-account-deletion]");
const dialog = document.querySelector("#account-deletion");
const form = document.querySelector("[data-confirm-account-deletion]");
const confirm = form?.querySelector(".account-delete-button");
const error = form?.querySelector('[role="alert"]');

if (open instanceof globalThis.HTMLButtonElement && dialog instanceof globalThis.HTMLDialogElement &&
    form instanceof globalThis.HTMLFormElement && confirm instanceof globalThis.HTMLButtonElement && error) {
  open.addEventListener("click", () => dialog.showModal());
  form.addEventListener("submit", async (event) => {
    if (event.submitter !== confirm) return;
    event.preventDefault();
    if (confirm.disabled) return;
    confirm.disabled = true;
    error.textContent = "";
    try {
      const response = await globalThis.fetch(form.action, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: new globalThis.FormData(form).get("confirmation") }),
      });
      if (response.status === 204) {
        globalThis.location.replace("/settings");
        return;
      }
    } catch {
      // A lost response can be resolved by reloading Settings.
    }
    error.textContent = "Account deletion could not be confirmed. Reload Settings and try again.";
    confirm.disabled = false;
  });
  open.hidden = false;
}
