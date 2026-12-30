export type LocalVoiceCommand =
  | { type: "navigate"; path: string; label: string; spoken: string }
  | { type: "theme"; theme: "light" | "dark"; label: string; spoken: string }
  | {
      type: "copilot";
      action: "open_chat" | "new_chat" | "open_history" | "close";
      label: string;
      spoken: string;
    };

export const ALLOWED_VOICE_ROUTES = new Set<string>([
  "/",
  "/flow",
  "/projects",
  "/tasks",
  "/meetings",
  "/inbox",
  "/clients",
  "/organizations",
  "/users",
  "/settings",
  "/remuneration",
]);

const NAV_COMMANDS: Array<{ pattern: RegExp; path: string; label: string }> = [
  { pattern: /^(?:open|go to|show|take me to|navigate to)\s+(?:the\s+)?(?:overview|dashboard|home)(?:\s+page)?$/i, path: "/", label: "Overview" },
  { pattern: /^(?:open|go to|show|take me to|navigate to)\s+(?:the\s+)?flow(?:\s+map)?(?:\s+page)?$/i, path: "/flow", label: "Flow Map" },
  { pattern: /^(?:open|go to|show|take me to|navigate to)\s+(?:the\s+|my\s+|all\s+)?projects(?:\s+page)?$/i, path: "/projects", label: "Projects" },
  { pattern: /^(?:open|go to|show|take me to|navigate to)\s+(?:the\s+|my\s+|all\s+)?tasks(?:\s+page)?$/i, path: "/tasks", label: "Tasks" },
  { pattern: /^(?:open|go to|show|take me to|navigate to)\s+(?:the\s+|my\s+)?meetings(?:\s+page)?$/i, path: "/meetings", label: "Meetings" },
  { pattern: /^(?:open|go to|show|take me to|navigate to)\s+(?:the\s+)?(?:inbox|ideas|project inbox)(?:\s+page)?$/i, path: "/inbox", label: "Ideas Inbox" },
  { pattern: /^(?:open|go to|show|take me to|navigate to)\s+(?:the\s+|my\s+)?clients(?:\s+page)?$/i, path: "/clients", label: "Clients" },
  { pattern: /^(?:open|go to|show|take me to|navigate to)\s+(?:the\s+|my\s+)?(?:organizations?|orgs?|expenses?)(?:\s+page)?$/i, path: "/organizations", label: "Organizations" },
  { pattern: /^(?:open|go to|show|take me to|navigate to)\s+(?:the\s+)?(?:users?|team|members?)(?:\s+page)?$/i, path: "/users", label: "Users" },
  { pattern: /^(?:open|go to|show|take me to|navigate to)\s+(?:the\s+)?settings(?:\s+page)?$/i, path: "/settings", label: "Settings" },
  { pattern: /^(?:open|go to|show|take me to|navigate to)\s+(?:the\s+)?(?:payments?|remuneration)(?:\s+page)?$/i, path: "/remuneration", label: "Payments" },
];

export function isAllowedVoiceRoute(path: string): boolean {
  return ALLOWED_VOICE_ROUTES.has(path);
}

/**
 * Matches only clear, standalone UI/navigation voice commands so natural
 * questions (e.g. "how do I open settings?") always go to RAG + Copilot.
 */
export function matchLocalVoiceCommand(raw: string): LocalVoiceCommand | null {
  const cleaned = raw.trim().replace(/[.!?,]+$/g, "").replace(/\s+/g, " ");
  if (!cleaned || cleaned.length > 64) return null;

  if (/^(?:switch|change|turn|set)\s+(?:to\s+)?light(?:\s+mode|\s+theme)?$/i.test(cleaned) || /^light\s+mode$/i.test(cleaned)) {
    return { type: "theme", theme: "light", label: "Light mode", spoken: "Switched to light mode." };
  }
  if (/^(?:switch|change|turn|set)\s+(?:to\s+)?dark(?:\s+mode|\s+theme)?$/i.test(cleaned) || /^dark\s+mode$/i.test(cleaned)) {
    return { type: "theme", theme: "dark", label: "Dark mode", spoken: "Switched to dark mode." };
  }

  if (/^(?:close|exit|stop|dismiss|hide)(?:\s+voice|\s+assistant|\s+copilot)?$/i.test(cleaned)) {
    return { type: "copilot", action: "close", label: "Close voice", spoken: "Closing voice." };
  }
  if (/^(?:open|show|switch to)\s+(?:the\s+)?(?:chat|chatbot|copilot|text chat)$/i.test(cleaned)) {
    return { type: "copilot", action: "open_chat", label: "Open chat", spoken: "Opening chat." };
  }
  if (/^(?:start|open)\s+(?:a\s+)?new\s+chat$/i.test(cleaned) || /^new\s+chat$/i.test(cleaned)) {
    return { type: "copilot", action: "new_chat", label: "New chat", spoken: "Starting a new chat." };
  }
  if (/^(?:open|show)\s+(?:chat\s+)?history$/i.test(cleaned)) {
    return { type: "copilot", action: "open_history", label: "Chat history", spoken: "Opening chat history." };
  }

  for (const rule of NAV_COMMANDS) {
    if (rule.pattern.test(cleaned) && isAllowedVoiceRoute(rule.path)) {
      return {
        type: "navigate",
        path: rule.path,
        label: rule.label,
        spoken: `Opening ${rule.label}.`,
      };
    }
  }

  return null;
}

/**
 * Strips Markdown, code blocks, charts, flow syntax, and URLs so TTS reads
 * only a crisp, natural spoken summary.
 */
export function toSpokenSummary(markdown: string, maxChars = 320): string {
  let text = markdown
    // Remove fenced chart/flow/code blocks completely
    .replace(/```[\s\S]*?```/g, " ")
    // Replace markdown images with caption only
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    // Replace markdown links with link label
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    // Drop raw table divider lines
    .replace(/^\|[\s:-]+\|.*$/gm, " ")
    // Replace table pipes with commas for cadence
    .replace(/\|/g, ", ")
    // Strip markdown heading/bold/italic/code/bullet syntax
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_`~>]/g, "")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!text) return "Done. Check the screen for details.";
  if (text.length <= maxChars) return text;

  const sliced = text.slice(0, maxChars);
  const lastPeriod = Math.max(sliced.lastIndexOf(". "), sliced.lastIndexOf("! "), sliced.lastIndexOf("? "));
  if (lastPeriod > 120) {
    return `${sliced.slice(0, lastPeriod + 1)} Full details are on screen.`;
  }
  return `${sliced.trim()}... Full details are on screen.`;
}

/**
 * Detects whether the assistant's spoken reply ends by asking the user a
 * question, clarification, or choice so voice mode can auto-listen for the reply.
 */
export function expectsUserReply(text: string): boolean {
  const cleaned = text
    .replace(/Full details are on screen\.?\s*$/i, "")
    .replace(/[*_`"')\]]+$/g, "")
    .trim();
  if (!cleaned) return false;
  if (cleaned.endsWith("?")) return true;

  // Check the trailing sentence for soft prompts without a question mark
  const tail = cleaned.split(/(?<=[.!?])\s+/).pop()?.trim() ?? cleaned;
  return /\b(?:let me know (?:which|what|who|if|whether|how)|please (?:tell me|clarify|specify|confirm|share)|would you like|do you want|could you (?:clarify|specify|tell me)|which one (?:do|would) you)\b/i.test(
    tail,
  );
}
