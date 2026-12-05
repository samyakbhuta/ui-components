const memories = new WeakMap<Element, object>();

/**
 * What an element's `render` remembers between runs, like the list of choices it last built.
 * ui-sdk runs a primitive's `render` again whenever one of its properties is set, so anything kept
 * in the render's own closure would start over, and parts built from it would be built again:
 * setting a question's `strings` would rebuild its choices and lose what was chosen.
 */
export function remember<T extends object>(el: Element, start: () => T): T {
  let memory = memories.get(el) as T | undefined;
  if (!memory) memories.set(el, (memory = start()));
  return memory;
}
