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

/** The conversation as text, from your first message: each message of yours and each reply, without failed replies. */
export function textHistory(messages) {
  const sent = messages.filter((message) => message.text && !message.error);
  const first = sent.findIndex((message) => message.role === "user");
  return sent.slice(Math.max(first, 0)).map((message) => ({ role: message.role, content: message.text }));
}
