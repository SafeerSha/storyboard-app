"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ExternalLink } from "lucide-react";

interface SimilarStoryHit {
  entityType: string;
  entityId: string;
  projectId: string | null;
  content: string;
  similarity: number;
}

const MIN_SIMILARITY = 0.72;

function extractTitle(content: string): string {
  const titleLine = content
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.startsWith("Title:"));
  if (titleLine) return titleLine.replace(/^Title:\s*/, "").trim();
  return content.replace(/^Type:\s*\w+\s*/i, "").trim().slice(0, 100);
}

export function SimilarStoriesBanner({
  projectId,
  query,
  excludeStoryId,
}: {
  projectId: string;
  query: string;
  excludeStoryId?: string;
}) {
  const [hits, setHits] = useState<SimilarStoryHit[]>([]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!projectId || trimmed.length < 12) {
      setHits([]);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/search/semantic", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            query: trimmed.slice(0, 500),
            projectId,
            entityTypes: ["story"],
            limit: 4,
          }),
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { results?: SimilarStoryHit[] };
        const filtered = (Array.isArray(data.results) ? data.results : []).filter(
          (item) =>
            item.similarity >= MIN_SIMILARITY &&
            item.entityId !== excludeStoryId,
        );
        // Deduplicate multiple chunks of the same story keeping highest similarity
        const byStory = new Map<string, SimilarStoryHit>();
        for (const item of filtered) {
          const prev = byStory.get(item.entityId);
          if (!prev || item.similarity > prev.similarity) {
            byStory.set(item.entityId, item);
          }
        }
        setHits([...byStory.values()].slice(0, 3));
      } catch {
        // Non-blocking suggestion only
      }
    }, 450);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [projectId, query, excludeStoryId]);

  if (hits.length === 0) return null;

  return (
    <div className="rounded-xl border border-amber-300/70 bg-amber-50 p-3 text-xs text-amber-900">
      <div className="mb-1.5 flex items-center gap-1.5 font-semibold">
        <AlertTriangle size={14} className="shrink-0 text-amber-600" />
        <span>Similar existing stories found</span>
      </div>
      <ul className="space-y-1">
        {hits.map((hit) => {
          const pct = Math.round(hit.similarity * 100);
          const href = hit.projectId
            ? `/project/${encodeURIComponent(hit.projectId)}/stories/${encodeURIComponent(hit.entityId)}`
            : null;
          const label = extractTitle(hit.content);
          return (
            <li key={hit.entityId} className="flex items-center justify-between gap-2">
              {href ? (
                <Link
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-w-0 items-center gap-1 truncate font-medium text-amber-900 underline decoration-amber-400 underline-offset-2 hover:text-amber-700"
                >
                  <span className="truncate">{label}</span>
                  <ExternalLink size={11} className="shrink-0" />
                </Link>
              ) : (
                <span className="truncate font-medium">{label}</span>
              )}
              <span className="shrink-0 rounded bg-amber-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                {pct}%
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
