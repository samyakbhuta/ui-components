/**
 * Runs a tool the model asked for, and shows it in the chat as it goes: an approval first when the
 * tool has `confirm`, then the tool call, running, then its result. Use it with `yield*`, and it
 * returns what to tell the model: `{ output }`, or `{ error }`.
 */
export async function* runTool(tools, { id, name, input }) {
  const tool = tools[name];
  if (!tool) {
    yield { type: "tool", id, name, input };
    yield { type: "tool-result", id, error: `There's no tool called ${name}.` };
    return { error: `There's no tool called ${name}.` };
  }
  if (tool.confirm) {
    // The chat waits for the person, and their decision comes back here.
    const { decision, reason } = yield { type: "approval", name, label: tool.label, input, always: true, reason: true };
    if (decision === "deny") return { error: `The person didn't allow it.${reason ? ` They said: ${reason}` : ""}` };
  }
  yield { type: "tool", id, name, label: tool.label, input };
  try {
    const output = await tool.run(input ?? {});
    yield { type: "tool-result", id, output };
    return { output };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    yield { type: "tool-result", id, error: message };
    return { error: message };
  }
}

/** What went wrong, from a response that isn't OK. */
export async function errorText(response) {
  const body = await response.text();
  try {
    return JSON.parse(body).error ?? body;
  } catch {
    return body || `The chat server answered ${response.status}.`;
  }
}

/**
 * The conversation to send, from your first message: each message of yours and each reply,
 * without failed replies. A message of yours with attachments goes through `withFiles(text, files)`,
 * which turns it into the API's content, from the files `readFile()` read.
 */
export async function history(messages, withFiles) {
  const sent = messages.filter((message) => (message.text || message.attachments?.length) && !message.error);
  const first = sent.findIndex((message) => message.role === "user");
  return Promise.all(
    sent.slice(Math.max(first, 0)).map(async ({ role, text, attachments }) => {
      if (role !== "user" || !attachments?.length) return { role, content: text };
      const files = await Promise.all(attachments.map(readFile));
      return { role, content: withFiles(text, files) };
    }),
  );
}

/** File types models read as text. */
const textTypes = /^text\/|[/+](json|xml|yaml|javascript)$|\.(md|csv|txt|json|ya?ml|xml|html|css|js|ts)$/i;

/**
 * Reads an attachment: a `File` the message box sent, or a saved one with a `url`. It gives back
 * `{ name, type, data }`, with the bytes as base64 in `data`, and `text` for a text file. One saved
 * by name only has no `data`.
 */
export async function readFile(attachment) {
  const { name } = attachment;
  const blob = attachment instanceof Blob ? attachment : attachment.url ? await (await fetch(attachment.url)).blob() : null;
  const type = attachment.type || blob?.type || "application/octet-stream";
  if (!blob) return { name, type };
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  const file = { name, type, data: btoa(binary) };
  if (textTypes.test(type) || textTypes.test(name)) file.text = new TextDecoder().decode(bytes);
  return file;
}

/** Images every API here can see. */
export const isImage = (file) => /^image\/(png|jpeg|gif|webp)$/.test(file.type);

/** A file the model can't see as an image or a document, as text: its contents, or a note that it was attached. */
export function fileAsText(file) {
  if (file.text !== undefined) return `<file name="${file.name}">\n${file.text}\n</file>`;
  if (!file.data) return `(${file.name} was attached, but it wasn't kept.)`;
  return `(${file.name} was attached, but this model can't read ${file.type} files.)`;
}
