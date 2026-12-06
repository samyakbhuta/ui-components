import { createAgent, registerTools } from "@ui-sdk/web/agent";

/**
 * Offers the chat page to the agent built into a browser, through WebMCP: `registerTools`
 * publishes `snapshot`, `query` and `act` on `document.modelContext`, so that agent can type a
 * prompt, press Send, answer a question or accept a plan. A browser without WebMCP gets nothing.
 *
 * Controls marked `data-agent-confirm`, like an approval's Allow once, are the person's to press:
 * the browser's agent is refused them, and the step's error says so. Returns the bridge and the
 * cleanup that removes the tools.
 */
export function offerToBrowserAgents() {
  const agent = createAgent();
  const unregister = registerTools(agent, { allow: (step) => !step.confirm });
  return { agent, unregister };
}
