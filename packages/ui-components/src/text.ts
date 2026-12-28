/**
 * Writes an element's text, never HTML, and only when it isn't there already: writing the same words
 * again would lose a person's selection, and a live region would read them out again. Anything else
 * in the element, like a highlighted match, is replaced.
 */
export const setText = (element: Element, text: string) => {
  if (element.childElementCount || element.textContent !== text) element.textContent = text;
};
