// Adds the site's icons, web app manifest and theme colour to the <head> of every page, as Vite
// serves and builds it, so each page doesn't repeat them. scripts/icons.mjs makes the icons.

/** The tags, in the order they go in the <head>. */
export const siteHeadTags = [
  { tag: "link", attrs: { rel: "icon", href: "/favicon.ico", sizes: "32x32" } },
  { tag: "link", attrs: { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" } },
  { tag: "link", attrs: { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32x32.png" } },
  { tag: "link", attrs: { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" } },
  { tag: "link", attrs: { rel: "manifest", href: "/site.webmanifest" } },
  // The same colours as the page itself, light and dark.
  { tag: "meta", attrs: { name: "theme-color", media: "(prefers-color-scheme: light)", content: "#ffffff" } },
  { tag: "meta", attrs: { name: "theme-color", media: "(prefers-color-scheme: dark)", content: "#121212" } },
].map((tag) => ({ ...tag, injectTo: "head" }));

export function siteHead() {
  return {
    name: "site-head",
    transformIndexHtml: () => siteHeadTags,
  };
}
