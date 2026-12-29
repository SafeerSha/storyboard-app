"use client";

import React, { useEffect, useState } from "react";
import { Check, Copy, KeyRound, Loader2, Plug, Plus, RefreshCw, Terminal, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/lib/toast";

interface McpTokenItem {
  id: string;
  name: string;
  prefix: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

interface McpCommand {
  name: string;
  category: "read" | "write";
  description: string;
}

const MCP_COMMANDS: McpCommand[] = [
  {
    name: "list_projects",
    category: "read",
    description: "List accessible projects with status and epic/story counts.",
  },
  {
    name: "get_project_details",
    category: "read",
    description: "Get project details, story metrics, and team/portal status.",
  },
  {
    name: "list_epics",
    category: "read",
    description: "List epics/modules in a project with priority and story counts.",
  },
  {
    name: "list_stories",
    category: "read",
    description: "List stories in a project, filterable by epic, status, or review.",
  },
  {
    name: "get_story_details",
    category: "read",
    description: "Get a story's acceptance criteria, assumptions, clarifications, and reviews.",
  },
  {
    name: "get_pending_reviews",
    category: "read",
    description: "Fetch stories awaiting team, client, or general review.",
  },
  {
    name: "get_epic_spec",
    category: "read",
    description: "Get an agent-ready Spec Pack (JSON/Markdown) for an epic/module.",
  },
  {
    name: "create_epic",
    category: "write",
    description: "Create a new epic/module with title, description, priority, and status.",
  },
  {
    name: "create_story",
    category: "write",
    description: "Create a user story under an epic with criteria and assumptions.",
  },
  {
    name: "update_story",
    category: "write",
    description: "Update a story's fields or status (creates a revision snapshot).",
  },
  {
    name: "add_acceptance_criteria",
    category: "write",
    description: "Append one or more acceptance criteria to an existing story.",
  },
];

export function McpServerTab() {
  const [tokens, setTokens] = useState<McpTokenItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [expiresInDays, setExpiresInDays] = useState<string>("90");
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [rotatingId, setRotatingId] = useState<string | null>(null);
  const [freshToken, setFreshToken] = useState<string | null>(null);
  // In-memory only (never persisted to localStorage/sessionStorage).
  const [sessionTokens, setSessionTokens] = useState<Record<string, string>>({});
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);
  const [copiedConfig, setCopiedConfig] = useState(false);
  const [copiedCommand, setCopiedCommand] = useState<string | null>(null);
  const [commandTab, setCommandTab] = useState<"read" | "write">("read");

  const hasToken = Boolean(freshToken) || tokens.length > 0;
  const readCommands = MCP_COMMANDS.filter((c) => c.category === "read");
  const writeCommands = MCP_COMMANDS.filter((c) => c.category === "write");
  const visibleCommands = commandTab === "read" ? readCommands : writeCommands;

  const selectedToken = selectedTokenId
    ? tokens.find((t) => t.id === selectedTokenId) ?? null
    : null;
  const activePlaintextToken = selectedTokenId
    ? sessionTokens[selectedTokenId] ?? null
    : freshToken;
  const isSelectedUnrecoverable = Boolean(selectedToken && !sessionTokens[selectedToken.id]);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://your-reqly-domain";
  const mcpUrl = `${origin}/api/mcp`;

  const configJson = JSON.stringify(
    {
      mcpServers: {
        reqly: {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${activePlaintextToken || "<YOUR_MCP_TOKEN>"}`,
          },
        },
      },
    },
    null,
    2
  );

  async function fetchTokens() {
    setLoading(true);
    try {
      const res = await fetch("/api/settings/mcp-tokens");
      if (!res.ok) throw new Error("Failed to load MCP tokens");
      const data = await res.json();
      setTokens(Array.isArray(data.tokens) ? data.tokens : []);
    } catch {
      setTokens([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchTokens();
  }, []);

  async function handleCreateToken(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) return;
    setCreating(true);
    try {
      const payload: { name: string; expiresInDays?: number } = {
        name: name.trim(),
      };
      if (expiresInDays !== "never") {
        payload.expiresInDays = Number(expiresInDays);
      }

      const res = await fetch("/api/settings/mcp-tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || data.message || "Failed to generate token");

      const meta = data.meta as McpTokenItem;
      setFreshToken(data.token);
      setSessionTokens((prev) => ({ ...prev, [meta.id]: data.token }));
      setSelectedTokenId(meta.id);
      setTokens((prev) => [meta, ...prev]);
      setName("");
      toast.success("MCP token generated");
    } catch (err) {
      toast.error(
        "Unable to generate token",
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(id: string) {
    setRevokingId(id);
    try {
      const res = await fetch(`/api/settings/mcp-tokens/${id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || data.message || "Failed to revoke token");
      const removedPlaintext = sessionTokens[id];
      setTokens((prev) => prev.filter((t) => t.id !== id));
      setSessionTokens((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setSelectedTokenId((prev) => (prev === id ? null : prev));
      if (removedPlaintext && freshToken === removedPlaintext) {
        setFreshToken(null);
      }
      toast.success("Token revoked");
    } catch (err) {
      toast.error(
        "Unable to revoke token",
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setRevokingId(null);
    }
  }

  async function handleRotate(tok: McpTokenItem) {
    if (tokens.length >= 10) {
      toast.error(
        "Token limit reached",
        "Revoke an unused token first before rotating."
      );
      return;
    }

    setRotatingId(tok.id);
    try {
      const payload: { name: string; expiresInDays?: number } = {
        name: tok.name,
      };
      if (tok.expiresAt) {
        const rawDays = Math.ceil(
          (new Date(tok.expiresAt).getTime() - new Date(tok.createdAt).getTime()) /
            (24 * 60 * 60 * 1000)
        );
        payload.expiresInDays = Math.min(365, Math.max(1, Number.isFinite(rawDays) ? rawDays : 90));
      }

      // Create the replacement first so a network error never leaves the user without a token.
      const createRes = await fetch("/api/settings/mcp-tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const createData = await createRes.json().catch(() => ({}));
      if (!createRes.ok) {
        throw new Error(createData.error || createData.message || "Failed to generate replacement token");
      }

      const newMeta = createData.meta as McpTokenItem;
      const newToken = createData.token as string;
      setFreshToken(newToken);
      setSessionTokens((prev) => ({ ...prev, [newMeta.id]: newToken }));
      setSelectedTokenId(newMeta.id);
      setTokens((prev) => [newMeta, ...prev]);

      // Now revoke the old token.
      const revokeRes = await fetch(`/api/settings/mcp-tokens/${tok.id}`, {
        method: "DELETE",
      });
      if (revokeRes.ok) {
        setTokens((prev) => prev.filter((t) => t.id !== tok.id));
        setSessionTokens((prev) => {
          const next = { ...prev };
          delete next[tok.id];
          return next;
        });
        toast.success("Token rotated", "MCP Config (JSON) is ready to copy.");
      } else {
        toast.error(
          "New token created, old token still active",
          "Please manually revoke the old token above."
        );
      }
    } catch (err) {
      toast.error(
        "Unable to rotate token",
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setRotatingId(null);
    }
  }

  async function copyText(text: string, type: "token" | "config" | "command") {
    try {
      await navigator.clipboard.writeText(text);
      if (type === "token") {
        setCopiedToken(true);
        setTimeout(() => setCopiedToken(false), 1800);
        toast.success("Token copied");
      } else if (type === "config") {
        setCopiedConfig(true);
        setTimeout(() => setCopiedConfig(false), 1800);
        toast.success("MCP config copied");
      } else {
        setCopiedCommand(text);
        setTimeout(() => setCopiedCommand((prev) => (prev === text ? null : prev)), 1800);
        toast.success("Command copied");
      }
    } catch {
      toast.error("Unable to copy to clipboard");
    }
  }

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Minimal Setup Guide */}
      <div className="rounded-2xl border border-[#26211D] bg-[#12100E] p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#F97316]/25 bg-[#F97316]/10 text-[#FB923C]">
            <Plug size={20} />
          </div>
          <div>
            <h2 className="text-base font-semibold text-zinc-100">Connect REQly MCP</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Let Antigravity, Cursor, or Claude Code read and update your modules and stories directly.
            </p>
          </div>
        </div>

        <ol className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-zinc-300">
          <li className="rounded-xl border border-[#26211D] bg-[#080706] p-3.5">
            <span className="font-mono text-[10px] font-semibold uppercase text-[#FB923C]">Step 1</span>
            <p className="mt-1 font-medium text-zinc-100">Generate a token</p>
            <p className="mt-0.5 text-zinc-400">Create a personal token below and copy it right away.</p>
          </li>
          <li className="rounded-xl border border-[#26211D] bg-[#080706] p-3.5">
            <span className="font-mono text-[10px] font-semibold uppercase text-[#FB923C]">Step 2</span>
            <p className="mt-1 font-medium text-zinc-100">Paste config in your agent</p>
            <p className="mt-0.5 text-zinc-400">Add the JSON snippet below to your agent&apos;s MCP settings.</p>
          </li>
          <li className="rounded-xl border border-[#26211D] bg-[#080706] p-3.5">
            <span className="font-mono text-[10px] font-semibold uppercase text-[#FB923C]">Step 3</span>
            <p className="mt-1 font-medium text-zinc-100">Run an MCP Prompt</p>
            <p className="mt-0.5 text-zinc-400">Click <span className="text-zinc-200">MCP Prompt</span> on any module or story and paste it into your agent.</p>
          </li>
        </ol>
      </div>

      {/* Generate Token */}
      <div className="rounded-2xl border border-[#26211D] bg-[#12100E] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound size={15} className="text-[#FB923C]" />
          <h3 className="text-sm font-semibold text-zinc-100">Personal Access Tokens</h3>
        </div>

        <form onSubmit={handleCreateToken} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            minLength={2}
            maxLength={80}
            required
            placeholder="e.g. Antigravity Laptop"
            className="h-10 flex-1 rounded-xl border border-[#26211D] bg-[#080706] px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#F97316] focus:outline-none"
          />
          <select
            aria-label="Token expiry"
            value={expiresInDays}
            onChange={(e) => setExpiresInDays(e.target.value)}
            className="h-10 rounded-xl border border-[#26211D] bg-[#080706] px-3 text-xs font-semibold text-zinc-200 focus:border-[#F97316] focus:outline-none cursor-pointer"
          >
            <option value="30">Expires in 30 days</option>
            <option value="90">Expires in 90 days</option>
            <option value="365">Expires in 1 year</option>
            <option value="never">No expiry</option>
          </select>
          <Button
            type="submit"
            variant="primary"
            size="md"
            isLoading={creating}
            disabled={name.trim().length < 2}
            leftIcon={<Plus size={14} />}
          >
            Generate Token
          </Button>
        </form>

        {freshToken && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 space-y-2">
            <p className="text-xs font-medium text-emerald-200">
              Copy this token now — it won&apos;t be shown again.
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 overflow-x-auto rounded-lg border border-emerald-500/20 bg-[#080706] px-3 py-2 font-mono text-xs text-emerald-300">
                {freshToken}
              </code>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={copiedToken ? <Check size={13} /> : <Copy size={13} />}
                onClick={() => copyText(freshToken, "token")}
              >
                {copiedToken ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>
        )}

        {/* Active Tokens List */}
        <div className="space-y-2">
          {loading ? (
            <div className="flex items-center gap-2 py-4 text-xs text-zinc-500">
              <Loader2 size={14} className="animate-spin" />
              Loading tokens...
            </div>
          ) : tokens.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#26211D] bg-[#080706]/60 px-4 py-5 text-center text-xs text-zinc-500">
              No active MCP tokens yet. Generate one above to connect your agent.
            </p>
          ) : (
            tokens.map((tok) => {
              const isSelected = selectedTokenId === tok.id;
              const isAvailableInSession = Boolean(sessionTokens[tok.id]);
              return (
                <div
                  key={tok.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedTokenId(tok.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedTokenId(tok.id);
                    }
                  }}
                  aria-pressed={isSelected}
                  className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? "border-[#F97316]/60 bg-[#F97316]/5"
                      : "border-[#26211D] bg-[#080706] hover:border-[#3A322C]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-medium text-zinc-100">{tok.name}</p>
                      {isAvailableInSession && (
                        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                          Ready to copy
                        </span>
                      )}
                      {isSelected && !isAvailableInSession && (
                        <span className="rounded-full border border-[#F97316]/30 bg-[#F97316]/10 px-2 py-0.5 text-[10px] font-medium text-[#FB923C]">
                          Selected
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-zinc-500">
                      <span className="font-mono text-[#FB923C]">{tok.prefix}</span>
                      <span>•</span>
                      <span>Created {new Date(tok.createdAt).toLocaleDateString()}</span>
                      {tok.expiresAt && (
                        <>
                          <span>•</span>
                          <span>Expires {new Date(tok.expiresAt).toLocaleDateString()}</span>
                        </>
                      )}
                      {tok.lastUsedAt && (
                        <>
                          <span>•</span>
                          <span>Last used {new Date(tok.lastUsedAt).toLocaleDateString()}</span>
                        </>
                      )}
                    </p>
                  </div>
                  <div
                    className="flex shrink-0 items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      isLoading={rotatingId === tok.id}
                      disabled={revokingId === tok.id || (rotatingId !== null && rotatingId !== tok.id)}
                      leftIcon={<RefreshCw size={12} />}
                      onClick={() => handleRotate(tok)}
                    >
                      Rotate
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      isLoading={revokingId === tok.id}
                      disabled={rotatingId === tok.id}
                      leftIcon={<Trash2 size={12} />}
                      onClick={() => handleRevoke(tok.id)}
                    >
                      Revoke
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Agent JSON Config & Available MCP Commands */}
      <div className={hasToken ? "grid grid-cols-1 lg:grid-cols-2 gap-5 items-start" : ""}>
        <div className="min-w-0 rounded-2xl border border-[#26211D] bg-[#12100E] p-5 sm:p-6 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">MCP Config (JSON)</h3>
              <p className="text-xs text-zinc-400">
                Add this to your agent&apos;s MCP settings file.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={copiedConfig ? <Check size={13} /> : <Copy size={13} />}
              onClick={() => copyText(configJson, "config")}
            >
              {copiedConfig ? "Copied" : "Copy Config"}
            </Button>
          </div>
          {isSelectedUnrecoverable && selectedToken && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#F97316]/30 bg-[#F97316]/10 px-3.5 py-2.5 text-xs text-zinc-200">
              <p className="min-w-0 leading-relaxed">
                The full value of{" "}
                <span className="font-medium text-zinc-100">{selectedToken.name}</span>{" "}
                (<span className="font-mono text-[#FB923C]">{selectedToken.prefix}</span>)
                isn&apos;t stored — only its SHA-256 hash is kept. Rotate it to fill a ready-to-copy config.
              </p>
              <Button
                type="button"
                variant="primary"
                size="sm"
                isLoading={rotatingId === selectedToken.id}
                leftIcon={<RefreshCw size={12} />}
                onClick={() => handleRotate(selectedToken)}
              >
                Rotate Token
              </Button>
            </div>
          )}
          {activePlaintextToken && !isSelectedUnrecoverable && (
            <p className="text-[11px] font-medium text-emerald-300">
              Config is populated and ready to copy
              {selectedToken ? ` for “${selectedToken.name}”` : ""}.
            </p>
          )}
          <pre className="overflow-x-auto rounded-xl border border-[#26211D] bg-[#080706] p-4 font-mono text-xs text-zinc-200 leading-relaxed">
            {configJson}
          </pre>
          <p className="text-[11px] text-zinc-500">
            Note: Keep your token secret. If it&apos;s ever exposed, revoke it above and generate a new one.
          </p>
        </div>

        {/* Available MCP Commands (shown once a token exists) */}
        {hasToken && (
          <div className="min-w-0 rounded-2xl border border-[#26211D] bg-[#12100E] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Terminal size={15} className="text-[#FB923C]" />
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">Available MCP Commands</h3>
                  <p className="text-xs text-zinc-400">
                    Tools your connected agent can call once configured.
                  </p>
                </div>
              </div>
              <span className="rounded-full border border-[#26211D] bg-[#080706] px-2.5 py-1 text-[11px] font-medium text-zinc-400">
                {readCommands.length} read &bull; {writeCommands.length} write
              </span>
            </div>

            <div className="space-y-3">
              {/* Tabs */}
              <div
                role="tablist"
                aria-label="MCP command categories"
                className="inline-flex w-full rounded-xl border border-[#26211D] bg-[#080706] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={commandTab === "read"}
                  onClick={() => setCommandTab("read")}
                  className={`flex-1 rounded-lg px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider transition-colors cursor-pointer ${
                    commandTab === "read"
                      ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : "border border-transparent text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Read-only ({readCommands.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={commandTab === "write"}
                  onClick={() => setCommandTab("write")}
                  className={`flex-1 rounded-lg px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider transition-colors cursor-pointer ${
                    commandTab === "write"
                      ? "border border-[#F97316]/30 bg-[#F97316]/10 text-[#FB923C]"
                      : "border border-transparent text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Write ({writeCommands.length})
                </button>
              </div>

              {/* Active tab commands */}
              <div role="tabpanel" className="space-y-2">
                {visibleCommands.map((cmd) => (
                  <div
                    key={cmd.name}
                    className="flex items-start justify-between gap-3 rounded-xl border border-[#26211D] bg-[#080706] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <code
                        className={`font-mono text-xs font-medium ${
                          cmd.category === "read" ? "text-emerald-300" : "text-[#FB923C]"
                        }`}
                      >
                        {cmd.name}
                      </code>
                      <p className="mt-0.5 text-[11px] text-zinc-400 leading-relaxed">
                        {cmd.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(cmd.name, "command")}
                      aria-label={`Copy ${cmd.name}`}
                      className="shrink-0 rounded-lg border border-[#26211D] bg-[#12100E] p-1.5 text-zinc-400 transition-colors hover:border-[#F97316]/40 hover:text-zinc-100 cursor-pointer"
                    >
                      {copiedCommand === cmd.name ? (
                        <Check size={12} className="text-emerald-400" />
                      ) : (
                        <Copy size={12} />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
