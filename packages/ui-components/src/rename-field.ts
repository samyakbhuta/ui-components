import "@ui-sdk/web/input";
import type { ChangeSource } from "@ui-sdk/core";

/** What ended a rename: Enter, leaving the field, an agent setting it, or Escape (`"imperative"`, never saved). */
export type RenameEnd = "enter-key" | "blur" | "agent" | "imperative";

/**
 * Swaps `control`, a row's button, for a text field holding `title`. Enter or leaving the field
 * saves, Escape doesn't. `done` runs once, with the button back in place.
 */
export function renameField(control: HTMLElement, title: string, label: string, done: (title: string | null, why: RenameEnd, source?: ChangeSource) => void) {
  const input = document.createElement("input");
  input.type = "text";
  input.value = title;
  input.setAttribute("aria-label", label);
  // A ui-sdk Input, so agents can rename too.
  const field = document.createElement("ui-input");
  field.append(input);
  control.hidden = true;
  control.after(field);
  input.focus();
  input.select();

  let finished = false;
  const finish = (save: boolean, why: RenameEnd, source?: ChangeSource) => {
    if (finished) return;
    finished = true;
    field.remove();
    control.hidden = false;
    done(save ? input.value : null, why, source);
  };
  input.addEventListener("keydown", (event) => {
    // While a keyboard for Hindi, Japanese and others is composing, Enter and Escape are its own.
    if (event.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      finish(true, "enter-key", "keyboard");
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      finish(false, "imperative");
    }
  });
  input.addEventListener("blur", () => finish(true, "blur"));
  // An agent can't press Enter, so a name it sets is saved at once.
  field.addEventListener("valuechange", (event) => {
    if ((event as CustomEvent<{ source?: string }>).detail.source === "agent") setTimeout(() => finish(true, "agent", "agent"));
  });
  return input;
}

/** Runs `start` once `menu` has closed: it hands focus back to its button as it closes. */
export function afterMenuCloses(menu: HTMLElement, start: () => void) {
  let started = false;
  const once = () => {
    if (started) return;
    started = true;
    start();
  };
  menu.addEventListener("openchangecomplete", (event) => !(event as CustomEvent<{ value: boolean }>).detail.value && once(), { once: true });
  setTimeout(once, 400);
}
