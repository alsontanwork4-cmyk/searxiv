import { setFlowSoundToggle } from "./shortcuts.js";

const button = document.querySelector("button[data-flow-music]");
const audio = document.querySelector("audio[data-flow-music]");
const hint = document.getElementById("flow-music-hint");
const musicPreference = "searxiv-flow-music";
const hintPreference = "searxiv-flow-music-hint";

if (button instanceof globalThis.HTMLButtonElement && audio instanceof globalThis.HTMLAudioElement) {
  let preferredOn = false;
  try {
    preferredOn = globalThis.localStorage.getItem(musicPreference) === "on";
    if (hint && globalThis.localStorage.getItem(hintPreference) !== "seen") {
      globalThis.localStorage.setItem(hintPreference, "seen");
      hint.hidden = false;
      button.setAttribute("aria-describedby", hint.id);
    }
  } catch {
    // Music is still available when the browser blocks device storage.
  }

  const updateButton = () => {
    const label = !audio.paused ? "Pause ambient music"
      : preferredOn ? "Resume ambient music" : "Play ambient music";
    button.setAttribute("aria-label", label);
    button.title = label;
    button.toggleAttribute("data-playing", !audio.paused);
  };

  const toggleMusic = (/** @type {Event} */ event) => {
    if (!event.isTrusted || document.hidden) return;
    if (hint) hint.hidden = true;
    button.removeAttribute("aria-describedby");
    preferredOn = audio.paused;
    try {
      globalThis.localStorage.setItem(musicPreference, preferredOn ? "on" : "off");
    } catch {
      // Keep the choice for this visit if it cannot be saved.
    }
    if (preferredOn) {
      void audio.play().catch(updateButton);
    } else {
      audio.pause();
    }
  };
  button.addEventListener("click", toggleMusic);
  setFlowSoundToggle(toggleMusic);

  audio.addEventListener("play", updateButton);
  audio.addEventListener("pause", updateButton);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) audio.pause();
  });
  globalThis.addEventListener("pagehide", () => audio.pause());
  updateButton();
  button.disabled = false;
}
