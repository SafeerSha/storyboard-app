"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  X,
  Calendar,
  CheckCircle2,
  Clock,
  History,
  MessageSquare,
  Paperclip,
  User,
  Trash2,
  Edit2,
  BookOpen,
  Send,
  Upload,
  Download,
  Eye,
  ExternalLink,
  AlertCircle,
  FileText,
  FileSpreadsheet,
  Image as ImageIcon,
  Check,
  ChevronRight,
  Bell,
  Loader2,
  Play,
  Square,
  Timer,
  PictureInPicture2,
} from "lucide-react";
import {
  formatDurationCompact,
  formatDurationHms,
  useTimeTracker,
} from "@/components/time-tracker/TimeTrackerProvider";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import {
  AttachmentPreviewModal,
  type PreviewableAttachment,
} from "@/components/attachments/AttachmentPreviewModal";
import { HistoryTimeline } from "@/components/audit/HistoryTimeline";
import { toast } from "@/lib/toast";
import { normalizeAssigneesResponse, normalizeStoryOptionsResponse } from "@/lib/normalize";
import type {
  Task,
  TaskNote,
  TaskAttachment,
  TaskStatus,
  TaskPriority,
  TaskAssigneeOption,
} from "@/lib/types/task";
import {
  getTaskStatusLabel,
  getTaskPriorityLabel,
  getTaskCategoryBadge,
} from "@/lib/types/task";

interface TaskDetailDrawerProps {
  taskId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onTaskUpdated: (updatedTask: Task) => void;
  onTaskDeleted: (taskId: string) => void;
  onEditRequest?: (task: Task) => void;
  inline?: boolean;
}

export function TaskDetailDrawer({
  taskId,
  isOpen,
  onClose,
  onTaskUpdated,
  onTaskDeleted,
  onEditRequest,
  inline = false,
}: TaskDetailDrawerProps) {
  const [task, setTask] = useState<Task | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<"notes" | "attachments" | "history">("notes");
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);

  // Notes state
  const [notes, setNotes] = useState<TaskNote[]>([]);
  const [newNoteContent, setNewNoteContent] = useState("");
  const [submittingNote, setSubmittingNote] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteContent, setEditingNoteContent] = useState("");
  const [savingNote, setSavingNote] = useState(false);

  // Attachments state
  const [attachments, setAttachments] = useState<TaskAttachment[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [previewAttachment, setPreviewAttachment] =
    useState<PreviewableAttachment | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Re-assign / Story linking state
  const [assigneeOptions, setAssigneeOptions] = useState<TaskAssigneeOption[]>([]);
  const [storyOptions, setStoryOptions] = useState<Array<{ id: string; title: string }>>([]);

  // Time Tracking state
  const {
    activeTimer,
    elapsedSeconds,
    busy: timerBusy,
    canPopOutPiP,
    startTimer,
    stopTimer,
    popOutPiP,
  } = useTimeTracker();
  const [totalLoggedSeconds, setTotalLoggedSeconds] = useState(0);
  const [loggingManual, setLoggingManual] = useState(false);

  const loadTimeLogs = React.useCallback(async () => {
    if (!taskId) return;
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}/time-logs`, {
        headers: { "x-skip-loader": "1" },
      });
      if (res.ok) {
        const data = await res.json();
        setTotalLoggedSeconds(Number(data?.totalSeconds ?? 0));
      }
    } catch {
      // Non-blocking
    }
  }, [taskId]);

  useEffect(() => {
    if (!isOpen || inline) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [isOpen, inline]);

  useEffect(() => {
    if (isOpen && taskId) {
      loadTimeLogs();
    }
  }, [isOpen, taskId, loadTimeLogs]);

  const handleManualLog = async (seconds: number) => {
    if (!taskId) return;
    setLoggingManual(true);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}/time-logs`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-skip-loader": "1" },
        body: JSON.stringify({ durationSeconds: seconds }),
      });
      if (res.ok) {
        setTotalLoggedSeconds((prev) => prev + seconds);
        toast.success(`Logged ${formatDurationCompact(seconds)}`);
      } else {
        toast.error("Failed to log time");
      }
    } catch {
      toast.error("Failed to log time");
    } finally {
      setLoggingManual(false);
    }
  };
  const [updatingAssignee, setUpdatingAssignee] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const editTitleInputRef = useRef<HTMLInputElement>(null);

  // Fetch task details whenever taskId changes
  useEffect(() => {
    if (!taskId || !isOpen) return;

    setIsEditing(false);
    setLoading(true);
    fetch(`/api/tasks/${taskId}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.task) {
          setTask(data.task);
          setEditTitle(data.task.title || "");
          setEditDescription(data.task.description || "");
          setNotes(data.task.notes || []);
          setAttachments(data.task.attachments || []);

          // Load project assignees and stories for quick updates
          if (data.task.project_id) {
            fetch(`/api/projects/${data.task.project_id}/assignees`)
              .then((r) => r.json())
              .then((aData) => setAssigneeOptions(normalizeAssigneesResponse(aData)))
              .catch(() => {});

            fetch(`/api/projects/${data.task.project_id}/stories/options`)
              .then((r) => r.json())
              .then((sData) => setStoryOptions(normalizeStoryOptionsResponse(sData)))
              .catch(() => {});
          }
        }
      })
      .catch((err) => {
        toast.error("Failed to load task details");
      })
      .finally(() => setLoading(false));
  }, [taskId, isOpen]);

  if (!isOpen || !taskId) return null;

  const canEdit = task ? task.can_edit !== false : false;

  // Status transitions
  const statusSteps: { id: TaskStatus; label: string }[] = [
    { id: "todo", label: "To Do" },
    { id: "in_progress", label: "In Progress" },
    { id: "blocked", label: "Blocked" },
    { id: "done", label: "Done" },
  ];

  const handleStatusChange = async (newStatus: TaskStatus) => {
    if (!task || !canEdit) return;
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setTask((prev) => (prev ? { ...prev, status: newStatus } : null));
      setHistoryRefreshKey((k) => k + 1);
      onTaskUpdated(data.task ?? data);
      toast.success(`Task status moved to ${getTaskStatusLabel(newStatus)}`);
    } catch (err: any) {
      toast.error(err.message || "Failed to update status");
    }
  };

  const handleAssigneeChange = async (newAssigneeId: string) => {
    if (!task || !canEdit) return;
    setUpdatingAssignee(true);
    try {
      const selected = assigneeOptions.find((a) => a.id === newAssigneeId);
      const payload = {
        assignee_id: selected ? selected.id : null,
        assignee_type: selected ? selected.type : null,
        assignee_name: selected ? selected.name : null,
        assignee_email: selected ? selected.email : null,
      };

      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setTask((prev) => (prev ? { ...prev, ...payload } : null));
      setHistoryRefreshKey((k) => k + 1);
      onTaskUpdated(data.task);
      toast.success(
        selected
          ? `Assigned to ${selected.name} & notification sent!`
          : "Task unassigned"
      );
    } catch (err: any) {
      toast.error(err.message || "Failed to update assignee");
    } finally {
      setUpdatingAssignee(false);
    }
  };

  const handleStoryChange = async (newStoryId: string) => {
    if (!task || !canEdit) return;
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ story_id: newStoryId || null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      const linkedStory = storyOptions.find((s) => s.id === newStoryId);
      setTask((prev) =>
        prev
          ? {
              ...prev,
              story_id: newStoryId || null,
              story: linkedStory ? { id: linkedStory.id, title: linkedStory.title } : null,
            }
          : null
      );
      onTaskUpdated(data.task);
      toast.success(newStoryId ? "Linked to story" : "Story unlinked");
    } catch (err: any) {
      toast.error(err.message || "Failed to link story");
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteContent.trim() || !task) return;

    setSubmittingNote(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: newNoteContent.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = Array.isArray(data?.message)
          ? data.message.join(", ")
          : data?.error || data?.message || "Failed to add note";
        throw new Error(msg);
      }

      const createdNote: TaskNote | null =
        data?.note ?? (data?.id ? (data as TaskNote) : null);
      if (createdNote) {
        setNotes((prev) => [...prev, createdNote]);
      }
      setNewNoteContent("");
      setTask((prev) =>
        prev ? { ...prev, notes_count: (prev.notes_count || 0) + 1 } : null
      );
      setHistoryRefreshKey((k) => k + 1);
      toast.success("Note added");
    } catch (err: any) {
      toast.error(err.message || "Failed to add note");
    } finally {
      setSubmittingNote(false);
    }
  };

  const handleStartEditNote = (note: TaskNote) => {
    setEditingNoteId(note.id);
    setEditingNoteContent(note.content || "");
  };

  const handleCancelEditNote = () => {
    setEditingNoteId(null);
    setEditingNoteContent("");
  };

  const handleSaveEditNote = async (noteId: string) => {
    if (!task) return;
    const trimmed = editingNoteContent.trim();
    if (!trimmed) {
      toast.error("Note content cannot be empty");
      return;
    }

    setSavingNote(true);
    try {
      const res = await fetch(
        `/api/tasks/${encodeURIComponent(task.id)}/notes/${encodeURIComponent(noteId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: trimmed }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = Array.isArray(data?.message)
          ? data.message.join(", ")
          : data?.error || data?.message || "Failed to update note";
        throw new Error(msg);
      }

      const updated: TaskNote | null =
        data?.note ?? (data?.id ? (data as TaskNote) : null);
      if (updated) {
        setNotes((prev) =>
          prev.map((n) => (n.id === noteId ? { ...n, ...updated } : n))
        );
      }
      setEditingNoteId(null);
      setEditingNoteContent("");
      setHistoryRefreshKey((k) => k + 1);
      toast.success("Note updated");
    } catch (err: any) {
      toast.error(err.message || "Failed to update note");
    } finally {
      setSavingNote(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !task) return;
    if (file.size > 25 * 1024 * 1024) {
      toast.error("Attachment must be 25 MB or smaller");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setUploadingFile(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`/api/tasks/${task.id}/attachments`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = Array.isArray(data?.message)
          ? data.message.join(", ")
          : data?.error || data?.message || "Failed to upload file";
        throw new Error(msg);
      }

      const created = data?.attachment ?? (data?.id ? data : null);
      if (created) {
        setAttachments((prev) => [created, ...prev]);
      }
      setTask((prev) =>
        prev
          ? { ...prev, attachments_count: (prev.attachments_count || 0) + 1 }
          : null
      );
      toast.success("File attached successfully");
    } catch (err: any) {
      toast.error(err.message || "Failed to upload file");
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleDeleteAttachment = async (attachmentId: string) => {
    if (!task) return;
    try {
      const res = await fetch(
        `/api/tasks/${task.id}/attachments/${attachmentId}`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Failed to delete attachment");

      setAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
      setTask((prev) =>
        prev
          ? {
              ...prev,
              attachments_count: Math.max(0, (prev.attachments_count || 1) - 1),
            }
          : null
      );
      toast.success("Attachment deleted");
    } catch (err: any) {
      toast.error(err.message || "Failed to delete");
    }
  };

  const handleEnterEdit = () => {
    if (!task) return;
    setEditTitle(task.title || "");
    setEditDescription(task.description || "");
    setIsEditing(true);
    setTimeout(() => editTitleInputRef.current?.focus(), 0);
  };

  const handleCancelEdit = () => {
    if (task) {
      setEditTitle(task.title || "");
      setEditDescription(task.description || "");
    }
    setIsEditing(false);
  };

  const handleSaveEdit = async () => {
    if (!task) return;
    const trimmedTitle = editTitle.trim();
    if (!trimmedTitle) {
      toast.error("Task title is required");
      editTitleInputRef.current?.focus();
      return;
    }

    setSavingEdit(true);
    try {
      const payload = {
        title: trimmedTitle,
        description: editDescription.trim(),
      };
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = Array.isArray(data.message)
          ? data.message.join(", ")
          : data.error || data.message || "Failed to update task";
        throw new Error(errMsg);
      }
      const nextTask: Task = data.task ?? { ...task, ...payload };
      setTask((prev) => (prev ? { ...prev, ...nextTask } : nextTask));
      setHistoryRefreshKey((k) => k + 1);
      onTaskUpdated(nextTask);
      setIsEditing(false);
      toast.success("Task updated successfully");
    } catch (err: any) {
      toast.error(err.message || "Failed to update task");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteTask = async () => {
    if (!task) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete task");

      toast.success("Task deleted successfully");
      onTaskDeleted(task.id);
      onClose();
    } catch (err: any) {
      toast.error(err.message || "Failed to delete task");
    } finally {
      setDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  const formatFileSize = (bytes?: number | null) => {
    if (!bytes) return "0 KB";
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const getFileIcon = (fileType?: string | null) => {
    if (!fileType) return <FileText size={18} className="text-zinc-500" />;
    if (fileType.startsWith("image/"))
      return <ImageIcon size={18} className="text-indigo-500" />;
    if (fileType.includes("sheet") || fileType.includes("csv") || fileType.includes("excel"))
      return <FileSpreadsheet size={18} className="text-emerald-500" />;
    return <FileText size={18} className="text-[#C2410C]" />;
  };

  return (
    <>
      {/* Backdrop (overlay mode only) */}
      {!inline && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-md transition-opacity animate-in fade-in-0 duration-200"
          style={{ backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" }}
        />
      )}

      {/* Drawer Container (overlay slide-over or inline panel) */}
      <div
        className={
          inline
            ? "flex w-full flex-col rounded-2xl border border-[#26211D] bg-[#12100E] overflow-hidden"
            : "fixed inset-y-0 right-0 z-50 flex w-full max-w-2xl flex-col bg-white shadow-2xl overscroll-contain animate-in slide-in-from-right duration-250"
        }
      >
        {/* Top Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[rgba(15,23,42,0.08)] px-4 sm:px-5 py-3.5 sm:py-4 bg-[#F8F9FB]">
          <div className="flex flex-col min-w-0 flex-1 pr-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                {task?.project?.name || "Project Task"}
              </span>
              {task?.tracking_code && (
                <button
                  type="button"
                  onClick={() => {
                    const code = `#${task.tracking_code}`;
                    navigator.clipboard?.writeText(code);
                    toast.success(`Copied ${code}`);
                  }}
                  title="Click to copy tracking ID"
                  className="inline-flex items-center font-mono text-[10px] font-semibold text-zinc-300 bg-[#1A1614] px-1.5 py-0.5 rounded border border-[#2C2621] hover:border-[#F97316]/50 hover:text-[#FDBA74] transition tabular-nums cursor-pointer"
                >
                  #{task.tracking_code}
                </button>
              )}
              {task?.created_by_name && (
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  · By {task.created_by_name}
                </span>
              )}
            </div>
            <h2 className="mt-0.5 text-base font-bold text-[#0F172A] break-words leading-snug">
              {loading ? "Loading task..." : task?.title}
            </h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {task && !canEdit && (
              <span
                title="Only the task assignee or creator can edit or start a timer"
                className="mr-1 inline-flex items-center rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400"
              >
                Read-only
              </span>
            )}
            {task && canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => (isEditing ? handleCancelEdit() : handleEnterEdit())}
                  className={`rounded-lg p-2 transition-colors cursor-pointer ${
                    isEditing
                      ? "bg-[#F97316]/15 text-[#FB923C]"
                      : "text-[#334155] hover:bg-zinc-100 hover:text-[#0F172A]"
                  }`}
                  title={isEditing ? "Cancel editing" : "Edit task inline"}
                  aria-label={isEditing ? "Cancel editing" : "Edit task"}
                >
                  <Edit2 size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(true)}
                  className="rounded-lg p-2 text-[#334155] hover:bg-rose-50 hover:text-rose-600 transition-colors"
                  title="Delete Task"
                >
                  <Trash2 size={16} />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-2 text-[#334155] hover:bg-zinc-100 hover:text-[#0F172A] transition-colors"
              aria-label="Close details"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Content Body */}
        {loading ? (
          <div className="flex-1 flex items-center justify-center p-8 text-[#64748B]">
            <Loader2 size={24} className="animate-spin text-[#F97316]" />
          </div>
        ) : task ? (
          <div className={inline ? "px-4 sm:px-6 pt-4 pb-5 space-y-4" : "flex-1 overflow-y-auto px-4 sm:px-6 pt-4 pb-4 space-y-4"}>
            {/* Inline Edit Title Field (shown when editing) */}
            {isEditing && (
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#64748B] mb-1.5">
                  Task Title <span className="text-rose-400">*</span>
                </label>
                <input
                  ref={editTitleInputRef}
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") handleCancelEdit();
                  }}
                  placeholder="Enter task title..."
                  className="h-10 w-full rounded-xl border border-[#F97316]/60 bg-[#080706] px-3.5 text-sm font-semibold text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/25"
                />
              </div>
            )}

            {/* Status Progress Stepper */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#64748B] mb-2">
                Status Lifecycle
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {statusSteps.map((step, idx) => {
                  const isActive = task.status === step.id;
                  const isPast =
                    statusSteps.findIndex((s) => s.id === task.status) >= idx;

                  return (
                    <button
                      key={step.id}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => handleStatusChange(step.id)}
                      className={`flex items-center justify-center px-2 py-2 rounded-xl border text-[11px] font-semibold whitespace-nowrap transition-all ${
                        !canEdit ? "cursor-not-allowed opacity-70" : "cursor-pointer"
                      } ${
                        isActive
                          ? "border-[#F97316] bg-[rgba(249,115,22,0.12)] text-[#C2410C] shadow-xs"
                          : isPast
                          ? "border-emerald-200 bg-emerald-50/60 text-emerald-700"
                          : "border-[rgba(15,23,42,0.08)] bg-white text-[#334155] hover:border-zinc-300"
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        {isPast && !isActive && <Check size={12} className="stroke-[3]" />}
                        {step.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Blocker Reason when status is Blocked */}
            {task.status === "blocked" && (
              <div className="rounded-xl border border-rose-400/35 bg-rose-500/10 p-3 space-y-2">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-rose-300">
                  Blocker Reason (Optional)
                </label>
                <input
                  type="text"
                  defaultValue={task.blocker_reason ?? (task as any).blockerReason ?? ""}
                  placeholder="Why is this task blocked? (e.g. Waiting for API spec)"
                  onBlur={async (e) => {
                    const reason = e.target.value.trim();
                    const res = await fetch(`/api/tasks/${task.id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ blockerReason: reason || null }),
                    });
                    if (res.ok) {
                      const d = await res.json();
                      setTask((prev) => (prev ? { ...prev, blocker_reason: reason || null } : null));
                      onTaskUpdated(d.task ?? d);
                      toast.success("Blocker reason saved");
                    }
                  }}
                  className="h-9 w-full rounded-lg border border-rose-400/30 bg-[#080706] px-3 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-rose-400"
                />
              </div>
            )}

            {/* Quick Meta Controls: Assignee & Story Linking */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl border border-[rgba(15,23,42,0.08)] bg-[#F8F9FB] p-4">
              {/* Assignee Box */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-[#0F172A] uppercase tracking-wider flex items-center gap-1.5">
                    <User size={13} className="text-[#C2410C]" />
                    Assignee
                  </label>
                  {updatingAssignee && (
                    <Loader2 size={12} className="animate-spin text-[#F97316]" />
                  )}
                </div>
                {(() => {
                  const currentPrimary =
                    (Array.isArray(task.assignees) && task.assignees[0]) ||
                    (task.assignee_id || task.assignee_name
                      ? {
                          id: task.assignee_id || "",
                          name: task.assignee_name || "",
                          email: task.assignee_email || null,
                        }
                      : null);
                  const matchedOpt = currentPrimary
                    ? assigneeOptions.find(
                        (a) =>
                          (currentPrimary.id && a.id === currentPrimary.id) ||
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
                  const resolvedValue = matchedOpt?.id || currentPrimary?.id || "";
                  const options = [
                    { value: "", label: "Unassigned" },
                    ...assigneeOptions.map((a) => ({
                      value: a.id,
                      label: a.name,
                    })),
                    ...(!matchedOpt && currentPrimary?.id && currentPrimary?.name
                      ? [{ value: currentPrimary.id, label: currentPrimary.name }]
                      : []),
                  ];
                  return (
                    <SearchableSelect
                      value={resolvedValue}
                      onChange={(val) => handleAssigneeChange(val)}
                      disabled={updatingAssignee || !canEdit}
                      placeholder="Unassigned"
                      searchPlaceholder="Search assignees..."
                      ariaLabel="Task assignee"
                      size="sm"
                      fullWidth
                      options={options}
                    />
                  );
                })()}
              </div>

              {/* Linked Story Box */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-[#0F172A] uppercase tracking-wider flex items-center gap-1.5">
                    <BookOpen size={13} className="text-[#C2410C]" />
                    Linked Story
                  </label>
                  {task.story_id && (
                    <Link
                      href={`/project/${task.project_id}?storyId=${task.story_id}`}
                      className="text-[11px] text-[#C2410C] hover:underline flex items-center gap-0.5"
                    >
                      View Story <ExternalLink size={10} />
                    </Link>
                  )}
                </div>
                <SearchableSelect
                  value={task.story_id || ""}
                  onChange={handleStoryChange}
                  disabled={!canEdit}
                  searchable={true}
                  placeholder="No Story (Standalone Task)"
                  searchPlaceholder="Search stories..."
                  ariaLabel="Linked Story"
                  className="w-full"
                  menuWidthClass="w-full min-w-[280px]"
                  align="right"
                  triggerClassName="group w-full flex items-center justify-between gap-2 rounded-lg border border-[rgba(15,23,42,0.12)] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:border-[#F97316]/60 focus:border-[#F97316] focus:outline-none cursor-pointer"
                  options={[
                    { value: "", label: "No Story (Standalone Task)" },
                    ...Array.from(
                      new Map(storyOptions.map((s) => [s.id, s])).values()
                    ).map((s) => ({
                      value: s.id,
                      label: `Story: ${s.title}`,
                    })),
                  ]}
                />
              </div>
            </div>

            {/* Time Tracker Bar */}
            {(() => {
              const isRunningHere = activeTimer?.taskId === task.id;
              const liveTotal = totalLoggedSeconds + (isRunningHere ? elapsedSeconds : 0);
              return (
                <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#26211D] bg-[#12100E] p-3">
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#F97316]/15 text-[#F97316] border border-[#F97316]/30">
                      <Timer size={15} />
                    </span>
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        Time Consumed
                      </div>
                      <div className="text-sm font-bold text-white tabular-nums">
                        {isRunningHere
                          ? `${formatDurationHms(elapsedSeconds)} (running)`
                          : formatDurationHms(liveTotal)}
                        {isRunningHere && totalLoggedSeconds > 0 && (
                          <span className="ml-2 text-[11px] font-medium text-zinc-400">
                            · Total {formatDurationHms(liveTotal)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {isRunningHere ? (
                      <>
                        {canPopOutPiP && (
                          <button
                            type="button"
                            onClick={popOutPiP}
                            title="Pop out floating timer across screen"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#26211D] bg-[#1A1614] px-2.5 text-xs font-semibold text-zinc-200 hover:border-[#FB923C]/60 cursor-pointer"
                          >
                            <PictureInPicture2 size={13} />
                            <span>Pop out</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={timerBusy}
                          onClick={async () => {
                            await stopTimer();
                            await loadTimeLogs();
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-rose-500/20 border border-rose-400/40 px-3 text-xs font-semibold text-rose-200 hover:bg-rose-500/30 cursor-pointer disabled:opacity-50"
                        >
                          <Square size={11} className="fill-current" />
                          <span>Stop</span>
                        </button>
                      </>
                    ) : canEdit ? (
                      <button
                        type="button"
                        disabled={timerBusy}
                        onClick={() => startTimer(task.id)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#F97316] px-3 text-xs font-semibold text-[#080706] hover:bg-[#FB923C] cursor-pointer disabled:opacity-50"
                      >
                        <Play size={11} className="fill-current" />
                        <span>Start Timer</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })()}

            {isEditing ? (
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#64748B] mb-1.5">
                  Description / Instructions
                </label>
                <textarea
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  rows={4}
                  placeholder="Add relevant context, acceptance points, or checklist instructions..."
                  className="w-full rounded-xl border border-[rgba(15,23,42,0.12)] bg-[#080706] p-3.5 text-xs text-zinc-100 placeholder:text-zinc-500 leading-relaxed outline-none focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/25 resize-y"
                />
              </div>
            ) : (
              task.description && (
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#64748B] mb-1.5">
                    Description
                  </label>
                  <div
                    onClick={canEdit ? handleEnterEdit : undefined}
                    title={canEdit ? "Click to edit description" : undefined}
                    className={`rounded-xl border border-[rgba(15,23,42,0.06)] bg-[#F8F9FB] p-3.5 text-xs text-[#0F172A] leading-relaxed whitespace-pre-wrap transition-colors ${
                      canEdit ? "cursor-text hover:border-[#F97316]/35" : ""
                    }`}
                  >
                    {task.description}
                  </div>
                </div>
              )
            )}

            {/* Tabs Bar: Notes vs Attachments */}
            <div className="border-t border-[rgba(15,23,42,0.08)] pt-4">
              <div className="flex items-center gap-4 border-b border-[rgba(15,23,42,0.08)] mb-4">
                <button
                  type="button"
                  onClick={() => setActiveTab("notes")}
                  className={`pb-2 text-xs font-bold transition-colors relative ${
                    activeTab === "notes"
                      ? "text-[#C2410C]"
                      : "text-[#334155] hover:text-[#0F172A]"
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <MessageSquare size={14} />
                    Notes ({notes.length})
                  </span>
                  {activeTab === "notes" && (
                    <span className="absolute bottom-0 inset-x-0 h-0.5 bg-[#F97316]" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("attachments")}
                  className={`pb-2 text-xs font-bold transition-colors relative ${
                    activeTab === "attachments"
                      ? "text-[#C2410C]"
                      : "text-[#334155] hover:text-[#0F172A]"
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Paperclip size={14} />
                    Attachments ({attachments.length})
                  </span>
                  {activeTab === "attachments" && (
                    <span className="absolute bottom-0 inset-x-0 h-0.5 bg-[#F97316]" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("history")}
                  className={`pb-2 text-xs font-bold transition-colors relative ${
                    activeTab === "history"
                      ? "text-[#C2410C]"
                      : "text-[#334155] hover:text-[#0F172A]"
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <History size={14} />
                    History
                  </span>
                  {activeTab === "history" && (
                    <span className="absolute bottom-0 inset-x-0 h-0.5 bg-[#F97316]" />
                  )}
                </button>
              </div>

              {/* Tab: Notes */}
              {activeTab === "notes" && (
                <div className="space-y-4">
                  {/* Notes Timeline */}
                  <div className="space-y-3">
                    {notes.length > 0 ? (
                      notes.map((note) => {
                        const isEditingNote = editingNoteId === note.id;
                        const updatedAt = (note as TaskNote & { updated_at?: string }).updated_at;
                        const wasEdited =
                          updatedAt &&
                          note.created_at &&
                          new Date(updatedAt).getTime() - new Date(note.created_at).getTime() > 2000;
                        return (
                          <div
                            key={note.id}
                            className="rounded-xl border border-[rgba(15,23,42,0.06)] bg-[#F8F9FB] p-3.5"
                          >
                            <div className="flex items-center justify-between gap-2 mb-1 text-[11px]">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-semibold text-[#0F172A] truncate">
                                  {note.author_name}
                                </span>
                                <span className="rounded bg-zinc-200/70 px-1.5 py-0.2 text-[9px] font-semibold text-zinc-700 capitalize shrink-0">
                                  {note.author_type}
                                </span>
                                {wasEdited && (
                                  <span className="text-[10px] text-[#64748B] italic shrink-0">
                                    (edited)
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-[#64748B]">
                                  {new Date(note.created_at).toLocaleString([], {
                                    month: "short",
                                    day: "numeric",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </span>
                                {!isEditingNote && (
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditNote(note)}
                                    className="rounded p-1 text-[#64748B] hover:text-[#C2410C] hover:bg-[rgba(249,115,22,0.08)] transition-colors cursor-pointer"
                                    title="Edit note"
                                    aria-label="Edit note"
                                  >
                                    <Edit2 size={12} />
                                  </button>
                                )}
                              </div>
                            </div>
                            {isEditingNote ? (
                              <div className="space-y-2 mt-2">
                                <textarea
                                  value={editingNoteContent}
                                  onChange={(e) => setEditingNoteContent(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Escape") handleCancelEditNote();
                                  }}
                                  rows={3}
                                  autoFocus
                                  className="w-full rounded-lg border border-[#F97316]/60 bg-white p-2.5 text-xs text-[#0F172A] focus:border-[#F97316] focus:outline-none focus:ring-2 focus:ring-[#F97316]/20 resize-y"
                                />
                                <div className="flex items-center justify-end gap-2">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={savingNote}
                                    onClick={handleCancelEditNote}
                                  >
                                    Cancel
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="primary"
                                    size="sm"
                                    isLoading={savingNote}
                                    disabled={!editingNoteContent.trim()}
                                    onClick={() => handleSaveEditNote(note.id)}
                                  >
                                    Save
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <p className="text-xs text-[#0F172A] whitespace-pre-wrap leading-relaxed">
                                {note.content}
                              </p>
                            )}
                          </div>
                        );
                      })
                    ) : (
                      <p className="text-xs text-[#64748B] text-center py-6 border border-dashed rounded-xl">
                        No notes yet. Add updates or comments below.
                      </p>
                    )}
                  </div>

                  {/* Add Note Form */}
                  <form onSubmit={handleAddNote} className="space-y-2">
                    <textarea
                      value={newNoteContent}
                      onChange={(e) => setNewNoteContent(e.target.value)}
                      placeholder="Write an internal note or progress update..."
                      rows={2}
                      className="w-full rounded-xl border border-[rgba(15,23,42,0.12)] bg-white p-3 text-sm text-[#0F172A] focus:border-[#F97316] focus:outline-none focus:ring-2 focus:ring-[#F97316]/20 resize-none"
                    />
                    <div className="flex justify-end">
                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        isLoading={submittingNote}
                        leftIcon={<Send size={13} />}
                      >
                        Add Note
                      </Button>
                    </div>
                  </form>
                </div>
              )}

              {/* Tab: Attachments */}
              {activeTab === "attachments" && (
                <div className="space-y-4">
                  {/* Upload Dropzone */}
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="flex flex-col items-center justify-center p-6 rounded-xl border-2 border-dashed border-[rgba(249,115,22,0.3)] bg-[rgba(249,115,22,0.03)] hover:bg-[rgba(249,115,22,0.06)] transition-colors cursor-pointer text-center"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      onChange={handleFileUpload}
                      disabled={uploadingFile}
                    />
                    {uploadingFile ? (
                      <div className="flex items-center gap-2 text-xs text-[#C2410C] font-semibold">
                        <Loader2 size={16} className="animate-spin text-[#F97316]" />
                        Uploading file...
                      </div>
                    ) : (
                      <>
                        <Upload size={20} className="text-[#F97316] mb-1.5" />
                        <span className="text-xs font-bold text-[#0F172A]">
                          Click to upload an attachment
                        </span>
                        <span className="text-[11px] text-[#64748B] mt-0.5">
                          PDFs, images, documents, wireframes (up to 25MB)
                        </span>
                      </>
                    )}
                  </div>

                  {/* Attachments List */}
                  <div className="space-y-2">
                    {attachments.length > 0 ? (
                      attachments.map((att) => {
                        const openPreview = () =>
                          setPreviewAttachment({
                            name: att.name,
                            url: att.file_url,
                            fileType: att.file_type,
                            fileSize: att.file_size,
                            uploadedByName: att.uploaded_by_name,
                          });
                        return (
                          <div
                            key={att.id}
                            onClick={openPreview}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                openPreview();
                              }
                            }}
                            title="Click to view in app"
                            className="flex items-center justify-between p-3 rounded-xl border border-[rgba(15,23,42,0.08)] bg-white hover:border-[#F97316]/40 transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="h-8 w-8 rounded-lg bg-zinc-100 grid place-items-center shrink-0">
                                {getFileIcon(att.file_type)}
                              </div>
                              <div className="flex flex-col min-w-0">
                                <span className="text-xs font-semibold text-[#0F172A] truncate">
                                  {att.name}
                                </span>
                                <span className="text-[10px] text-[#64748B]">
                                  {formatFileSize(att.file_size)} • Uploaded by {att.uploaded_by_name || "Member"}
                                </span>
                              </div>
                            </div>

                            <div
                              className="flex items-center gap-1.5 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={openPreview}
                                className="rounded-lg p-1.5 text-[#334155] hover:text-[#C2410C] hover:bg-[rgba(249,115,22,0.08)] transition-colors cursor-pointer"
                                title="View in app"
                                aria-label="View attachment"
                              >
                                <Eye size={14} />
                              </button>
                              <a
                                href={att.file_url}
                                download={att.name}
                                rel="noopener noreferrer"
                                className="rounded-lg p-1.5 text-[#334155] hover:text-[#C2410C] hover:bg-[rgba(249,115,22,0.08)] transition-colors"
                                title="Download"
                              >
                                <Download size={14} />
                              </a>
                              <button
                                type="button"
                                onClick={() => handleDeleteAttachment(att.id)}
                                className="rounded-lg p-1.5 text-[#334155] hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                title="Delete Attachment"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <p className="text-xs text-[#64748B] text-center py-6 border border-dashed rounded-xl">
                        No attachments uploaded yet.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Tab: History */}
              {activeTab === "history" && (
                <HistoryTimeline
                  entityType="task"
                  entityId={task.id}
                  refreshKey={historyRefreshKey}
                />
              )}
            </div>
          </div>
        ) : null}

        {/* Sticky Inline Edit Footer (matches StoryEditor) */}
        {task && isEditing && (
          <div className="sticky bottom-0 z-20 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 border-t border-[#221E1A] bg-[#0B0A09]/95 px-4 sm:px-6 py-3.5 backdrop-blur-md">
            <Button
              variant="danger"
              size="sm"
              leftIcon={<Trash2 size={14} />}
              onClick={() => setShowDeleteConfirm(true)}
            >
              Delete task
            </Button>
            <div className="flex items-center gap-2 justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={handleCancelEdit}
                disabled={savingEdit}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleSaveEdit}
                isLoading={savingEdit}
                disabled={!editTitle.trim()}
              >
                Save changes
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={handleDeleteTask}
        title="Delete Task"
        description="Are you sure you want to delete this task? All attached notes and files will also be removed. This action cannot be undone."
        confirmLabel="Delete Task"
        variant="danger"
        isLoading={deleting}
      />

      {/* In-App Attachment Preview Modal */}
      <AttachmentPreviewModal
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />
    </>
  );
}
