"use client";

import React, { useEffect, useState } from "react";
import { Check, Copy, KeyRound, Loader2, Plug, Plus, Trash2 } from "lucide-react";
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

export function McpServerTab() {
  const [tokens, setTokens] = useState<McpTokenItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [expiresInDays, setExpiresInDays] = useState<string>("90");
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [freshToken, setFreshToken] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);
  const [copiedConfig, setCopiedConfig] = useState(false);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://your-reqly-domain";
  const mcpUrl = `${origin}/api/mcp`;

  const configJson = JSON.stringify(
    {
      mcpServers: {
        reqly: {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${freshToken || "<YOUR_MCP_TOKEN>"}`,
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

      setFreshToken(data.token);
      setTokens((prev) => [data.meta as McpTokenItem, ...prev]);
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
      setTokens((prev) => prev.filter((t) => t.id !== id));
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

  async function copyText(text: string, type: "token" | "config") {
    try {
      await navigator.clipboard.writeText(text);
      if (type === "token") {
        setCopiedToken(true);
        setTimeout(() => setCopiedToken(false), 1800);
        toast.success("Token copied");
      } else {
        setCopiedConfig(true);
        setTimeout(() => setCopiedConfig(false), 1800);
        toast.success("MCP config copied");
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
            tokens.map((tok) => (
              <div
                key={tok.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#26211D] bg-[#080706] px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-zinc-100">{tok.name}</p>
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
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  isLoading={revokingId === tok.id}
                  leftIcon={<Trash2 size={12} />}
                  onClick={() => handleRevoke(tok.id)}
                >
                  Revoke
                </Button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Agent JSON Config */}
      <div className="rounded-2xl border border-[#26211D] bg-[#12100E] p-5 sm:p-6 space-y-3">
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
        <pre className="overflow-x-auto rounded-xl border border-[#26211D] bg-[#080706] p-4 font-mono text-xs text-zinc-200 leading-relaxed">
          {configJson}
        </pre>
        <p className="text-[11px] text-zinc-500">
          Note: Keep your token secret. If it&apos;s ever exposed, revoke it above and generate a new one.
        </p>
      </div>
    </div>
  );
}
