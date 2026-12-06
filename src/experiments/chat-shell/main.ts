import "../../styles/base.css";
import "./chat-shell.css";
import { mountChatShell } from "./chat-shell.ts";
import { offerToBrowserAgents } from "./webmcp.ts";

mountChatShell(document.querySelector<HTMLElement>("#app")!);
offerToBrowserAgents();
