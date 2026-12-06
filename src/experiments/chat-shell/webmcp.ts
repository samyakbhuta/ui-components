import "@ui-sdk/web/alert-dialog";
import { createAgent, registerTools } from "@ui-sdk/web/agent";

type AlertDialog = HTMLElement & { open: boolean };
type OpenChange = CustomEvent<{ value: boolean; returnValue?: string }>;

/**
 * Offers the chat page to the agent built into a browser, through WebMCP: `registerTools`
 * publishes `snapshot`, `query` and `act` on `document.modelContext`, so that agent can type a
 * prompt, press Send, answer a question or accept a plan. A browser without WebMCP gets nothing.
 *
 * Controls marked `data-agent-confirm`, like an approval's Allow once, are the person's to decide:
 * when the browser's agent presses one, a dialog asks the person, with the mark's sentence, and
 * the step runs only if they press Allow. The dialog is hidden from agents, so an agent can't
 * answer it. Returns the bridge, the dialog and the cleanup that removes the tools and the dialog.
 */
export function offerToBrowserAgents(root: HTMLElement = document.body) {
  const dialog = document.createElement("ui-alert-dialog") as AlertDialog;
  dialog.className = "agent-ask";
  dialog.setAttribute("data-agent-hidden", "");
  dialog.innerHTML = `
    <ui-alert-dialog-backdrop class="agent-ask-backdrop" hidden></ui-alert-dialog-backdrop>
    <ui-alert-dialog-content class="agent-ask-dialog" hidden>
      <ui-alert-dialog-title class="agent-ask-title">Let the browser's agent do this?</ui-alert-dialog-title>
      <ui-alert-dialog-description class="agent-ask-description"></ui-alert-dialog-description>
      <div class="agent-ask-actions">
        <ui-alert-dialog-close><button type="button">Don't allow</button></ui-alert-dialog-close>
        <ui-alert-dialog-close value="confirm"><button type="button" class="agent-ask-allow">Allow</button></ui-alert-dialog-close>
      </div>
    </ui-alert-dialog-content>`;
  root.append(dialog);
  const description = dialog.querySelector(".agent-ask-description")!;

  // One question at a time: a second step waits for the first answer.
  let queue = Promise.resolve();
  const askOnce = (sentence: string, signal?: AbortSignal) =>
    new Promise<boolean>((resolve) => {
      if (signal?.aborted) return resolve(false);
      const finish = (answer: boolean) => {
        dialog.removeEventListener("openchange", onChange);
        signal?.removeEventListener("abort", onAbort);
        resolve(answer);
      };
      const onChange = (event: Event) => {
        const { value, returnValue } = (event as OpenChange).detail;
        if (!value) finish(returnValue === "confirm");
      };
      const onAbort = () => {
        dialog.open = false;
        finish(false);
      };
      description.textContent = sentence;
      dialog.addEventListener("openchange", onChange);
      signal?.addEventListener("abort", onAbort, { once: true });
      dialog.open = true;
    });
  const ask = (sentence: string, signal?: AbortSignal) => {
    const answer = queue.then(() => askOnce(sentence, signal));
    queue = answer.then(() => undefined);
    return answer;
  };

  const agent = createAgent();
  const unregister = registerTools(agent, {
    allow: (step, context?: { signal?: AbortSignal }) => (step.confirm ? ask(step.confirm, context?.signal) : true),
  });
  return {
    agent,
    dialog,
    unregister: () => {
      unregister();
      dialog.remove();
    },
  };
}
