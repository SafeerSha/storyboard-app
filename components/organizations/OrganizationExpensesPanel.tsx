"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarClock,
  Download,
  Eye,
  Globe,
  HardDrive,
  Laptop,
  Loader2,
  Megaphone,
  Paperclip,
  Pencil,
  Plane,
  Plus,
  ReceiptText,
  Scale,
  Server,
  Sparkles,
  Trash2,
  Upload,
  Wallet,
  Building2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Select, type SelectOption } from "@/components/ui/Select";
import {
  AttachmentPreviewModal,
  type PreviewableAttachment,
} from "@/components/attachments/AttachmentPreviewModal";
import { toast } from "@/lib/toast";

export type ExpenseCategory =
  | "domain"
  | "vps"
  | "hosting"
  | "saas"
  | "travel"
  | "hardware"
  | "marketing"
  | "office"
  | "legal"
  | "other";

export type ExpenseCurrency = "INR" | "USD" | "EUR" | "GBP" | "AED";
export type ExpenseBillingCycle = "one_time" | "monthly" | "yearly";
export type ExpenseReimbursementStatus = "company" | "pending" | "reimbursed";

interface ExpenseItem {
  id: string;
  organizationId: string;
  title: string;
  category: ExpenseCategory;
  amount: string;
  currency: ExpenseCurrency;
  expenseDate: string;
  vendor: string | null;
  billingCycle: ExpenseBillingCycle;
  renewalDate: string | null;
  projectId: string | null;
  projectName: string | null;
  paidByUserId: string | null;
  paidByName: string | null;
  reimbursementStatus: ExpenseReimbursementStatus;
  notes: string | null;
  createdById: string | null;
  createdByName: string | null;
  receipt?: {
    fileName: string;
    mimeType: string;
    fileSize: number;
    downloadUrl: string;
  } | null;
  canEdit: boolean;
  canSettle: boolean;
}

interface CurrencyTotal {
  currency: string;
  amount: string;
}

interface UpcomingRenewal {
  id: string;
  title: string;
  category: ExpenseCategory;
  renewalDate: string;
  daysUntil: number;
  amount: string;
  currency: string;
}

interface ExpensesSummary {
  totalsByCurrency: CurrencyTotal[];
  thisMonthByCurrency: CurrencyTotal[];
  pendingReimbursementByCurrency: CurrencyTotal[];
  byCategory: Array<{ category: string; currency: string; amount: string; count: number }>;
  upcomingRenewals: UpcomingRenewal[];
}

export interface ExpenseMemberOption {
  userId: string;
  name: string;
}

export interface ExpenseProjectOption {
  id: string;
  name: string;
}

interface OrganizationExpensesPanelProps {
  orgId: string;
  members: ExpenseMemberOption[];
  projects: ExpenseProjectOption[];
  canManageAll: boolean;
  currentRole: string | null;
}

const CATEGORY_META: Record<
  ExpenseCategory,
  { label: string; icon: React.ComponentType<{ size?: number; className?: string }> }
> = {
  domain: { label: "Domain", icon: Globe },
  vps: { label: "VPS", icon: Server },
  hosting: { label: "Hosting", icon: HardDrive },
  saas: { label: "SaaS", icon: Sparkles },
  travel: { label: "Travel", icon: Plane },
  hardware: { label: "Hardware", icon: Laptop },
  marketing: { label: "Marketing", icon: Megaphone },
  office: { label: "Office", icon: Building2 },
  legal: { label: "Legal", icon: Scale },
  other: { label: "Other", icon: ReceiptText },
};

const CURRENCIES: Array<{ code: ExpenseCurrency; symbol: string; label: string }> = [
  { code: "INR", symbol: "₹", label: "INR (₹)" },
  { code: "USD", symbol: "$", label: "USD ($)" },
  { code: "EUR", symbol: "€", label: "EUR (€)" },
  { code: "GBP", symbol: "£", label: "GBP (£)" },
  { code: "AED", symbol: "AED ", label: "AED" },
];

const CURRENCY_SYMBOL: Record<string, string> = {
  INR: "₹",
  USD: "$",
  EUR: "€",
  GBP: "£",
  AED: "AED ",
};

function formatMoney(amount: string | number, currency: string): string {
  const num = Number(amount);
  const symbol = CURRENCY_SYMBOL[currency] ?? "";
  const formatted = Number.isFinite(num)
    ? num.toLocaleString(currency === "INR" ? "en-IN" : "en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    : "0.00";
  return symbol ? `${symbol}${formatted}` : `${formatted} ${currency}`;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function daysUntilDate(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return null;
  const targetUtc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Math.round((targetUtc - todayUtc) / (24 * 60 * 60 * 1000));
}

function formatUsdInrEstimate(amount: string | number, rate: number | null): string | null {
  if (!rate || !Number.isFinite(rate) || rate <= 0) return null;
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return null;
  return `≈ ${formatMoney(num * rate, "INR")}`;
}

function CurrencyStack({
  totals,
  usdInrRate,
}: {
  totals: CurrencyTotal[];
  usdInrRate: number | null;
}) {
  if (!totals.length) {
    return <span className="text-zinc-500 font-medium">—</span>;
  }
  return (
    <div className="space-y-0.5">
      {totals.map((t) => {
        const inrEq =
          t.currency === "USD" ? formatUsdInrEstimate(t.amount, usdInrRate) : null;
        return (
          <div key={t.currency} className="flex flex-wrap items-baseline gap-x-1.5">
            <span>{formatMoney(t.amount, t.currency)}</span>
            {inrEq && (
              <span className="text-[10px] font-medium text-zinc-400">
                ({inrEq})
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

interface ExpenseFormState {
  title: string;
  category: ExpenseCategory;
  amount: string;
  currency: ExpenseCurrency;
  expenseDate: string;
  vendor: string;
  billingCycle: ExpenseBillingCycle;
  renewalDate: string;
  projectId: string;
  paidByUserId: string;
  reimbursementStatus: ExpenseReimbursementStatus;
  notes: string;
}

const EMPTY_FORM: ExpenseFormState = {
  title: "",
  category: "domain",
  amount: "",
  currency: "INR",
  expenseDate: getTodayIso(),
  vendor: "",
  billingCycle: "one_time",
  renewalDate: "",
  projectId: "",
  paidByUserId: "",
  reimbursementStatus: "company",
  notes: "",
};

export function OrganizationExpensesPanel({
  orgId,
  members,
  projects,
  canManageAll,
  currentRole,
}: OrganizationExpensesPanelProps) {
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [summary, setSummary] = useState<ExpensesSummary>({
    totalsByCurrency: [],
    thisMonthByCurrency: [],
    pendingReimbursementByCurrency: [],
    byCategory: [],
    upcomingRenewals: [],
  });
  const [loading, setLoading] = useState(true);
  const [canCreate, setCanCreate] = useState(currentRole !== "viewer");
  const [canManage, setCanManage] = useState(canManageAll);
  const [usdInrRate, setUsdInrRate] = useState<number | null>(null);
  const [usdInrByDate, setUsdInrByDate] = useState<
    Record<string, { rate: number; effectiveDate: string | null; isHistorical: boolean }>
  >({});
  const fetchedFxDatesRef = useRef<Set<string>>(new Set());

  // Filters
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [cycleFilter, setCycleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [paidByFilter, setPaidByFilter] = useState("");

  // Add / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseItem | null>(null);
  const [form, setForm] = useState<ExpenseFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // Import Gmail .eml via AI + Receipt attachment
  const emlInputRef = useRef<HTMLInputElement>(null);
  const receiptInputRef = useRef<HTMLInputElement>(null);
  const tileFileInputRef = useRef<HTMLInputElement>(null);
  const tileUploadTargetRef = useRef<string | null>(null);
  const [tileUploadingId, setTileUploadingId] = useState<string | null>(null);
  const [pendingReceiptFile, setPendingReceiptFile] = useState<File | null>(null);
  const [removingReceipt, setRemovingReceipt] = useState(false);
  const [parsingEml, setParsingEml] = useState(false);
  const [emlMeta, setEmlMeta] = useState<{
    subject: string | null;
    from: string | null;
    attachmentUsed: string | null;
    warnings: string[];
  } | null>(null);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<ExpenseItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [settlingId, setSettlingId] = useState<string | null>(null);
  const [previewAttachment, setPreviewAttachment] =
    useState<PreviewableAttachment | null>(null);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    params.set("limit", "100");
    if (search.trim()) params.set("q", search.trim());
    if (categoryFilter) params.set("category", categoryFilter);
    if (cycleFilter) params.set("billingCycle", cycleFilter);
    if (statusFilter) params.set("reimbursementStatus", statusFilter);
    if (paidByFilter) params.set("paidByUserId", paidByFilter);
    return params.toString();
  }, [search, categoryFilter, cycleFilter, statusFilter, paidByFilter]);

  const fetchExpenses = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/organizations/${encodeURIComponent(orgId)}/expenses?${queryString}`,
        { headers: { "x-skip-loader": "1" } },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || data.error || "Failed to load expenses");
      }
      setExpenses(Array.isArray(data.expenses) ? data.expenses : []);
      if (data.summary) setSummary(data.summary);
      if (data.permissions) {
        setCanCreate(Boolean(data.permissions.canCreate));
        setCanManage(Boolean(data.permissions.canManageAll));
      }
    } catch (err) {
      toast.error(
        "Unable to load expenses",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setLoading(false);
    }
  }, [orgId, queryString]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchExpenses();
    }, search.trim() ? 220 : 0);
    return () => clearTimeout(timer);
  }, [fetchExpenses, search]);

  useEffect(() => {
    let active = true;
    fetch(`/api/organizations/${encodeURIComponent(orgId)}/expenses/fx-rate`, {
      headers: { "x-skip-loader": "1" },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        const rate = Number(data?.rate);
        if (Number.isFinite(rate) && rate > 0) {
          setUsdInrRate(rate);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [orgId]);

  const fetchFxForDate = useCallback(
    (dateStr: string | null | undefined) => {
      if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
      if (fetchedFxDatesRef.current.has(dateStr)) return;
      fetchedFxDatesRef.current.add(dateStr);
      fetch(
        `/api/organizations/${encodeURIComponent(orgId)}/expenses/fx-rate?date=${encodeURIComponent(dateStr)}`,
        { headers: { "x-skip-loader": "1" } },
      )
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          const rate = Number(data?.rate);
          if (!Number.isFinite(rate) || rate <= 0) return;
          setUsdInrByDate((prev) => ({
            ...prev,
            [dateStr]: {
              rate,
              effectiveDate:
                typeof data?.effectiveDate === "string" ? data.effectiveDate : null,
              isHistorical: Boolean(data?.isHistorical),
            },
          }));
        })
        .catch(() => {
          fetchedFxDatesRef.current.delete(dateStr);
        });
    },
    [orgId],
  );

  useEffect(() => {
    for (const item of expenses) {
      if (item.currency === "USD" && item.expenseDate) {
        fetchFxForDate(item.expenseDate);
      }
    }
  }, [expenses, fetchFxForDate]);

  useEffect(() => {
    if (modalOpen && form.currency === "USD" && form.expenseDate) {
      fetchFxForDate(form.expenseDate);
    }
  }, [modalOpen, form.currency, form.expenseDate, fetchFxForDate]);

  const openCreateModal = () => {
    setEditingExpense(null);
    setEmlMeta(null);
    setPendingReceiptFile(null);
    setForm({ ...EMPTY_FORM, expenseDate: getTodayIso() });
    setModalOpen(true);
  };

  const openEditModal = (item: ExpenseItem) => {
    setEditingExpense(item);
    setEmlMeta(null);
    setPendingReceiptFile(null);
    setForm({
      title: item.title,
      category: item.category,
      amount: item.amount,
      currency: item.currency,
      expenseDate: item.expenseDate,
      vendor: item.vendor ?? "",
      billingCycle: item.billingCycle,
      renewalDate: item.renewalDate ?? "",
      projectId: item.projectId ?? "",
      paidByUserId: item.paidByUserId ?? "",
      reimbursementStatus: item.reimbursementStatus,
      notes: item.notes ?? "",
    });
    setModalOpen(true);
  };

  const handleEmlSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("File must be 5 MB or smaller");
      return;
    }

    setParsingEml(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(
        `/api/organizations/${encodeURIComponent(orgId)}/expenses/parse-file`,
        {
          method: "POST",
          body: fd,
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = Array.isArray(data.message)
          ? data.message.join(", ")
          : data.message || data.error || "Failed to process file";
        throw new Error(msg);
      }

      const d = data.draft ?? {};
      setEditingExpense(null);
      setForm({
        title: String(d.title ?? ""),
        category: (d.category as ExpenseCategory) || "other",
        amount: String(d.amount ?? ""),
        currency: (d.currency as ExpenseCurrency) || "INR",
        expenseDate: String(d.expenseDate || getTodayIso()),
        vendor: String(d.vendor ?? ""),
        billingCycle: (d.billingCycle as ExpenseBillingCycle) || "one_time",
        renewalDate: String(d.renewalDate ?? ""),
        projectId: "",
        paidByUserId: "",
        reimbursementStatus: (d.reimbursementStatus as ExpenseReimbursementStatus) || "company",
        notes: String(d.notes ?? ""),
      });
      setEmlMeta({
        subject: data.meta?.subject ?? file.name,
        from: data.meta?.from ?? null,
        attachmentUsed: data.meta?.attachmentUsed ?? null,
        warnings: Array.isArray(data.warnings) ? data.warnings : [],
      });
      setPendingReceiptFile(file);
      setModalOpen(true);
      toast.success("File processed — review details and save");
    } catch (err) {
      toast.error(
        "Unable to process file",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setParsingEml(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(form.amount);
    if (!form.title.trim()) {
      toast.error("Please enter an expense title");
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast.error("Please enter a valid positive amount");
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        title: form.title.trim(),
        category: form.category,
        amount: numericAmount,
        currency: form.currency,
        expenseDate: form.expenseDate,
        vendor: form.vendor.trim() || null,
        billingCycle: form.billingCycle,
        renewalDate:
          form.billingCycle === "one_time" ? null : form.renewalDate || null,
        projectId: form.projectId || null,
        reimbursementStatus: form.reimbursementStatus,
        notes: form.notes.trim() || null,
      };
      if (form.paidByUserId) {
        payload.paidByUserId = form.paidByUserId;
      } else if (editingExpense) {
        payload.paidByUserId = null;
      }

      const url = editingExpense
        ? `/api/organizations/${encodeURIComponent(orgId)}/expenses/${encodeURIComponent(editingExpense.id)}`
        : `/api/organizations/${encodeURIComponent(orgId)}/expenses`;

      const res = await fetch(url, {
        method: editingExpense ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = Array.isArray(data.message)
          ? data.message.join(", ")
          : data.message || data.error || "Failed to save expense";
        throw new Error(msg);
      }

      const savedId = data?.expense?.id ?? editingExpense?.id;
      let receiptFailed = false;
      if (pendingReceiptFile && savedId) {
        const rfd = new FormData();
        rfd.append("file", pendingReceiptFile);
        const rRes = await fetch(
          `/api/organizations/${encodeURIComponent(orgId)}/expenses/${encodeURIComponent(savedId)}/receipt`,
          { method: "POST", body: rfd },
        );
        if (!rRes.ok) {
          receiptFailed = true;
        }
      }

      if (receiptFailed) {
        toast.warning(
          editingExpense ? "Expense updated, but receipt upload failed" : "Expense added, but receipt upload failed",
        );
      } else {
        toast.success(editingExpense ? "Expense updated" : "Expense added");
      }
      setPendingReceiptFile(null);
      setModalOpen(false);
      await fetchExpenses();
    } catch (err) {
      toast.error(
        "Could not save expense",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTileFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetExpenseId = tileUploadTargetRef.current;
    e.target.value = "";
    tileUploadTargetRef.current = null;
    if (!file || !targetExpenseId) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("File must be 5 MB or smaller");
      return;
    }

    setTileUploadingId(targetExpenseId);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(
        `/api/organizations/${encodeURIComponent(orgId)}/expenses/${encodeURIComponent(targetExpenseId)}/receipt`,
        { method: "POST", body: fd },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = Array.isArray(data.message)
          ? data.message.join(", ")
          : data.message || data.error || "Failed to upload receipt";
        throw new Error(msg);
      }
      toast.success("Receipt uploaded");
      await fetchExpenses();
    } catch (err) {
      toast.error(
        "Could not upload receipt",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setTileUploadingId(null);
    }
  };

  const handleRemoveExistingReceipt = async () => {
    if (!editingExpense) return;
    setRemovingReceipt(true);
    try {
      const res = await fetch(
        `/api/organizations/${encodeURIComponent(orgId)}/expenses/${encodeURIComponent(editingExpense.id)}/receipt`,
        { method: "DELETE" },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || data.error || "Failed to remove receipt");
      }
      setEditingExpense(data.expense ?? { ...editingExpense, receipt: null });
      toast.success("Receipt removed");
      await fetchExpenses();
    } catch (err) {
      toast.error(
        "Could not remove receipt",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setRemovingReceipt(false);
    }
  };

  const handleSettle = async (item: ExpenseItem) => {
    setSettlingId(item.id);
    try {
      const res = await fetch(
        `/api/organizations/${encodeURIComponent(orgId)}/expenses/${encodeURIComponent(item.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reimbursementStatus: "reimbursed" }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || data.error || "Failed to update status");
      }
      toast.success(`Marked "${item.title}" as reimbursed`);
      await fetchExpenses();
    } catch (err) {
      toast.error(
        "Could not update status",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setSettlingId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/organizations/${encodeURIComponent(orgId)}/expenses/${encodeURIComponent(deleteTarget.id)}`,
        { method: "DELETE" },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || data.error || "Failed to delete expense");
      }
      toast.success("Expense deleted");
      setDeleteTarget(null);
      await fetchExpenses();
    } catch (err) {
      toast.error(
        "Could not delete expense",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setDeleting(false);
    }
  };

  const currentMonthName = new Date().toLocaleString("en-US", { month: "short" });
  const nextRenewal = summary.upcomingRenewals[0] ?? null;

  const categoryOptions = useMemo<SelectOption[]>(
    () =>
      (Object.keys(CATEGORY_META) as ExpenseCategory[]).map((cat) => {
        const Icon = CATEGORY_META[cat].icon;
        return {
          value: cat,
          label: CATEGORY_META[cat].label,
          icon: <Icon size={13} className="text-[#FB923C]" />,
        };
      }),
    [],
  );
  const categoryFilterOptions = useMemo<SelectOption[]>(
    () => [{ value: "", label: "All Categories" }, ...categoryOptions],
    [categoryOptions],
  );
  const cycleOptions = useMemo<SelectOption[]>(
    () => [
      { value: "one_time", label: "One-time" },
      { value: "monthly", label: "Monthly" },
      { value: "yearly", label: "Yearly" },
    ],
    [],
  );
  const cycleFilterOptions = useMemo<SelectOption[]>(
    () => [{ value: "", label: "Any Cycle" }, ...cycleOptions],
    [cycleOptions],
  );
  const statusFilterOptions = useMemo<SelectOption[]>(
    () => [
      { value: "", label: "Any Status" },
      { value: "company", label: "Company" },
      { value: "pending", label: "Pending" },
      { value: "reimbursed", label: "Reimbursed" },
    ],
    [],
  );
  const paymentStatusOptions = useMemo<SelectOption[]>(
    () => [
      { value: "company", label: "Company Card / Account" },
      { value: "pending", label: "Needs Reimbursement" },
      ...(canManage ? [{ value: "reimbursed", label: "Reimbursed" }] : []),
    ],
    [canManage],
  );
  const paidByFilterOptions = useMemo<SelectOption[]>(
    () => [
      { value: "", label: "Paid by: Anyone" },
      ...members.map((m) => ({ value: m.userId, label: m.name })),
    ],
    [members],
  );
  const paidByFormOptions = useMemo<SelectOption[]>(
    () => [
      { value: "", label: "Myself (default)" },
      ...members.map((m) => ({ value: m.userId, label: m.name })),
    ],
    [members],
  );
  const currencyOptions = useMemo<SelectOption[]>(
    () => CURRENCIES.map((c) => ({ value: c.code, label: c.label })),
    [],
  );
  const projectOptions = useMemo<SelectOption[]>(
    () => [
      { value: "", label: "General company expense" },
      ...projects.map((p) => ({ value: p.id, label: p.name })),
    ],
    [projects],
  );

  return (
    <div className="space-y-5 min-w-0 w-full">
      {/* Header action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-zinc-400">
            Track shared company costs — domains, VPS, hosting, SaaS, travel &amp; more.
          </p>
        </div>
        {canCreate && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={emlInputRef}
              type="file"
              onChange={(e) => void handleEmlSelected(e)}
              className="hidden"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              isLoading={parsingEml}
              leftIcon={<Sparkles size={14} />}
              onClick={() => emlInputRef.current?.click()}
            >
              Import File
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              leftIcon={<Plus size={14} />}
              onClick={openCreateModal}
            >
              Add Expense
            </Button>
          </div>
        )}
      </div>

      {/* KPI Summary Strip (Currency-Safe) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 min-w-0">
        <div className="min-w-0 rounded-xl border border-[#26211D] bg-[#080706] p-3.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-zinc-400">
            <span>This Month ({currentMonthName})</span>
            <Wallet size={13} className="text-zinc-500" />
          </div>
          <div className="mt-1.5 text-sm font-bold tabular-nums text-zinc-100">
            <CurrencyStack totals={summary.thisMonthByCurrency} usdInrRate={usdInrRate} />
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-[#26211D] bg-[#080706] p-3.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-zinc-400">
            <span>Total Logged</span>
            <ReceiptText size={13} className="text-zinc-500" />
          </div>
          <div className="mt-1.5 text-sm font-bold tabular-nums text-zinc-100">
            <CurrencyStack totals={summary.totalsByCurrency} usdInrRate={usdInrRate} />
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-[#26211D] bg-[#080706] p-3.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-zinc-400">
            <span>Renewals (Next 30d)</span>
            <CalendarClock size={13} className="text-amber-400" />
          </div>
          <div className="mt-1.5 text-sm font-bold tabular-nums text-amber-400">
            {summary.upcomingRenewals.length} due
          </div>
          <div className="mt-0.5 truncate text-[11px] text-zinc-500">
            {nextRenewal
              ? `Next: ${nextRenewal.title} (${nextRenewal.daysUntil === 0 ? "today" : `${nextRenewal.daysUntil}d`})`
              : "No upcoming renewals"}
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-[#26211D] bg-[#080706] p-3.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-zinc-400">
            <span>Pending Reimbursement</span>
            <Wallet size={13} className="text-[#FB923C]" />
          </div>
          <div className="mt-1.5 text-sm font-bold tabular-nums text-[#FB923C]">
            <CurrencyStack
              totals={summary.pendingReimbursementByCurrency}
              usdInrRate={usdInrRate}
            />
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search title or vendor..."
          className="h-9 flex-1 min-w-[180px] rounded-xl border border-[#26211D] bg-[#080706] px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#F97316] focus:outline-none"
        />
        <Select
          options={categoryFilterOptions}
          value={categoryFilter}
          onChange={setCategoryFilter}
          ariaLabel="Filter by category"
          size="md"
          fullWidth
          className="sm:w-[160px]"
        />
        <Select
          options={cycleFilterOptions}
          value={cycleFilter}
          onChange={setCycleFilter}
          ariaLabel="Filter by billing cycle"
          size="md"
          fullWidth
          className="sm:w-[135px]"
        />
        <Select
          options={statusFilterOptions}
          value={statusFilter}
          onChange={setStatusFilter}
          ariaLabel="Filter by payment status"
          size="md"
          fullWidth
          className="sm:w-[140px]"
        />
        <Select
          options={paidByFilterOptions}
          value={paidByFilter}
          onChange={setPaidByFilter}
          ariaLabel="Filter by member who paid"
          size="md"
          fullWidth
          className="sm:w-[170px]"
        />
      </div>

      {/* Shared hidden file input for inline tile receipt add/update */}
      <input
        ref={tileFileInputRef}
        type="file"
        className="hidden"
        onChange={(e) => void handleTileFileSelected(e)}
      />

      {/* Separate Row Tiles */}
      <div className="w-full overflow-x-auto pb-1">
        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-[#26211D] bg-[#080706] py-12 text-xs text-zinc-400">
            <Loader2 size={15} className="animate-spin text-[#F97316]" />
            Loading organization expenses...
          </div>
        ) : expenses.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#26211D] bg-[#080706] px-4 py-12 text-center space-y-2">
            <p className="text-sm font-semibold text-zinc-200">No expenses logged yet</p>
            <p className="text-xs text-zinc-500 max-w-sm mx-auto">
              Log domains, VPS servers, SaaS tools, travel bills, and other company expenses so every member stays aligned.
            </p>
            {canCreate && (
              <div className="pt-2">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus size={14} />}
                  onClick={openCreateModal}
                >
                  Add First Expense
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="min-w-[880px] space-y-1.5 text-xs">
            {/* Column Header Row */}
            <div className="grid grid-cols-[88px_minmax(190px,1.5fr)_92px_138px_90px_92px_96px_64px] items-center gap-2.5 px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              <span>Date</span>
              <span>Expense &amp; Vendor</span>
              <span>Category</span>
              <span>Cycle / Renewal</span>
              <span>Paid By</span>
              <span>Status</span>
              <span className="text-right">Amount</span>
              <span className="text-right">Actions</span>
            </div>

            {/* Individual Expense Tiles */}
            {expenses.map((item) => {
              const cat = CATEGORY_META[item.category] ?? CATEGORY_META.other;
              const CatIcon = cat.icon;
              const dueDays = daysUntilDate(item.renewalDate);
              return (
                <div
                  key={item.id}
                  className="grid grid-cols-[88px_minmax(190px,1.5fr)_92px_138px_90px_92px_96px_64px] items-center gap-2.5 rounded-xl border border-[#26211D] bg-[#080706] px-3.5 py-3 hover:border-[#F97316]/45 hover:bg-[#1A1614]/60 transition"
                >
                  <div className="whitespace-nowrap font-mono text-[11px] tabular-nums text-zinc-400">
                    {item.expenseDate}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-zinc-100">
                      {item.title}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                      <span className="truncate">{item.vendor || "—"}</span>
                      {item.projectName && (
                        <span className="rounded border border-[#26211D] bg-[#12100E] px-1.5 py-0 text-[10px] text-zinc-300">
                          {item.projectName}
                        </span>
                      )}
                      {item.receipt && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewAttachment({
                              name: item.receipt!.fileName,
                              url: item.receipt!.downloadUrl,
                              fileType: item.receipt!.mimeType,
                              fileSize: item.receipt!.fileSize,
                            })
                          }
                          title={`View ${item.receipt.fileName}`}
                          className="inline-flex items-center gap-1 rounded border border-[#F97316]/35 bg-[#F97316]/10 px-1.5 py-0 text-[10px] font-medium text-[#FB923C] hover:bg-[#F97316]/20 transition cursor-pointer"
                        >
                          <Eye size={9} />
                          <span>
                            {/\.eml$/i.test(item.receipt.fileName)
                              ? "Receipt (.eml)"
                              : "Receipt"}
                          </span>
                        </button>
                      )}
                      {item.canEdit && (
                        <button
                          type="button"
                          disabled={tileUploadingId === item.id}
                          onClick={() => {
                            tileUploadTargetRef.current = item.id;
                            tileFileInputRef.current?.click();
                          }}
                          title={
                            item.receipt
                              ? "Replace receipt file (max 5 MB)"
                              : "Upload receipt file (max 5 MB)"
                          }
                          className="inline-flex items-center gap-1 rounded border border-[#26211D] bg-[#12100E] px-1.5 py-0 text-[10px] font-medium text-zinc-300 hover:border-[#F97316]/50 hover:text-[#FB923C] cursor-pointer disabled:opacity-60 transition"
                        >
                          {tileUploadingId === item.id ? (
                            <Loader2 size={9} className="animate-spin" />
                          ) : item.receipt ? (
                            <Upload size={9} />
                          ) : (
                            <Paperclip size={9} />
                          )}
                          <span>
                            {tileUploadingId === item.id
                              ? "Uploading..."
                              : item.receipt
                                ? "Update file"
                                : "Add file"}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="whitespace-nowrap">
                    <span className="inline-flex items-center gap-1 rounded-md border border-[#26211D] bg-[#12100E] px-2 py-0.5 text-[11px] font-medium text-zinc-200">
                      <CatIcon size={11} className="text-[#FB923C]" />
                      {cat.label}
                    </span>
                  </div>
                  <div className="whitespace-nowrap">
                    {item.billingCycle === "one_time" ? (
                      <span className="text-zinc-500">One-time</span>
                    ) : (
                      <div className="space-y-0.5">
                        <div className="capitalize font-medium text-zinc-200">
                          {item.billingCycle}
                        </div>
                        {item.renewalDate && (
                          <div
                            className={`text-[10px] tabular-nums ${
                              dueDays !== null && dueDays <= 7
                                ? "text-rose-400 font-semibold"
                                : dueDays !== null && dueDays <= 30
                                  ? "text-amber-400 font-semibold"
                                  : "text-zinc-500"
                            }`}
                          >
                            Renews {item.renewalDate}
                            {dueDays !== null && dueDays >= 0 && dueDays <= 30
                              ? ` (${dueDays === 0 ? "today" : `${dueDays}d`})`
                              : ""}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="truncate whitespace-nowrap text-zinc-300">
                    {item.paidByName || "—"}
                  </div>
                  <div className="whitespace-nowrap">
                    {item.reimbursementStatus === "pending" ? (
                      item.canSettle ? (
                        <button
                          type="button"
                          disabled={settlingId === item.id}
                          onClick={() => void handleSettle(item)}
                          title="Click to mark reimbursed"
                          className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/25 cursor-pointer disabled:opacity-60"
                        >
                          {settlingId === item.id && (
                            <Loader2 size={10} className="animate-spin" />
                          )}
                          Pending
                        </button>
                      ) : (
                        <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                          Pending
                        </span>
                      )
                    ) : item.reimbursementStatus === "reimbursed" ? (
                      <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                        Reimbursed
                      </span>
                    ) : (
                      <span className="rounded-full border border-[#26211D] bg-[#12100E] px-2 py-0.5 text-[10px] font-medium text-zinc-400">
                        Company
                      </span>
                    )}
                  </div>
                  <div className="text-right whitespace-nowrap tabular-nums">
                    {(() => {
                      const dateFx =
                        item.currency === "USD"
                          ? usdInrByDate[item.expenseDate]
                          : undefined;
                      const rowRate = dateFx?.rate ?? usdInrRate;
                      const inrEst =
                        item.currency === "USD"
                          ? formatUsdInrEstimate(item.amount, rowRate)
                          : null;
                      return (
                        <>
                          <div className="font-bold text-zinc-100">
                            {formatMoney(item.amount, item.currency)}
                          </div>
                          {inrEst && (
                            <div
                              title={
                                dateFx?.effectiveDate && rowRate
                                  ? `1 USD = ₹${rowRate.toFixed(2)} (rate date: ${dateFx.effectiveDate})`
                                  : rowRate
                                    ? `1 USD = ₹${rowRate.toFixed(2)}`
                                    : undefined
                              }
                              className="text-[10px] font-medium text-zinc-400"
                            >
                              {inrEst}
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                  <div className="text-right whitespace-nowrap">
                    {item.canEdit ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          aria-label={`Edit ${item.title}`}
                          className="rounded-lg border border-[#26211D] bg-[#12100E] p-1.5 text-zinc-400 hover:text-zinc-100 hover:border-[#F97316]/60 cursor-pointer"
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          aria-label={`Delete ${item.title}`}
                          className="rounded-lg border border-[#26211D] bg-[#12100E] p-1.5 text-zinc-400 hover:text-rose-400 hover:border-rose-500/50 cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    ) : (
                      <span className="text-[10px] text-zinc-600">—</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Expense Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editingExpense ? "Edit Expense" : "Add Company Expense"}
      >
        <form onSubmit={handleSave} className="space-y-3.5 text-xs">
          {emlMeta && (
            <div className="rounded-xl border border-[#F97316]/35 bg-[#F97316]/10 p-3 space-y-1 text-[11px]">
              <div className="font-semibold text-[#FB923C] flex items-center gap-1.5">
                <Sparkles size={12} />
                <span>Pre-filled from file (AI) — review before saving</span>
              </div>
              {emlMeta.subject && (
                <div className="truncate text-zinc-300">
                  Source: {emlMeta.subject}
                </div>
              )}
              {emlMeta.attachmentUsed && (
                <div className="text-zinc-400">
                  Read attachment: {emlMeta.attachmentUsed}
                </div>
              )}
              {emlMeta.warnings.map((w, i) => (
                <div key={i} className="text-amber-300">
                  • {w}
                </div>
              ))}
            </div>
          )}
          <div>
            <label className="mb-1 block font-medium text-zinc-400">Title *</label>
            <input
              type="text"
              required
              maxLength={160}
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="e.g. reqly.app domain renewal"
              className="h-9 w-full rounded-xl border border-[#26211D] bg-[#080706] px-3 text-zinc-100 placeholder:text-zinc-500 focus:border-[#F97316] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="mb-1 block font-medium text-zinc-400">Category *</label>
              <Select
                options={categoryOptions}
                value={form.category}
                onChange={(val) =>
                  setForm((p) => ({ ...p, category: val as ExpenseCategory }))
                }
                ariaLabel="Expense category"
                size="sm"
                fullWidth
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-zinc-400">Amount *</label>
              <input
                type="number"
                required
                step="0.01"
                min="0.01"
                max="999999999.99"
                value={form.amount}
                onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
                placeholder="1450.00"
                className="h-9 w-full rounded-xl border border-[#26211D] bg-[#080706] px-3 tabular-nums text-zinc-100 placeholder:text-zinc-500 focus:border-[#F97316] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-zinc-400">Currency *</label>
              <Select
                options={currencyOptions}
                value={form.currency}
                onChange={(val) =>
                  setForm((p) => ({ ...p, currency: val as ExpenseCurrency }))
                }
                ariaLabel="Expense currency"
                size="sm"
                fullWidth
              />
            </div>
          </div>

          {form.currency === "USD" &&
            (() => {
              const dateFx = usdInrByDate[form.expenseDate];
              const activeRate = dateFx?.rate ?? usdInrRate;
              const inrEst = formatUsdInrEstimate(form.amount, activeRate);
              if (!inrEst || !activeRate) return null;
              const rateLabel = dateFx?.isHistorical
                ? `INR on ${dateFx.effectiveDate ?? form.expenseDate}`
                : "Live INR";
              return (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-1.5 text-[11px] text-emerald-300 tabular-nums">
                  <span>
                    {rateLabel}: <strong>{inrEst}</strong>
                  </span>
                  <span className="text-emerald-300/75">
                    1 USD = ₹{activeRate.toFixed(2)}
                    {dateFx?.isHistorical &&
                    dateFx.effectiveDate &&
                    dateFx.effectiveDate !== form.expenseDate
                      ? ` (${dateFx.effectiveDate})`
                      : ""}
                  </span>
                </div>
              );
            })()}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-medium text-zinc-400">Vendor</label>
              <input
                type="text"
                maxLength={120}
                value={form.vendor}
                onChange={(e) => setForm((p) => ({ ...p, vendor: e.target.value }))}
                placeholder="e.g. Cloudflare, Hetzner, IndiGo"
                className="h-9 w-full rounded-xl border border-[#26211D] bg-[#080706] px-3 text-zinc-100 placeholder:text-zinc-500 focus:border-[#F97316] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-zinc-400">Expense Date *</label>
              <input
                type="date"
                required
                value={form.expenseDate}
                onChange={(e) => setForm((p) => ({ ...p, expenseDate: e.target.value }))}
                className="h-9 w-full rounded-xl border border-[#26211D] bg-[#080706] px-3 text-zinc-100 focus:border-[#F97316] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-medium text-zinc-400">Billing Cycle</label>
              <Select
                options={cycleOptions}
                value={form.billingCycle}
                onChange={(val) =>
                  setForm((p) => ({
                    ...p,
                    billingCycle: val as ExpenseBillingCycle,
                  }))
                }
                ariaLabel="Billing cycle"
                size="sm"
                fullWidth
              />
            </div>
            {form.billingCycle !== "one_time" && (
              <div>
                <label className="mb-1 block font-medium text-zinc-400">
                  Next Renewal Date
                </label>
                <input
                  type="date"
                  value={form.renewalDate}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, renewalDate: e.target.value }))
                  }
                  className="h-9 w-full rounded-xl border border-[#26211D] bg-[#080706] px-3 text-zinc-100 focus:border-[#F97316] focus:outline-none"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-medium text-zinc-400">Paid By</label>
              <Select
                options={paidByFormOptions}
                value={form.paidByUserId}
                onChange={(val) => setForm((p) => ({ ...p, paidByUserId: val }))}
                ariaLabel="Paid by member"
                size="sm"
                fullWidth
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-zinc-400">
                Payment Status
              </label>
              <Select
                options={paymentStatusOptions}
                value={form.reimbursementStatus}
                onChange={(val) =>
                  setForm((p) => ({
                    ...p,
                    reimbursementStatus: val as ExpenseReimbursementStatus,
                  }))
                }
                ariaLabel="Payment status"
                size="sm"
                fullWidth
              />
            </div>
          </div>

          {projects.length > 0 && (
            <div>
              <label className="mb-1 block font-medium text-zinc-400">
                Linked Project (optional)
              </label>
              <Select
                options={projectOptions}
                value={form.projectId}
                onChange={(val) => setForm((p) => ({ ...p, projectId: val }))}
                ariaLabel="Linked project"
                size="sm"
                fullWidth
              />
            </div>
          )}

          <div>
            <label className="mb-1 block font-medium text-zinc-400">Notes</label>
            <textarea
              rows={2}
              maxLength={2000}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Optional invoice number or context..."
              className="w-full rounded-xl border border-[#26211D] bg-[#080706] p-2.5 text-zinc-100 placeholder:text-zinc-500 focus:border-[#F97316] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="font-medium text-zinc-400">
                Receipt / Invoice (any file, max 5 MB)
              </label>
              <input
                ref={receiptInputRef}
                type="file"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  if (f.size > 5 * 1024 * 1024) {
                    toast.error("Receipt must be 5 MB or smaller");
                    return;
                  }
                  setPendingReceiptFile(f);
                }}
              />
              <button
                type="button"
                onClick={() => receiptInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-[#26211D] bg-[#080706] px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:border-[#F97316]/60 cursor-pointer"
              >
                <Paperclip size={11} />
                <span>{pendingReceiptFile || editingExpense?.receipt ? "Replace file" : "Attach file"}</span>
              </button>
            </div>

            {pendingReceiptFile ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#F97316]/35 bg-[#F97316]/10 px-2.5 py-1.5 text-[11px] text-zinc-200">
                <span className="truncate flex items-center gap-1.5">
                  <Paperclip size={11} className="shrink-0 text-[#FB923C]" />
                  <span className="truncate">{pendingReceiptFile.name}</span>
                  <span className="text-zinc-400 shrink-0">
                    ({(pendingReceiptFile.size / 1024).toFixed(1)} KB · will attach on save)
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setPendingReceiptFile(null)}
                  aria-label="Remove pending receipt"
                  className="text-zinc-400 hover:text-zinc-100 cursor-pointer"
                >
                  <X size={12} />
                </button>
              </div>
            ) : editingExpense?.receipt ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#26211D] bg-[#080706] px-2.5 py-1.5 text-[11px] text-zinc-200">
                <button
                  type="button"
                  onClick={() =>
                    setPreviewAttachment({
                      name: editingExpense.receipt!.fileName,
                      url: editingExpense.receipt!.downloadUrl,
                      fileType: editingExpense.receipt!.mimeType,
                      fileSize: editingExpense.receipt!.fileSize,
                    })
                  }
                  className="truncate flex items-center gap-1.5 text-[#FB923C] hover:underline cursor-pointer"
                  title="View receipt in app"
                >
                  <Eye size={11} className="shrink-0" />
                  <span className="truncate">{editingExpense.receipt.fileName}</span>
                </button>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={editingExpense.receipt.downloadUrl}
                    download={editingExpense.receipt.fileName}
                    rel="noopener noreferrer"
                    className="text-zinc-400 hover:text-zinc-100"
                    title="Download receipt"
                  >
                    <Download size={12} />
                  </a>
                  <button
                    type="button"
                    disabled={removingReceipt}
                    onClick={() => void handleRemoveExistingReceipt()}
                    className="text-rose-400 hover:text-rose-300 cursor-pointer disabled:opacity-50"
                  >
                    {removingReceipt ? "Removing..." : "Remove"}
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          <div className="flex justify-end gap-2 border-t border-[#26211D] pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={saving}>
              {editingExpense ? "Save Changes" : "Save Expense"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Delete Expense"
      >
        <div className="space-y-4 text-xs">
          <p className="text-zinc-300">
            Delete{" "}
            <strong className="text-zinc-100">{deleteTarget?.title}</strong> (
            {deleteTarget
              ? formatMoney(deleteTarget.amount, deleteTarget.currency)
              : ""}
            )? This cannot be undone.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              isLoading={deleting}
              onClick={() => void handleDelete()}
            >
              Delete
            </Button>
          </div>
        </div>
      </Modal>

      <AttachmentPreviewModal
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />
    </div>
  );
}
