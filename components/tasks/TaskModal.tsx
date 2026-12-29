"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Sparkles,
  Layers,
  Bot,
  Check,
  CheckSquare,
  Square,
  Calendar,
  Bell,
  Wand2,
  ChevronDown,
  ChevronUp,
  Loader2,
  AlertCircle,
  Clock,
  User,
  ArrowRight,
  Monitor,
  Server,
  FlaskConical,
  X,
  Search,
  Plus,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { toast } from "@/lib/toast";
import { normalizeAssigneesResponse, normalizeStoryOptionsResponse } from "@/lib/normalize";
import type {
  Task,
  TaskStatus,
  TaskPriority,
  TaskCategory,
  TaskAssigneeOption,
} from "@/lib/types/task";
import { getTaskCategoryBadge } from "@/lib/types/task";

interface ProjectOption {
  id: string;
  name: string;
}

interface StoryOption {
  id: string;
  title: string;
  status?: string;
}

interface BreakdownTaskItem {
  title: string;
  description: string;
  priority: TaskPriority;
  category?: TaskCategory | null;
  due_date: string;
  assignee_id: string | null;
  assignee?: { id: string; name: string; role?: string; type: string } | null;
  selected?: boolean;
}

interface TaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (task: Task) => void;
  onBatchSaved?: (tasks: Task[]) => void;
  task?: Task | null; // If editing
  defaultProjectId?: string;
  defaultStoryId?: string;
  defaultStatus?: TaskStatus;
  defaultAssignees?: TaskAssigneeOption[];
  projects?: ProjectOption[];
}

export function TaskModal({
  isOpen,
  onClose,
  onSaved,
  onBatchSaved,
  task,
  defaultProjectId,
  defaultStoryId,
  defaultStatus = "todo",
  defaultAssignees,
  projects = [],
}: TaskModalProps) {
  const isEditing = Boolean(task?.id);

  const [projectId, setProjectId] = useState<string>(
    task?.project_id || defaultProjectId || (projects[0]?.id ?? "")
  );
  const [storyId, setStoryId] = useState<string>(task?.story_id || defaultStoryId || "");
  const [title, setTitle] = useState<string>(task?.title || "");
  const [description, setDescription] = useState<string>(task?.description || "");
  const [status, setStatus] = useState<TaskStatus>(task?.status || defaultStatus);
  const [priority, setPriority] = useState<TaskPriority>(task?.priority || "medium");
  const [category, setCategory] = useState<TaskCategory | null>(task?.category || null);
  const [dueDate, setDueDate] = useState<string>(task?.due_date || "");

  // Multi-assignees state
  const [selectedAssignees, setSelectedAssignees] = useState<TaskAssigneeOption[]>([]);
  const [isAssigneeDropdownOpen, setIsAssigneeDropdownOpen] = useState(false);
  const [assigneeSearch, setAssigneeSearch] = useState("");
  const assigneeDropdownRef = useRef<HTMLDivElement>(null);

  // Dynamic project data
  const [assigneeOptions, setAssigneeOptions] = useState<TaskAssigneeOption[]>([]);
  const [storyOptions, setStoryOptions] = useState<StoryOption[]>([]);
  const [loadingAssignees, setLoadingAssignees] = useState(false);
  const [loadingStories, setLoadingStories] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // AI facility state
  const [aiPrompt, setAiPrompt] = useState<string>("");
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiMode, setAiMode] = useState<"single" | "breakdown" | "polish_desc" | null>(null);
  const [breakdownTasks, setBreakdownTasks] = useState<BreakdownTaskItem[]>([]);
  const [batchSubmitting, setBatchSubmitting] = useState<boolean>(false);
  const [aiHighlight, setAiHighlight] = useState<boolean>(false);
  const [showAiPanel, setShowAiPanel] = useState<boolean>(false);

  // Sync state when task or default props change
  useEffect(() => {
    if (task) {
      setProjectId(task.project_id);
      setStoryId(task.story_id || "");
      setTitle(task.title);
      setDescription(task.description || "");
      setStatus(task.status);
      setPriority(task.priority);
      setCategory(task.category || null);
      setDueDate(task.due_date || "");

      // Resolve initial assignees
      if (Array.isArray(task.assignees) && task.assignees.length > 0) {
        setSelectedAssignees(task.assignees as TaskAssigneeOption[]);
      } else if (task.assignee_id) {
        setSelectedAssignees([
          {
            id: task.assignee_id,
            name: task.assignee_name || "Assignee",
            type: task.assignee_type || "freelancer",
            email: task.assignee_email || null,
          },
        ]);
      } else {
        setSelectedAssignees([]);
      }

      setBreakdownTasks([]);
      setAiPrompt("");
    } else {
      setProjectId(defaultProjectId || (projects[0]?.id ?? ""));
      setStoryId(defaultStoryId || "");
      setTitle("");
      setDescription("");
      setStatus(defaultStatus);
      setPriority("medium");
      setCategory(null);
      setDueDate("");
      setSelectedAssignees(defaultAssignees ?? []);
      setBreakdownTasks([]);
      setAiPrompt("");
    }
  }, [task, defaultProjectId, defaultStoryId, defaultStatus, defaultAssignees, isOpen]);

  // Fetch assignees and stories when projectId changes
  useEffect(() => {
    if (!projectId) return;

    // Fetch assignees (members + clients)
    setLoadingAssignees(true);
    fetch(`/api/projects/${projectId}/assignees`)
      .then((res) => res.json())
      .then((data) => {
        setAssigneeOptions(normalizeAssigneesResponse(data));
      })
      .catch((err) => {
        console.error("Failed to load assignees:", err);
      })
      .finally(() => setLoadingAssignees(false));

    // Fetch stories for linking
    setLoadingStories(true);
    fetch(`/api/projects/${projectId}/stories/options`)
      .then((res) => res.json())
      .then((data) => {
        setStoryOptions(normalizeStoryOptionsResponse(data));
      })
      .catch((err) => {
        console.error("Failed to load stories:", err);
      })
      .finally(() => setLoadingStories(false));
  }, [projectId]);

  // Close assignee dropdown on outside click or mobile touch
  useEffect(() => {
    function handleClickOutside(event: MouseEvent | TouchEvent) {
      if (
        assigneeDropdownRef.current &&
        !assigneeDropdownRef.current.contains(event.target as Node)
      ) {
        setIsAssigneeDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside, { passive: true });
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, []);

  // Multi-Assignee handlers
  const toggleAssignee = (opt: TaskAssigneeOption) => {
    setSelectedAssignees((prev) => {
      const exists = prev.some((a) => a.id === opt.id);
      if (exists) {
        return prev.filter((a) => a.id !== opt.id);
      } else {
        return [...prev, opt];
      }
    });
  };

  const removeAssignee = (id: string) => {
    setSelectedAssignees((prev) => prev.filter((a) => a.id !== id));
  };

  const selectAllTeam = () => {
    const teamMembers = assigneeOptions.filter((a) => a.type === "team_user" || a.type === "freelancer");
    setSelectedAssignees((prev) => {
      const existingIds = new Set(prev.map((p) => p.id));
      const newlyAdded = teamMembers.filter((m) => !existingIds.has(m.id));
      return [...prev, ...newlyAdded];
    });
  };

  const clearAllAssignees = () => {
    setSelectedAssignees([]);
  };

  // Trigger AI Auto-fill for single task
  const handleAiGenerateSingle = async (customPrompt?: string) => {
    if (!projectId) {
      toast.error("Please select a project first");
      return;
    }

    setAiLoading(true);
    setAiMode("single");

    try {
      const promptToUse = customPrompt || aiPrompt || title;

      const res = await fetch("/api/tasks/ai-suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          storyId: storyId || undefined,
          prompt: promptToUse,
          category: category || undefined,
          mode: "single",
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate task with AI");
      }

      const hasContent = Boolean(
        (typeof data.title === "string" && data.title.trim()) ||
          (typeof data.description === "string" && data.description.trim())
      );
      if (!hasContent) {
        throw new Error("AI returned no task details. Please try again.");
      }

      if (data.title) setTitle(data.title);
      if (data.description) setDescription(data.description);
      if (data.priority) setPriority(data.priority);
      if (data.category) setCategory(data.category);
      if (data.due_date) setDueDate(data.due_date);
      if (data.suggestedStoryId && !storyId) setStoryId(data.suggestedStoryId);

      // Auto-assign if match found and not already assigned
      if (data.suggestedAssigneeId) {
        const match = assigneeOptions.find((a) => a.id === data.suggestedAssigneeId);
        if (match) {
          setSelectedAssignees((prev) => {
            if (prev.some((a) => a.id === match.id)) return prev;
            return [...prev, match];
          });
        }
      }

      setAiHighlight(true);
      setTimeout(() => setAiHighlight(false), 2200);

      toast.success("✨ Task details auto-filled by AI! Review and tweak if needed.");
    } catch (err: any) {
      toast.error(err.message || "Failed to auto-fill task");
    } finally {
      setAiLoading(false);
      setAiMode(null);
    }
  };

  // Trigger AI Story Breakdown into Subtasks
  const handleAiBreakdown = async () => {
    if (!projectId) {
      toast.error("Please select a project first");
      return;
    }

    setAiLoading(true);
    setAiMode("breakdown");

    try {
      const res = await fetch("/api/tasks/ai-suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          storyId: storyId || undefined,
          prompt: aiPrompt || "Breakdown into modular subtasks",
          category: category || undefined,
          mode: "breakdown",
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to breakdown story");
      }

      const tasks: BreakdownTaskItem[] = (data.tasks || []).map((t: any) => ({
        ...t,
        selected: true,
      }));

      if (tasks.length === 0) {
        toast.info("No subtasks generated. Try with a more specific prompt.");
      } else {
        setBreakdownTasks(tasks);
        toast.success(`⚡ Generated ${tasks.length} subtasks! You can create all at once below.`);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to breakdown story");
    } finally {
      setAiLoading(false);
      setAiMode(null);
    }
  };

  // Polish existing description into a checklist
  const handleAiPolishDescription = async () => {
    if (!description.trim()) {
      toast.error("Please enter a rough description to polish");
      return;
    }
    if (!projectId) {
      toast.error("Please select a project first");
      return;
    }

    setAiLoading(true);
    setAiMode("polish_desc");

    try {
      const res = await fetch("/api/tasks/ai-suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          storyId: storyId || undefined,
          title,
          prompt: description,
          mode: "polish_desc",
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to polish description");
      }

      if (data.description) {
        setDescription(data.description);
        setAiHighlight(true);
        setTimeout(() => setAiHighlight(false), 2000);
        toast.success("✨ Description enhanced into an action checklist!");
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to format description");
    } finally {
      setAiLoading(false);
      setAiMode(null);
    }
  };

  // Toggle subtask selection in breakdown
  const toggleSubtaskSelected = (index: number) => {
    setBreakdownTasks((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, selected: !item.selected } : item))
    );
  };

  // Create all selected subtasks from breakdown
  const handleCreateBatchTasks = async () => {
    const selected = breakdownTasks.filter((t) => t.selected);
    if (selected.length === 0) {
      toast.error("Please select at least one task to create");
      return;
    }

    setBatchSubmitting(true);
    try {
      const payloadTasks = selected.map((t) => {
        const matched = assigneeOptions.find((a) => a.id === t.assignee_id);
        const taskAssignees = matched ? [matched] : t.assignee ? [t.assignee] : [];

        return {
          story_id: storyId || null,
          title: t.title,
          description: t.description,
          status: "todo" as TaskStatus,
          priority: t.priority,
          category: t.category || category || null,
          due_date: t.due_date || null,
          assignee_id: t.assignee_id || null,
          assignee_type: matched?.type || null,
          assignee_name: matched?.name || t.assignee?.name || null,
          assignee_email: matched?.email || null,
          assignees: taskAssignees,
        };
      });

      const res = await fetch("/api/tasks/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project_id: projectId,
          story_id: storyId || null,
          tasks: payloadTasks,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to create batch tasks");
      }

      const created: Task[] = data.tasks || [];
      toast.success(`⚡ Successfully created ${created.length} tasks!`);

      if (onBatchSaved) {
        onBatchSaved(created);
      } else if (created.length > 0) {
        created.forEach((t) => onSaved(t));
      }

      onClose();
    } catch (err: any) {
      toast.error(err.message || "Failed to create subtasks");
    } finally {
      setBatchSubmitting(false);
    }
  };

  // Submit single task form
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("Please enter a task title");
      return;
    }
    if (!projectId) {
      toast.error("Please select a project");
      return;
    }

    setSubmitting(true);
    try {
      const primary = selectedAssignees[0] || null;

      const payload = isEditing
        ? {
            title: title.trim(),
            description: description.trim(),
            status,
            priority,
            ...(category ? { category } : {}),
            dueDate: dueDate || null,
            assignees: selectedAssignees,
          }
        : {
            projectId,
            ...(storyId ? { storyId } : {}),
            title: title.trim(),
            description: description.trim(),
            status,
            priority,
            ...(category ? { category } : {}),
            ...(dueDate ? { dueDate } : {}),
            ...(primary?.id ? { assigneeId: primary.id } : {}),
            ...(primary?.type ? { assigneeType: primary.type } : {}),
            ...(primary?.name ? { assigneeName: primary.name } : {}),
            ...(primary?.email ? { assigneeEmail: primary.email } : {}),
            assignees: selectedAssignees,
          };

      const url = isEditing ? `/api/tasks/${task!.id}` : "/api/tasks";
      const method = isEditing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        const msg = Array.isArray(data?.message)
          ? data.message.join(", ")
          : data?.message || data?.error || "Failed to save task";
        throw new Error(msg);
      }

      toast.success(
        isEditing
          ? "Task updated successfully"
          : selectedAssignees.length > 0
          ? `Task created & ${selectedAssignees.length} member(s) notified!`
          : "Task created successfully"
      );
      onSaved(data.task ?? data);
      onClose();
    } catch (err: any) {
      toast.error(err.message || "An error occurred");
    } finally {
      setSubmitting(false);
    }
  };

  const selectedStory = storyOptions.find((s) => s.id === storyId);

  // Filter assignees in search
  const filteredAssignees = assigneeOptions.filter((a) => {
    if (!assigneeSearch.trim()) return true;
    const q = assigneeSearch.toLowerCase();
    return (
      a.name.toLowerCase().includes(q) ||
      a.role?.toLowerCase().includes(q) ||
      a.email?.toLowerCase().includes(q)
    );
  });

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "Edit Task" : "Create New Task"}
      maxWidth="lg"
    >
      <div className="space-y-3">
        {/* ========================================================= */}
        {/* MANUAL FORM (Pre-filled / editable by the user)           */}
        {/* ========================================================= */}
        <form onSubmit={handleSubmit} className="space-y-3">
          {/* Task Title */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-[#0F172A] uppercase tracking-wider">
                Task Title <span className="text-rose-500">*</span>
              </label>

              {title.trim() && !isEditing && (
                <button
                  type="button"
                  onClick={() => handleAiGenerateSingle(title)}
                  disabled={aiLoading}
                  className="text-[11px] font-semibold text-[#C2410C] hover:text-[#6b5327] flex items-center gap-1"
                  title="Auto-fill description, priority & assignees based on this title"
                >
                  <Sparkles size={11} />
                  Auto-Complete from Title
                </button>
              )}
            </div>

            <div
              className={`rounded-xl transition-all ${
                aiHighlight ? "ring-2 ring-[#F97316] bg-amber-50/20" : ""
              }`}
            >
              <textarea
                rows={title.length > 60 ? 2 : 1}
                value={title}
                onChange={(e) => setTitle(e.target.value.replace(/\r?\n/g, " "))}
                placeholder="e.g. Implement client review dashboard component"
                required
                autoFocus
                className="min-h-[40px] w-full rounded-xl border border-[rgba(15,23,42,0.12)] bg-white px-3.5 py-2 text-sm leading-snug text-[#0F172A] focus:border-[#F97316] focus:outline-none focus:ring-2 focus:ring-[#F97316]/20 resize-none"
              />
            </div>
          </div>

          {/* Merged Row: Project + Linked Story */}
          <div className={`grid grid-cols-1 ${projects.length > 1 && !defaultProjectId ? "sm:grid-cols-2" : ""} gap-3`}>
            {projects.length > 1 && !defaultProjectId && (
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] uppercase tracking-wider mb-1.5">
                  Project <span className="text-rose-500">*</span>
                </label>
                <SearchableSelect
                  value={projectId}
                  onChange={(val) => {
                    setProjectId(val);
                    setStoryId("");
                    setBreakdownTasks([]);
                    setSelectedAssignees([]);
                  }}
                  disabled={isEditing}
                  searchable
                  ariaLabel="Select project"
                  searchPlaceholder="Search projects..."
                  menuWidthClass="w-full min-w-[220px]"
                  className="w-full"
                triggerClassName="flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-[#26211D] bg-[#080706] px-3.5 text-sm text-zinc-100 transition hover:border-[#F97316]/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/20 cursor-pointer"
                  options={projects.map((p) => ({ value: p.id, label: p.name }))}
                />
              </div>
            )}

            {/* Story Link Selector (compact chip when pre-linked from a story card) */}
            {defaultStoryId && storyId === defaultStoryId && !isEditing ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#26211D] bg-[#0E0C0A] px-3 py-2 text-xs">
                <span className="truncate text-zinc-400">
                  Story:{" "}
                  <strong className="text-zinc-200">
                    {selectedStory?.title || "Linked story"}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setStoryId("")}
                  className="shrink-0 text-[11px] font-medium text-[#FB923C] hover:underline cursor-pointer"
                >
                  Unlink
                </button>
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-[#0F172A] uppercase tracking-wider">
                    Linked Story (Optional)
                  </label>
                  {storyId && (
                    <button
                      type="button"
                      onClick={() => setStoryId("")}
                      className="text-[11px] text-[#C2410C] hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <SearchableSelect
                  value={storyId}
                  onChange={setStoryId}
                  searchable
                  ariaLabel="Select linked story"
                  placeholder="No Story (Standalone)"
                  searchPlaceholder={loadingStories ? "Loading stories..." : "Search stories..."}
                  menuWidthClass="w-full min-w-[240px]"
                  className="w-full"
                  triggerClassName="flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-[#26211D] bg-[#080706] px-3.5 text-sm text-zinc-100 transition hover:border-[#F97316]/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/20 cursor-pointer"
                  options={[
                    { value: "", label: "No Story (Standalone)" },
                    ...storyOptions.map((s) => ({ value: s.id, label: s.title })),
                  ]}
                />
              </div>
            )}
          </div>

          {/* ========================================================= */}
          {/* 👥 ASSIGNEE & STATUS (edit mode only)                     */}
          {/* ========================================================= */}
          {isEditing && (() => {
            const seenIds = new Set<string>();
            const seenNames = new Set<string>();
            const dedupedOptions = assigneeOptions.filter((opt) => {
              const id = String(opt.id);
              const nameKey = (opt.name || "").toLowerCase().trim();
              if (seenIds.has(id) || (nameKey && seenNames.has(nameKey))) return false;
              seenIds.add(id);
              if (nameKey) seenNames.add(nameKey);
              return true;
            });
            const currentPrimary = selectedAssignees[0] || null;
            const matchedOpt = currentPrimary
              ? dedupedOptions.find(
                  (a) =>
                    a.id === currentPrimary.id ||
                    (currentPrimary.email &&
                      a.email &&
                      a.email.toLowerCase().trim() ===
                        currentPrimary.email.toLowerCase().trim()) ||
                    (currentPrimary.name &&
                      a.name &&
                      a.name.toLowerCase().trim() ===
                        currentPrimary.name.toLowerCase().trim())
                )
              : undefined;
            const selectedValue = matchedOpt?.id || currentPrimary?.id || "";
            const selectOptions = [
              { value: "", label: "Unassigned" },
              ...dedupedOptions.map((a) => ({
                value: a.id,
                label: a.name,
              })),
              ...(!matchedOpt && currentPrimary?.id && currentPrimary?.name
                ? [{ value: currentPrimary.id, label: currentPrimary.name }]
                : []),
            ];

            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] uppercase tracking-wider mb-1.5">
                    Assign To
                  </label>
                  <SearchableSelect
                    value={selectedValue}
                    onChange={(val) => {
                      if (!val) {
                        setSelectedAssignees([]);
                        return;
                      }
                      const found = dedupedOptions.find((a) => a.id === val);
                      if (found) {
                        setSelectedAssignees([found]);
                      } else if (currentPrimary && currentPrimary.id === val) {
                        setSelectedAssignees([currentPrimary]);
                      }
                    }}
                    disabled={loadingAssignees}
                    placeholder={loadingAssignees ? "Loading members..." : "Unassigned"}
                    searchPlaceholder="Search members..."
                    ariaLabel="Assign task to"
                    size="md"
                    fullWidth
                    options={selectOptions}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] uppercase tracking-wider mb-1.5">
                    Status
                  </label>
                  <SearchableSelect
                    value={status}
                    onChange={(val) => setStatus(val as TaskStatus)}
                    searchable
                    ariaLabel="Select task status"
                    searchPlaceholder="Search status..."
                    menuWidthClass="w-full min-w-[180px]"
                    className="w-full"
                    triggerClassName="flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-[#26211D] bg-[#080706] px-3.5 text-sm text-zinc-100 transition hover:border-[#F97316]/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/20 cursor-pointer"
                    options={[
                      { value: "todo", label: "To Do" },
                      { value: "in_progress", label: "In Progress" },
                      { value: "blocked", label: "Blocked" },
                      { value: "done", label: "Done" },
                    ]}
                  />
                </div>
              </div>
            );
          })()}

          {/* Description */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-[#0F172A] uppercase tracking-wider">
                Description / Instructions
              </label>
              {description.trim() && (
                <button
                  type="button"
                  onClick={handleAiPolishDescription}
                  disabled={aiLoading}
                  className="text-[11px] font-semibold text-[#C2410C] hover:text-[#6b5327] flex items-center gap-1"
                  title="Format into markdown checklist with acceptance criteria"
                >
                  <Wand2 size={11} />
                  Turn into Checklist
                </button>
              )}
            </div>

            <div
              className={`rounded-xl transition-all ${
                aiHighlight ? "ring-2 ring-[#F97316] bg-amber-50/20" : ""
              }`}
            >
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="Add relevant context, acceptance points, or checklist instructions..."
                className="w-full rounded-xl border border-[rgba(15,23,42,0.12)] bg-white p-3 text-sm text-[#0F172A] focus:border-[#F97316] focus:outline-none focus:ring-2 focus:ring-[#F97316]/20 resize-none"
              />
            </div>
          </div>

          {/* Modal Actions */}
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-3 border-t border-[rgba(15,23,42,0.08)]">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={onClose}
              className="w-full sm:w-auto justify-center"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              isLoading={submitting}
              leftIcon={isEditing ? undefined : <Check size={15} />}
              className="w-full sm:w-auto justify-center"
            >
              {isEditing ? "Save Changes" : "Create Task"}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
