// What the site's pretend models say about attached files. They really read them, in the browser,
// with the package's readAttachment(), so the demo shows what a model would get.
import { attachmentKind, readAttachment } from "@samyakbhuta/ui-components/ai-chat";
import type { MessageAttachment } from "@samyakbhuta/ui-components/ai-message";

const size = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 ** 2 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 ** 2).toFixed(1)} MB`;

const plural = (count: number, word: string) => `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`;

/** An image's width and height, where the browser can decode it. */
async function dimensions(file: { url: string }) {
  if (typeof createImageBitmap !== "function") return null;
  try {
    const bitmap = await createImageBitmap(await (await fetch(file.url)).blob());
    const found = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return found;
  } catch {
    return null;
  }
}

/** One line of Markdown about one file: what it is, read from its contents. */
export async function describeAttachment(attachment: MessageAttachment): Promise<string> {
  const name = `**${attachment.name.replace(/[*_`[\]\\]/g, "\\$&")}**`;
  const file = await readAttachment(attachment).catch(() => null);
  if (!file) return `${name}: only its name was kept, so there's nothing to read`;
  const kind = attachmentKind(attachment);
  if (kind === "image") {
    const found = await dimensions(file);
    const format = file.type.split("/")[1].toUpperCase();
    return `${name}: a ${found ? `${found.width} × ${found.height} ` : ""}${format} image, ${size(file.size)}`;
  }
  if (kind === "pdf") {
    const pages = atob(file.data).match(/\/Type\s*\/Page(?!s)/g)?.length ?? 0;
    return `${name}: a PDF${pages ? ` of ${plural(pages, "page")}` : ""}, ${size(file.size)}`;
  }
  if (file.text !== undefined) {
    const lines = file.text.split(/\r?\n/).length;
    const words = file.text.match(/\S+/g)?.length ?? 0;
    const first = file.text.trim().split(/\r?\n/)[0]?.trim().slice(0, 60) ?? "";
    return `${name}: ${plural(lines, "line")} and ${plural(words, "word")}${first ? `, starting “${first.replace(/[*_`[\]\\<>]/g, "\\$&")}”` : ""}`;
  }
  return `${name}: a ${file.type} file of ${size(file.size)}, which models don't read`;
}

/** A recorded reply about the files on a message, as Markdown. */
export async function describeAttachments(attachments: MessageAttachment[]): Promise<string> {
  const lines = await Promise.all(attachments.map(describeAttachment));
  return [
    `I read ${attachments.length === 1 ? "the file" : `the ${attachments.length} files`} you attached, right here in your browser:`,
    "",
    ...lines.map((line) => `- ${line}`),
    "",
    "A real model gets images and PDFs as themselves, and text files as their text. [Connecting a real model](https://uicomponents.samyak.net/guides/connecting-a-real-model.html#images-and-files) shows how.",
  ].join("\n");
}
