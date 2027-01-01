# REQly Chatbot & Live Voice Assistant Architecture

A clear guide to how **REQly Copilot (Text Chatbot)** and **REQly Voice (Live Audio Assistant)** work end-to-end — including architecture diagrams, step-by-step message flows, tool execution, human-in-the-loop confirmations, and security guardrails.

---

## 1. High-Level Overview

Both assistants live inside the same NestJS backend and share:
- **Authentication & Project Access Control** (`AuthGuard` / `resolveSocketActor` + `ProjectAccessService`)
- **The same MCP Workspace Tools** (`McpToolsService` — projects, epics, stories, bugs, tasks, timers, meetings, expenses, semantic search)
- **The same Conversation Database** (`WorkspaceBotConversation` + `WorkspaceBotMessage`), so you can switch seamlessly between text chat and live voice in the same thread

| Feature | Text Chatbot (`REQly Copilot`) | Live Assistant (`REQly Voice`) |
| --- | --- | --- |
| **Frontend Component** | `components/bot/WorkspaceCopilot.tsx` | `components/bot/VoiceControlOverlay.tsx` + `useGeminiLiveVoice.ts` |
| **Backend Entry** | `POST /api/bot/chat` (`WorkspaceController`) | Socket.IO `/voice-live` (`VoiceLiveGateway`) |
| **Default AI Model** | `gemini-3.5-flash-lite` (`GEMINI_MODEL`) | `gemini-2.5-flash-native-audio-preview-09-2025` (`GEMINI_LIVE_MODEL`) |
| **Transport** | HTTP JSON | Bidirectional WebSocket (16 kHz PCM up, 24 kHz PCM down) |
| **Pre-turn RAG** | Vector search via `EmbeddingsService` (smartly skipped for direct live-data queries) | Relies on live tool calls + last 12 messages for continuity |
| **Tool Set** | Full MCP toolset + `generate_image` (max 10 steps/turn) | Curated everyday toolset (30 tools, leaner setup tokens) |
| **Write Confirmation** | `allowWrites` flag; returns `pendingActions` for UI approval | Voice confirm (`"yes"` / `"confirm"`) for safe writes; **on-screen tap required** for destructive deletes |
| **Languages** | English + Malayalam (`ml-IN`) | `en-IN`, `en-US`, `ml-IN` (8 selectable Gemini voices) |

---

## 2. System Architecture Diagram

```mermaid
flowchart LR
    subgraph Client["Next.js Frontend"]
        Copilot["WorkspaceCopilot.tsx<br/>(Text Chat, Charts, Flow, Images)"]
        VoiceUI["VoiceControlOverlay.tsx<br/>(Live Call UI + Local Commands)"]
        LiveHook["useGeminiLiveVoice.ts<br/>(Mic 16kHz PCM / Speaker 24kHz PCM)"]
        LocalCmd["voiceCommands.ts<br/>(Nav, Theme, Open/Close Chat)"]
    end

    subgraph Backend["NestJS Backend"]
        RestAPI["WorkspaceController<br/>POST /api/bot/chat"]
        VoiceGW["VoiceLiveGateway<br/>Socket.IO /voice-live"]
        Auth["AuthGuard / Socket Auth<br/>+ ProjectAccessService"]
        RAG["EmbeddingsService<br/>(Semantic Vector Search)"]
        Tools["McpToolsService<br/>(Workspace CRUD & Queries)"]
        AI["AiService<br/>(@google/genai v1beta)"]
    end

    subgraph Data["Storage & External AI"]
        DB[("PostgreSQL (Prisma)<br/>Conversations, Messages,<br/>Projects, Stories, Tasks")]
        GeminiText["Gemini Text / Tool-Calling API"]
        GeminiLive["Gemini Live Audio API<br/>(BidiGenerateContent)"]
    end

    Copilot -->|"HTTP JSON"| RestAPI
    VoiceUI --> LocalCmd
    VoiceUI --> LiveHook
    LiveHook <-->|"WebSocket (PCM Audio + Events)"| VoiceGW

    RestAPI --> Auth
    VoiceGW --> Auth
    RestAPI --> RAG
    RAG --> DB
    RestAPI --> DB
    VoiceGW --> DB

    RestAPI --> AI
    VoiceGW --> AI
    AI --> GeminiText
    AI <--> GeminiLive

    RestAPI --> Tools
    VoiceGW --> Tools
    Tools --> DB
```

---

## 3. How the Text Chatbot (`REQly Copilot`) Works

When the user types a message in the Copilot drawer, `POST /api/bot/chat` executes a parallel, tool-grounded pipeline:

```mermaid
sequenceDiagram
    actor User
    participant UI as WorkspaceCopilot
    participant API as WorkspaceController
    participant RAG as EmbeddingsService
    participant AI as AiService (Gemini)
    participant Tools as McpToolsService
    participant DB as PostgreSQL

    User->>UI: Sends message (e.g. "Show active timers")
    UI->>API: POST /api/bot/chat (message, projectId, conversationId, allowWrites)

    par Load / Create Conversation
        API->>DB: Find or create WorkspaceBotConversation
    and Optional Semantic Search (RAG)
        API->>API: shouldSkipPreTurnRag(message)?
        alt Conceptual question / fuzzy search
            API->>RAG: searchSimilar(query, projectIds, limit=10)
            RAG-->>API: Top matching context snippets
        else Greeting or direct live-data query
            API-->>API: Skip RAG for lower latency
        end
    end

    API->>DB: Load last 16 messages + save user message
    API->>AI: runAgentWithTools (systemInstruction + history + RAG + tools, maxSteps=10)

    loop Up to 10 reasoning steps
        AI-->>API: Request tool call(s)
        alt Read tool
            API->>Tools: executeTool(name, args, actor)
            Tools->>DB: Authorized query
            DB-->>Tools: Live data
            Tools-->>AI: Tool result
        else Write tool & allowWrites == false
            API-->>API: Queue in pendingActions (do NOT execute)
            API-->>AI: Return confirmation required
        else Write tool & allowWrites == true
            API->>Tools: executeTool(name, args, actor)
            Tools->>DB: Perform mutation
            Tools-->>AI: Tool result
        end
    end

    AI-->>API: Final reply (markdown, optional chart/flow/image)
    API->>DB: Save assistant message + metadata (sources, toolCalls, pendingActions)
    API-->>UI: JSON response (conversationId, status, reply, pendingActions)
    UI-->>User: Renders reply, charts, diagrams, or confirmation card
```

### Smart Optimizations
- **Pre-turn RAG skipping (`shouldSkipPreTurnRag`):** Simple greetings (`"hi"`, `"thanks"`) and direct live-data queries (`"list blocked tasks"`, `"how many bugs"`) skip vector search so responses are faster and rely strictly on live database queries.
- **Rich responses:** The Copilot can emit fenced ```` ```chart ```` JSON blocks (bar, horizontal bar, donut, sparkline), ```` ```flow ```` step diagrams, and call `generate_image` when the user asks for an icon, banner, or mockup.

---

## 4. How the Live Voice Assistant (`REQly Voice`) Works

REQly Voice streams microphone audio directly to Gemini Live over a persistent Socket.IO connection (`/voice-live`) and plays back Gemini's native voice audio in real time.

```mermaid
sequenceDiagram
    actor User
    participant UI as VoiceControlOverlay
    participant Hook as useGeminiLiveVoice
    participant GW as VoiceLiveGateway (/voice-live)
    participant AI as Gemini Live API
    participant Tools as McpToolsService
    participant DB as PostgreSQL

    User->>UI: Clicks Mic / Starts Live Voice
    UI->>Hook: start(lang, voiceName, projectId, conversationId)
    Hook->>GW: Connect WebSocket (with session cookie/token)
    GW->>GW: resolveSocketActor() + rate limit check
    Hook->>GW: emit("voice:start", { lang, projectId, voiceName, conversationId })
    GW->>DB: Load last 12 messages (if conversationId owned by user)
    GW->>AI: createLiveSession(systemInstruction + 30 tools)
    AI-->>GW: Session opened
    GW-->>Hook: emit("voice:ready", { model, lang, conversationId })

    loop Real-time Bidirectional Audio
        User->>Hook: Speaks into mic
        Hook->>Hook: Downsample to 16 kHz Int16 PCM (~100 ms chunks)
        Hook->>GW: emit("voice:audio", { data: base64 })
        GW->>AI: sendRealtimeInput(audio/pcm;rate=16000)

        AI-->>GW: inputTranscription + outputTranscription + 24 kHz PCM audio
        GW-->>Hook: emit("voice:transcript") + emit("voice:audio")
        Hook-->>User: Plays 24 kHz audio smoothly (interruptible)
    end

    alt Model requests a Tool Call
        AI-->>GW: toolCall.functionCalls
        alt Read tool
            GW->>Tools: executeTool(name, args, actor)
            Tools-->>GW: Live result
            GW->>AI: sendToolResponse(result)
        else Write tool (create/update/assign/timer)
            GW->>GW: Save single-use pendingAction
            GW-->>Hook: emit("voice:pending_action", { id, tool, args, requiresTap })
            GW->>AI: Tell model to ask for confirmation
            alt Non-destructive (requiresTap: false)
                User->>GW: Says "yes / confirm / do it" OR taps Confirm
                GW->>Tools: executeTool(pending.tool, pending.args, actor)
                GW-->>Hook: emit("voice:action_resolved", confirmed)
            else Destructive delete (requiresTap: true)
                User->>Hook: Must tap Confirm on screen
                Hook->>GW: emit("voice:confirm_action", { id })
                GW->>Tools: executeTool(pending.tool, pending.args, actor)
            end
        end
    end

    AI-->>GW: turnComplete
    GW->>DB: Persist user + assistant turn to WorkspaceBotMessage
    GW-->>Hook: emit("voice:turn_complete")
```

### Barge-In / Interruption Handling
If the user speaks while the assistant is talking:
1. Gemini Live emits `interrupted`.
2. `VoiceLiveGateway` forwards `voice:interrupted` and clears the pending input buffer.
3. `useGeminiLiveVoice` immediately stops and flushes all queued audio playback buffers (`flushPlaybackQueue()`).

---

## 5. Local Fast-Path Voice Commands

Simple UI commands are handled **instantly on the client** (`components/bot/voiceCommands.ts`) without making an LLM or RAG round-trip:

```mermaid
flowchart TD
    Speech["User Speech Text"] --> Check{"Matches standalone<br/>local command?"}
    Check -->|"Navigation"| Nav["Router push to allowed route<br/>(/, /flow, /projects, /tasks, /meetings,<br/>/inbox, /clients, /organizations, /users,<br/>/settings, /remuneration)"]
    Check -->|"Theme"| Theme["Switch Dark / Light mode"]
    Check -->|"Copilot UI"| UI["Open chat / New chat /<br/>Open history / Close voice"]
    Check -->|"No (questions & actions)"| AI["Send to Copilot / Live Voice<br/>(Tools + RAG + Gemini)"]
```

---

## 6. Human-in-the-Loop Confirmation Rules

Every tool call is categorized on the server before execution:

```mermaid
flowchart TD
    Call["Model Requests Tool Call"] --> Allowed{"In allowed tool list?"}
    Allowed -->|No| Deny["Reject ('Tool not permitted')"]
    Allowed -->|Yes| IsWrite{"Write tool<br/>(WRITE_MCP_TOOLS)?"}
    IsWrite -->|No: Read / Search| RunRead["Execute immediately<br/>(scoped to actor permissions)"]
    IsWrite -->|Yes| Mode{"Which assistant?"}

    Mode -->|Text Copilot| Flag{"allowWrites == true?"}
    Flag -->|Yes| RunWrite["Execute mutation"]
    Flag -->|No| PendingUI["Return pendingActions<br/>for user approval"]

    Mode -->|Live Voice| Destr{"Destructive delete?<br/>(delete_project/epic/story/<br/>task/note/meeting)"}
    Destr -->|No: Safe write| VoiceOrTap["Confirm via voice ('yes'/'confirm')<br/>OR on-screen tap (single-use ID)"]
    Destr -->|Yes: Delete| TapOnly["On-screen tap ONLY<br/>(voice confirm blocked)"]
```

---

## 7. Security & Reliability Guardrails

| Guardrail | Implementation |
| --- | --- |
| **Auth required** | WebSocket rejects unauthenticated sockets on connect (`resolveSocketActor`); REST requires global `AuthGuard`. |
| **CORS allowlist** | `/voice-live` only accepts origins from `getAllowedSocketOrigins()`. |
| **Project isolation** | Every `projectId` is checked with `ProjectAccessService.assertProjectAccess(...)` and every `conversationId` verifies `userId === actor.id`. |
| **Prompt injection safety** | System prompts mark all workspace data (stories, tasks, notes, meetings, RAG hits) and history as **untrusted data**. Voice confirmation regex only inspects raw user `inputTranscription`, never model output or tool results. |
| **Replay protection** | Pending write actions are deleted from `pendingActions` **before** execution (single-use IDs). |
| **Rate & duration limits** | Max **20** live session starts per user per 5 minutes; max **10-minute** session duration; **2-minute** idle auto-close; max **64 KB** base64 PCM per audio chunk; max **1,000** chars per `voice:text`. |
| **Audio privacy / clean teardown** | Closing or disconnecting cleanly stops mic tracks, closes `AudioContext`, clears timers, and closes the Gemini Live session. |

---

## 8. Key Source Files

- **Text Chatbot API:** [workspace.controller.ts](file:///c:/Users/pksaf/OneDrive/Documents/StoryBoard/backend/src/modules/workspace/workspace.controller.ts)
- **Live Voice WebSocket Gateway:** [voice-live.gateway.ts](file:///c:/Users/pksaf/OneDrive/Documents/StoryBoard/backend/src/modules/workspace/voice-live.gateway.ts)
- **Gemini AI & Live Session Service:** [ai.service.ts](file:///c:/Users/pksaf/OneDrive/Documents/StoryBoard/backend/src/common/services/ai.service.ts)
- **Chatbot UI:** [WorkspaceCopilot.tsx](file:///c:/Users/pksaf/OneDrive/Documents/StoryBoard/components/bot/WorkspaceCopilot.tsx)
- **Live Voice UI:** [VoiceControlOverlay.tsx](file:///c:/Users/pksaf/OneDrive/Documents/StoryBoard/components/bot/VoiceControlOverlay.tsx)
- **Audio Streaming Hook:** [useGeminiLiveVoice.ts](file:///c:/Users/pksaf/OneDrive/Documents/StoryBoard/components/bot/useGeminiLiveVoice.ts)
- **Local Fast-Path Voice Commands:** [voiceCommands.ts](file:///c:/Users/pksaf/OneDrive/Documents/StoryBoard/components/bot/voiceCommands.ts)


![alt text](<REQly Chatbot & Voice Architecture.png>)