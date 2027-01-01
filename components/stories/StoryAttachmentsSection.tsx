"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Paperclip,
  Upload,
  Download,
  Eye,
  Trash2,
  Loader2,
  FileText,
  FileSpreadsheet,
  Image as ImageIcon,
} from "lucide-react";
import { toast } from "@/lib/toast";
import {
  AttachmentPreviewModal,
  type PreviewableAttachment,
} from "@/components/attachments/AttachmentPreviewModal";

const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

export interface StoryAttachment {
  id: string;
  story_id?: string;
  name: string;
  file_url?: string;
  fileUrl?: string;
  file_type?: string | null;
  fileType?: string | null;
  file_size?: number | null;
  fileSize?: number | null;
  uploaded_by_name?: string | null;
  uploadedByName?: string | null;
  created_at?: string;
}

interface StoryAttachmentsSectionProps {
  storyId: string;
  readOnly?: boolean;
}

function formatFileSize(bytes?: number | null) {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileIcon(fileType?: string | null) {
  if (!fileType) return <FileText size={16} className="text-zinc-500" />;
  if (fileType.startsWith("image/")) {
    return <ImageIcon size={16} className="text-indigo-500" />;
  }
  if (
    fileType.includes("sheet") ||
    fileType.includes("csv") ||
    fileType.includes("excel")
  ) {
    return <FileSpreadsheet size={16} className="text-emerald-500" />;
  }
  return <FileText size={16} className="text-[#C2410C]" />;
}

export function StoryAttachmentsSection({
  storyId,
  readOnly = false,
}: StoryAttachmentsSectionProps) {
  const [attachments, setAttachments] = useState<StoryAttachment[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewAttachment, setPreviewAttachment] =
    useState<PreviewableAttachment | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadAttachments = useCallback(async () => {
    if (!storyId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/stories/${encodeURIComponent(storyId)}/attachments`, {
        headers: { "x-skip-loader": "1" },
      });
      if (!res.ok) return;
      const data = await res.json();
      setAttachments(Array.isArray(data?.attachments) ? data.attachments : []);
    } catch {
      // Non-blocking
    } finally {
      setLoading(false);
    }
  }, [storyId]);

  useEffect(() => {
    loadAttachments();
  }, [loadAttachments]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_ATTACHMENT_BYTES) {
      toast.error("Attachment must be 25 MB or smaller");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`/api/stories/${encodeURIComponent(storyId)}/attachments`, {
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

      const created: StoryAttachment | undefined = data?.attachment ?? (data?.id ? data : undefined);
      if (created) {
        setAttachments((prev) => [created, ...prev]);
      } else {
        await loadAttachments();
      }
      toast.success("File attached to story");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to upload file");
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleDelete = async (attachmentId: string) => {
    try {
      const res = await fetch(
        `/api/stories/${encodeURIComponent(storyId)}/attachments/${encodeURIComponent(attachmentId)}`,
        { method: "DELETE" },
      );
      if (!res.ok) throw new Error("Failed to delete attachment");
      setAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
      toast.success("Attachment deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete attachment");
    }
  };

  return (
    <div className="space-y-2.5 rounded-xl border border-[rgba(15,23,42,0.11)] bg-[#F8F9FB] p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Paperclip size={14} className="text-[#C2410C]" />
          <label className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
            Attachments
          </label>
          <span className="rounded-full bg-[rgba(249,115,22,0.12)] px-2 py-0.2 text-[10px] font-bold text-[#C2410C]">
            {attachments.length}
          </span>
        </div>

        {!readOnly && (
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C2410C] hover:underline disabled:opacity-50 cursor-pointer"
          >
            {uploading ? (
              <>
                <Loader2 size={12} className="animate-spin" /> Uploading...
              </>
            ) : (
              <>
                <Upload size={12} /> Add file
              </>
            )}
          </button>
        )}
      </div>

      {!readOnly && (
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={handleFileUpload}
          disabled={uploading}
        />
      )}

      {loading ? (
        <p className="text-xs text-[#64748B]">Loading attachments...</p>
      ) : attachments.length === 0 ? (
        <div
          onClick={() => {
            if (!readOnly && !uploading) fileInputRef.current?.click();
          }}
          className={`rounded-lg border border-dashed border-[rgba(249,115,22,0.3)] bg-[rgba(249,115,22,0.03)] p-3 text-center ${
            readOnly ? "" : "hover:bg-[rgba(249,115,22,0.06)] cursor-pointer transition-colors"
          }`}
        >
          <p className="text-xs text-[#334155]">
            {readOnly
              ? "No attachments uploaded yet."
              : "Click to upload PDFs, images, documents, or wireframes (up to 25MB)."}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {attachments.map((att) => {
            const url = att.file_url || att.fileUrl || "#";
            const fileType = att.file_type ?? att.fileType;
            const fileSize = att.file_size ?? att.fileSize;
            const uploadedBy = att.uploaded_by_name ?? att.uploadedByName ?? "Member";
            const openPreview = () =>
              setPreviewAttachment({
                name: att.name,
                url,
                fileType,
                fileSize,
                uploadedByName: uploadedBy,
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
                className="flex items-center justify-between gap-2 rounded-lg border border-[rgba(15,23,42,0.08)] bg-white p-2.5 hover:border-[#F97316]/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-7 w-7 rounded-md bg-zinc-100 grid place-items-center shrink-0">
                    {getFileIcon(fileType)}
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-xs font-semibold text-[#0F172A] truncate">
                      {att.name}
                    </span>
                    <span className="text-[10px] text-[#64748B] truncate">
                      {formatFileSize(fileSize)} • {uploadedBy}
                    </span>
                  </div>
                </div>

                <div
                  className="flex items-center gap-1 shrink-0"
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
                    href={url}
                    download={att.name}
                    rel="noopener noreferrer"
                    className="rounded-lg p-1.5 text-[#334155] hover:text-[#C2410C] hover:bg-[rgba(249,115,22,0.08)] transition-colors"
                    title="Download"
                  >
                    <Download size={14} />
                  </a>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => handleDelete(att.id)}
                      className="rounded-lg p-1.5 text-[#334155] hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                      title="Delete Attachment"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <AttachmentPreviewModal
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />
    </div>
  );
}
