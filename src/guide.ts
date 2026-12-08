// The guide pages, built from the repo's Markdown by scripts/guide-pages.mjs: colours their code
// and gives each block a Copy button.
import { highlight } from "@samyakbhuta/ui-components/highlight";
import { addCopyButtons } from "./experiments/copy-code.ts";

const content = document.querySelector<HTMLElement>(".guide-content")!;

for (const code of content.querySelectorAll<HTMLElement>("pre > code[data-language]")) {
  const nodes = highlight(code.textContent ?? "", code.dataset.language!);
  if (nodes) code.replaceChildren(...nodes);
}

addCopyButtons(content);

// Wide tables scroll on their own, not the page; give keyboard users a way to scroll them too.
for (const table of content.querySelectorAll("table")) {
  const frame = document.createElement("div");
  frame.className = "guide-table";
  frame.tabIndex = 0;
  frame.setAttribute("role", "region");
  const heading = [...content.querySelectorAll("h2, h3")].filter((h) => h.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).pop();
  frame.setAttribute("aria-label", heading ? `Table: ${heading.textContent}` : "Table");
  table.replaceWith(frame);
  frame.append(table);
}

// On a phone, the list of guides starts closed so the page comes first.
const list = document.querySelector<HTMLDetailsElement>(".guide-nav details")!;
if (matchMedia("(max-width: 52rem)").matches) list.open = false;

// On a wide screen, "On this page" lists the page's sections beside it and marks the one in view.
const sections = [...content.querySelectorAll<HTMLElement>("h2[id]")];
if (sections.length >= 2) {
  const toc = document.createElement("nav");
  toc.className = "guide-toc";
  toc.setAttribute("aria-label", "On this page");
  const title = document.createElement("p");
  title.className = "guide-toc-title";
  title.textContent = "On this page";
  const items = document.createElement("ul");
  const links = new Map<Element, HTMLAnchorElement>();
  for (const heading of sections) {
    const link = document.createElement("a");
    link.href = `#${heading.id}`;
    link.textContent = heading.textContent;
    const item = document.createElement("li");
    item.append(link);
    items.append(item);
    links.set(heading, link);
  }
  toc.append(title, items);
  content.after(toc);

  const inView = new IntersectionObserver(
    (entries) => {
      const top = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (!top) return;
      for (const [heading, link] of links) {
        if (heading === top.target) link.setAttribute("aria-current", "true");
        else link.removeAttribute("aria-current");
      }
    },
    { rootMargin: "0px 0px -75% 0px" },
  );
  for (const heading of sections) inView.observe(heading);
}
