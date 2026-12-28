import {
  cleanStoryDescription,
  extractStoryType,
  type Epic,
  type EpicPriority,
  type ProjectNote,
  type Story,
} from "@/lib/types";

export function normalizeEpic(raw: Record<string, any>): Epic {
  return {
    id: String(raw.id),
    project_id: String(raw.project_id ?? raw.projectId ?? ""),
    name: String(raw.name ?? ""),
    description: raw.description ?? null,
    status: raw.status ?? undefined,
    priority: (raw.priority as EpicPriority) ?? undefined,
    sort_order: Number(raw.sort_order ?? raw.sortOrder ?? 0),
    created_by_id: raw.created_by_id ?? raw.createdById ?? null,
    created_at: String(raw.created_at ?? raw.createdAt ?? ""),
    updated_at: String(raw.updated_at ?? raw.updatedAt ?? ""),
  };
}

export function normalizeStory(raw: Record<string, any>): Story {
  const rawType = raw.story_type ?? raw.storyType ?? null;
  const rawDesc = typeof raw.description === "string" ? raw.description : "";
  const reviewers = Array.isArray(raw.reviewers) ? raw.reviewers : [];

  return {
    id: String(raw.id),
    project_id: String(raw.project_id ?? raw.projectId ?? ""),
    epic_id: (raw.epic_id ?? raw.epicId ?? null) as string | null,
    tracking_code: (raw.tracking_code ?? raw.trackingCode ?? null) as string | null,
    story_type: extractStoryType({ story_type: rawType, description: rawDesc }),
    title: String(raw.title ?? ""),
    description: cleanStoryDescription(rawDesc),
    raw_requirement: (raw.raw_requirement ?? raw.rawRequirement ?? null) as string | null,
    acceptance_criteria: Array.isArray(raw.acceptance_criteria ?? raw.acceptanceCriteria)
      ? (raw.acceptance_criteria ?? raw.acceptanceCriteria)
      : [],
    assumptions: Array.isArray(raw.assumptions) ? raw.assumptions : [],
    clarifications: Array.isArray(raw.clarifications) ? raw.clarifications : [],
    status: (raw.status ?? "new") as Story["status"],
    feature_branch: (raw.feature_branch ?? raw.featureBranch ?? null) as string | null,
    pull_request_url: (raw.pull_request_url ?? raw.pullRequestUrl ?? null) as string | null,
    team_review_status: (raw.team_review_status ?? raw.teamReviewStatus ?? null) as Story["team_review_status"],
    team_approved_by_id: (raw.team_approved_by_id ?? raw.teamApprovedById ?? null) as string | null,
    team_approved_by_name: (raw.team_approved_by_name ?? raw.teamApprovedByName ?? null) as string | null,
    team_approved_at: (raw.team_approved_at ?? raw.teamApprovedAt ?? null) as string | null,
    client_review_status: (raw.client_review_status ?? raw.clientReviewStatus ?? null) as Story["client_review_status"],
    client_approved_by_id: (raw.client_approved_by_id ?? raw.clientApprovedById ?? null) as string | null,
    client_approved_by_name: (raw.client_approved_by_name ?? raw.clientApprovedByName ?? null) as string | null,
    client_approved_at: (raw.client_approved_at ?? raw.clientApprovedAt ?? null) as string | null,
    created_by_id: (raw.created_by_id ?? raw.createdById ?? null) as string | null,
    created_at: String(raw.created_at ?? raw.createdAt ?? ""),
    updated_at: String(raw.updated_at ?? raw.updatedAt ?? ""),
    reviewer_ids: Array.isArray(raw.reviewer_ids)
      ? raw.reviewer_ids
      : reviewers.map((r: any) => String(r.teamUserId ?? r.user_id ?? r.id)),
    reviewers,
  };
}

import type { TaskAssigneeOption } from "@/lib/types/task";

export function normalizeAssigneesResponse(data: any): TaskAssigneeOption[] {
  if (Array.isArray(data?.assignees)) return data.assignees;
  const list: TaskAssigneeOption[] = [];
  if (data?.owner?.id) {
    list.push({
      id: String(data.owner.id),
      type: "freelancer",
      name: data.owner.name || data.owner.email || "Owner",
      email: data.owner.email ?? undefined,
    });
  }
  for (const tm of data?.teamMembers || []) {
    if (tm?.id) {
      list.push({
        id: String(tm.id),
        type: "team_user",
        name: tm.name || tm.email || "Member",
        email: tm.email ?? undefined,
      });
    }
  }
  for (const c of data?.clients || []) {
    if (c?.id) {
      list.push({
        id: String(c.id),
        type: "client",
        name: c.name || c.email || "Client",
        email: c.email ?? undefined,
      });
    }
  }
  return list;
}

export function normalizeStoryOptionsResponse(data: any): Array<{ id: string; title: string; status?: string }> {
  return Array.isArray(data) ? data : Array.isArray(data?.stories) ? data.stories : [];
}

export function normalizeNote(raw: Record<string, any>): ProjectNote {
  return {
    id: String(raw.id),
    project_id: String(raw.project_id ?? raw.projectId ?? ""),
    epic_id: (raw.epic_id ?? raw.epicId ?? null) as string | null,
    title: String(raw.title ?? ""),
    content: String(raw.content ?? ""),
    status: (raw.status ?? "draft") as ProjectNote["status"],
    created_by_id: (raw.created_by_id ?? raw.createdById ?? null) as string | null,
    created_by_name: (raw.created_by_name ?? raw.createdByName ?? null) as string | null,
    created_at: String(raw.created_at ?? raw.createdAt ?? ""),
    updated_at: String(raw.updated_at ?? raw.updatedAt ?? ""),
  };
}
