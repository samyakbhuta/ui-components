<script setup lang="ts">
// Registers <ai-chat>, so Vue sets its props as properties on first render.
import "@samyakbhuta/ui-components/ai-chat";
import type { ChatMessage, ChatModel } from "@samyakbhuta/ui-components/ai-chat";
// Types every tag's props and events in templates.
import type {} from "@samyakbhuta/ui-components/vue";

// A stand-in for your model: it streams your words back.
const model: ChatModel = async function* ({ prompt }) {
  for (const word of `You said: ${prompt.text}`.split(" ")) {
    await new Promise((resolve) => setTimeout(resolve, 80));
    yield `${word} `;
  }
};

// Prompts to start with, while the chat is empty.
const suggestions = ["What can you do?", "Write a haiku about the sea"];

// The conversation is plain data, so this browser keeps it between visits.
const saved: ChatMessage[] = JSON.parse(localStorage.getItem("chat") ?? "[]");
const save = (messages: ChatMessage[]) => localStorage.setItem("chat", JSON.stringify(messages));
</script>

<template>
  <ai-chat
    style="height: 80vh"
    :model="model"
    :messages="saved"
    :suggestions="suggestions"
    @chatchange="save($event.detail.value)"
  />
</template>
