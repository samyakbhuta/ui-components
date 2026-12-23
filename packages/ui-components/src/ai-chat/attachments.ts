// Attachments as a model or a saved chat needs them: the bytes as base64, or a `data:` address
// that survives JSON. No DOM, so a model can use them anywhere, Node included.
import type { MessageAttachment } from "../ai-message/message.ts";

/** An attachment's contents, read: what a model's API wants for an image, a PDF or a text file. */
export type AttachmentData = {
  name: string;
  /** The MIME type, like `image/png`. Guessed from the name when the file doesn't say. */
  type: string;
  size: number;
  /** The bytes, as base64. */
  data: string;
  /** The same bytes as a `data:` address, for APIs that take one, or to save. */
  url: string;
  /** The contents as text, when the file is text: `text/*`, JSON, CSV, Markdown and the like. */
  text?: string;
};

/** What an attachment is, by its type: an image a model can see, a PDF, text, or any other file. */
export type AttachmentKind = "image" | "pdf" | "text" | "file";

const byExtension: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  json: "application/json",
  html: "text/html",
  xml: "application/xml",
  js: "text/javascript",
  ts: "text/plain",
  css: "text/css",
  yaml: "text/yaml",
  yml: "text/yaml",
};

/** An attachment's MIME type: its own, or a guess from its name. */
export function attachmentType(attachment: MessageAttachment): string {
  if (attachment.type) return attachment.type;
  const extension = attachment.name.split(".").pop()?.toLowerCase() ?? "";
  return byExtension[extension] ?? "application/octet-stream";
}

/**
 * What an attachment is, by its type. `image` is only the types models take: PNG, JPEG, GIF and
 * WebP. An SVG is text.
 */
export function attachmentKind(attachment: MessageAttachment): AttachmentKind {
  const type = attachmentType(attachment);
  if (/^image\/(png|jpeg|gif|webp)$/.test(type)) return "image";
  if (type === "application/pdf") return "pdf";
  if (type.startsWith("text/") || /[/+](json|xml|yaml|javascript|svg\+xml)$/.test(type) || type === "image/svg+xml") return "text";
  return "file";
}

const toBase64 = (bytes: Uint8Array) => {
  let binary = "";
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(binary);
};

/** The bytes of a `File`, or of an attachment's `url`. Null when there are none to read. */
async function bytesOf(attachment: MessageAttachment, signal?: AbortSignal): Promise<Uint8Array | null> {
  if (typeof Blob !== "undefined" && attachment instanceof Blob) return new Uint8Array(await attachment.arrayBuffer());
  const url = "url" in attachment ? attachment.url : undefined;
  if (!url) return null;
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${attachment.name} couldn't be read: ${response.status}.`);
  return new Uint8Array(await response.arrayBuffer());
}

/** An attachment as a `File` again, for the message box: one already, or one saved as a `data:` address. Null for any other. */
export function attachmentFile(attachment: MessageAttachment): File | null {
  if (typeof File === "undefined") return null;
  if (attachment instanceof File) return attachment;
  const data = "url" in attachment ? /^data:[^,]*;base64,(.*)$/s.exec(attachment.url ?? "")?.[1] : undefined;
  if (data === undefined) return null;
  try {
    return new File([Uint8Array.from(atob(data), (char) => char.charCodeAt(0))], attachment.name, { type: attachmentType(attachment) });
  } catch {
    return null;
  }
}

/**
 * Reads an attachment, from a `File` like the composer sends, or from the `url` of one saved with
 * `storeAttachment()`. Resolves to null when there's nothing to read, like a file saved by name
 * only.
 *
 * ```js
 * const files = await Promise.all((message.attachments ?? []).map((file) => readAttachment(file)));
 * ```
 */
export async function readAttachment(attachment: MessageAttachment, { signal }: { signal?: AbortSignal } = {}): Promise<AttachmentData | null> {
  const bytes = await bytesOf(attachment, signal);
  if (!bytes) return null;
  const type = attachmentType(attachment);
  const data = toBase64(bytes);
  const read: AttachmentData = { name: attachment.name, type, size: bytes.length, data, url: `data:${type};base64,${data}` };
  if (attachmentKind(attachment) === "text") read.text = new TextDecoder().decode(bytes);
  return read;
}

/**
 * An attachment as plain data, to save with the chat: `{ name, type, size, url }`, with the file
 * as a `data:` address when it's at most `maxSize` bytes (1 MB by default). A bigger file keeps
 * its name, type and size only, so it still shows in the message. One that's already plain data
 * is returned as it is.
 *
 * ```js
 * const saved = await Promise.all(messages.map(async (message) => ({
 *   ...message,
 *   attachments: message.attachments && (await Promise.all(message.attachments.map((file) => storeAttachment(file)))),
 * })));
 * localStorage.setItem("chat", JSON.stringify(saved));
 * ```
 */
export async function storeAttachment(attachment: MessageAttachment, { maxSize = 1_000_000 }: { maxSize?: number } = {}): Promise<MessageAttachment> {
  if (typeof Blob === "undefined" || !(attachment instanceof Blob)) return attachment;
  const stored = { name: attachment.name, type: attachmentType(attachment), size: attachment.size };
  if (attachment.size > maxSize) return stored;
  const read = await readAttachment(attachment);
  return read ? { ...stored, url: read.url } : stored;
}
