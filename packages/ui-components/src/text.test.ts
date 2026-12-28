import { expect, test } from "vitest";
import { setText } from "./text.ts";

test("the same words are left alone, and marked ones become plain", () => {
  const element = document.createElement("p");
  setText(element, "Sort <b>by</b> name");
  expect(element.innerHTML).toBe("Sort &lt;b&gt;by&lt;/b&gt; name");
  const written = element.firstChild;
  setText(element, "Sort <b>by</b> name");
  expect(element.firstChild).toBe(written);

  element.innerHTML = "Sort <mark>by</mark> name";
  setText(element, "Sort by name");
  expect(element.innerHTML).toBe("Sort by name");
});
