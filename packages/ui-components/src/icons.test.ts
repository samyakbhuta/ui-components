import { expect, test } from "vitest";
import { copyIcon, icon } from "./icons.ts";

const parse = (markup: string) => {
  const holder = document.createElement("div");
  holder.innerHTML = markup;
  return holder.querySelector("svg")!;
};

test("an icon is hidden from screen readers, and its attributes can be added to or replaced", () => {
  const plain = parse(icon('<path d="M0 0h1"/>'));
  expect(plain.getAttribute("aria-hidden")).toBe("true");
  expect(plain.getAttribute("stroke-width")).toBe("2");
  expect(plain.querySelector("path")!.getAttribute("d")).toBe("M0 0h1");
  const changed = parse(icon("", { "stroke-width": "3", "data-icon": "check" }));
  expect(changed.getAttribute("stroke-width")).toBe("3");
  expect(changed.dataset.icon).toBe("check");
  expect(changed.getAttribute("aria-hidden")).toBe("true");
});

test("copying an app's icon leaves its own alone", () => {
  const own = parse('<svg viewBox="0 0 8 8"><circle r="4"/></svg>');
  const copy = copyIcon(own);
  expect(copy.outerHTML).toBe('<svg viewBox="0 0 8 8" aria-hidden="true"><circle r="4"></circle></svg>');
  expect(own).not.toBe(copy);
  expect(own.hasAttribute("aria-hidden")).toBe(false);
});
