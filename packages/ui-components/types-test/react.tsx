// Type tests for `@samyakbhuta/ui-components/react`. Each `@ts-expect-error` must stay an error.
import type {} from "@samyakbhuta/ui-components/react";
import type { PromptSubmitDetail, SuggestionSelectDetail } from "@samyakbhuta/ui-components";

export const valid = (
  <>
    <ai-composer
      id="box"
      attachments
      voice="hide"
      history
      pasteAsFile={4000}
      max-files={3}
      submit-on="mod-enter"
      placeholder="Ask"
      modes={[{ value: "chat", label: "Chat" }]}
      strings={{ send: "Go" }}
      busy={false}
      className="composer"
      onpromptsubmit={(event) => {
        const detail: PromptSubmitDetail = event.detail;
        event.preventDefault();
        return detail;
      }}
      onvaluechange={(event) => event.detail.value.toUpperCase()}
      ref={(element) => element?.focus()}
    />
    <ai-transcript quotable for="box" onmessagequote={(event) => event.detail.value.text}>
      <ai-message from="assistant" text="Hi [1]" time="2026-11-28T15:04:00Z" model="Sonnet 5.5" actions="copy retry feedback" feedback="good" versions={2} onmessagefeedback={(event) => event.detail}>
        <ai-sources slot="footer" max={2} defaultExpanded sources={[{ title: "MDN", url: "https://developer.mozilla.org" }]} onexpandedchange={(event) => event.detail.reason} />
      </ai-message>
      <ai-message from="user" time={new Date()} actions={["copy", "edit"]} attachments={[{ name: "a.txt", type: "text/plain", size: 1 }]} />
    </ai-transcript>
    <ai-thinking status="done" duration={12} timer defaultOpen onopenchange={(event) => event.detail.reason} onstatuschange={(event) => event.detail.value === "done"} />
    <ai-tool-call name="search" status="running" input={{ query: "x" }} defaultOpen onstatuschange={(event) => event.detail.value === "error"} onopenchange={(event) => event.detail.reason} />
    <ai-suggestions
      for="box"
      layout="list"
      suggestions={["Write a haiku", { label: "Explain", value: "Explain this" }]}
      onsuggestionselect={(event) => {
        const detail: SuggestionSelectDetail = event.detail;
        return detail.value;
      }}
    />
    <ai-question
      question="Where to?"
      other
      multiple
      max={2}
      options={["Paris", { value: "rome", label: "Rome", description: "Warm" }]}
      onanswerchange={(event) => (event.detail.value && !("skipped" in event.detail.value) ? event.detail.value.labels.join(", ") : event.detail.reason)}
    />
    <ai-approval
      name="run_command"
      label="Run a command"
      input={{ command: "rm -rf dist" }}
      always
      reason
      ondecisionchange={(event) => (event.detail.value?.decision === "deny" ? event.detail.value.reason : event.detail.source)}
    />
    <ai-questions
      label="About the gift"
      questions={[{ question: "Who is it for?", options: ["A friend", "A parent"], other: true }]}
      onanswerschange={(event) => event.detail.value?.length ?? event.detail.reason}
    />
    <ai-plan
      heading="Clean up the build"
      summary="Two steps"
      plan={"1. Look.\n2. Delete."}
      accepts={[{ value: "auto", label: "auto mode" }]}
      open
      ondecisionchange={(event) => (event.detail.value?.decision === "accept" ? event.detail.value.mode : event.detail.reason)}
    />
    <ai-notice
      heading="You've reached your usage limit"
      tone="warning"
      resetsAt="2026-11-28T15:00:00Z"
      text="Upgrade, or wait until it resets."
      actions={[{ value: "upgrade", label: "Upgrade plan", href: "/pricing", primary: true }]}
      dismissible
      onnoticeaction={(event) => event.detail.value}
    />
    <ai-chat
      actions="copy retry feedback"
      suggestions={["Write a haiku"]}
      model={async function* ({ messages, signal }) {
        signal.throwIfAborted();
        yield `You said ${messages.at(-1)?.text}`;
        yield { type: "sources", sources: [{ title: "MDN", url: "https://developer.mozilla.org" }] };
      }}
      onchatchange={(event) => event.detail.value.length}
      onchaterror={(event) => event.detail.value}
    />
    <ai-chat-list chats={[{ id: "1", title: "Chat" }]} selected="1" onchatselect={(event) => event.detail.value} onchatrename={(event) => event.detail.value.title} />
    <uc-daily-bars days={[{ day: "2026-12-28", value: 6, note: "9 messages" }]} label="Cost each day" format={{ style: "currency", currency: "USD" }} reference={0.06} referenceLabel="$0.06 a day fits $2.00" />
    <uc-limit-bar value={1.4} max={2} mark="1.8" status="heading-over" no-header words="Heading over" format={(value) => `$${value}`} />
    <uc-settings
      shortcut="mod+,"
      no-button
      sections={[{ id: "general", label: "General", icon: "general", items: [{ id: "enter", label: "Send with Enter", type: "switch" }] }]}
      values={{ enter: true }}
      onsettingchange={(event) => `${event.detail.value.setting}: ${event.detail.value.value}`}
      onsettingaction={(event) => event.detail.value.toUpperCase()}
      onopenchange={(event) => event.detail.reason}
    />
  </>
);

export const invalid = (
  <>
    {/* @ts-expect-error status takes running, done or error */}
    <ai-tool-call status="finished" />
    {/* @ts-expect-error from is assistant or user */}
    <ai-message from="system" />
    {/* @ts-expect-error a list of actions only takes known ones */}
    <ai-message actions={["copy", "share"]} />
    {/* @ts-expect-error layout is chips or list */}
    <ai-suggestions layout="grid" />
    {/* @ts-expect-error submit-on is enter or mod-enter */}
    <ai-composer submit-on="shift-enter" />
    {/* @ts-expect-error the detail of promptsubmit has no `prompt` */}
    <ai-composer onpromptsubmit={(event) => event.detail.prompt} />
    {/* @ts-expect-error ai-sources fires no promptsubmit */}
    <ai-sources onpromptsubmit={() => {}} />
    {/* @ts-expect-error the detail of questionanswer has no `text` */}
    <ai-question onquestionanswer={(event) => event.detail.text} />
    {/* @ts-expect-error a decision is allow, always or deny */}
    <ai-approval decision={{ decision: "maybe", reason: null }} />
    {/* @ts-expect-error each question needs its question */}
    <ai-questions questions={[{ options: ["Me"] }]} />
    {/* @ts-expect-error a plan's decision is accept, reject or revise */}
    <ai-plan decision={{ decision: "allow", mode: null, feedback: null }} />
    {/* @ts-expect-error a notice's tone is warning, error or info */}
    <ai-notice tone="danger" />
    {/* @ts-expect-error a model's chunks are text or known kinds */}
    <ai-chat model={async function* () { yield { type: "video", url: "x" }; }} />
    {/* @ts-expect-error sources need a title and a url */}
    <ai-sources sources={[{ title: "No address" }]} />
    {/* @ts-expect-error each day needs its day */}
    <uc-daily-bars days={[{ value: 6 }]} />
    {/* @ts-expect-error a setting's type is switch, select, button, link or text */}
    <uc-settings sections={[{ id: "a", label: "A", items: [{ id: "b", label: "B", type: "slider" }] }]} />
  </>
);
