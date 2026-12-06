import "@ui-sdk/web/tooltip";

/**
 * Wraps an icon button in a ui-sdk Tooltip, which shows on hover and on keyboard focus, unlike a
 * `title`. Pass the ui-sdk part around the button when there is one: the tooltip's trigger has to
 * sit outside it, so both bind the same button.
 */
export function withTooltip(control: HTMLElement) {
  const tooltip = document.createElement("ui-tooltip");
  const trigger = document.createElement("ui-tooltip-trigger");
  const content = document.createElement("ui-tooltip-content");
  // Agents find a control by its name, and the tooltip has the button's, so a step naming the
  // button would match both. The button keeps its own aria-label for agents to read.
  content.toggleAttribute("data-agent-hidden", true);
  trigger.append(control);
  tooltip.append(trigger, content);
  return tooltip;
}

/** The same, as markup, for a component that builds its HTML as a string. */
export const tooltipMarkup = (control: string) =>
  `<ui-tooltip><ui-tooltip-trigger>${control}</ui-tooltip-trigger><ui-tooltip-content data-agent-hidden></ui-tooltip-content></ui-tooltip>`;

/**
 * Shows `text` in the tooltip around `button`: by default, the button's name. A tooltip that says
 * the name also gives it, so screen readers don't hear it twice; any other text, like why Send
 * can't be pressed yet, describes the button.
 */
export function showTip(button: Element, text = button.getAttribute("aria-label") ?? "") {
  const tooltip = button.closest("ui-tooltip");
  const content = tooltip?.querySelector(":scope > ui-tooltip-content");
  if (!tooltip || !content) return;
  if (content.textContent !== text) content.textContent = text;
  const type = text === button.getAttribute("aria-label") ? "label" : "description";
  if (tooltip.getAttribute("type") !== type) tooltip.setAttribute("type", type);
}

/**
 * Runs `lock` once the tooltip around `button` has bound it, a microtask after it's added: ui-sdk
 * warns about a tooltip whose button is natively disabled when it binds, since keyboard users
 * can't reach it. Disabling it afterwards is fine.
 */
export function afterTipBinds(button: Element, lock: () => void) {
  const id = button.closest("ui-tooltip")?.querySelector(":scope > ui-tooltip-content")?.id;
  const linked = Boolean(id) && [button.getAttribute("aria-labelledby"), button.getAttribute("aria-describedby")].some((ids) => ids?.split(" ").includes(id!));
  if (linked) lock();
  else queueMicrotask(lock);
}
