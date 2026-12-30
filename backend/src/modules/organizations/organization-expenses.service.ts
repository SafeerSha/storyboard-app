import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { OrganizationAccessService } from '../../common/auth/organization-access.service.js';
import { AiService } from '../../common/services/ai.service.js';
import { StorageService } from '../../common/services/storage.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';
import {
  EXPENSE_BILLING_CYCLES,
  EXPENSE_CATEGORIES,
  EXPENSE_CURRENCIES,
  type CreateOrganizationExpenseDto,
  type ExpenseBillingCycle,
  type ExpenseCategory,
  type ExpenseCurrency,
  type ListOrganizationExpensesQueryDto,
  type UpdateOrganizationExpenseDto,
} from './organization-expenses.dto.js';
import { htmlToPlainText, parseEmlBuffer } from './eml-parser.js';

type CurrencyTotal = { currency: string; amount: string };

const RENEWAL_WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const FX_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour for today/latest
const FX_HISTORICAL_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours for past dates
const FX_MAX_CACHE_ENTRIES = 500;
const FX_TIMEOUT_MS = 4000;
const USD_FX_URL = 'https://open.er-api.com/v6/latest/USD';
const FRANKFURTER_BASE_URL = 'https://api.frankfurter.dev/v1';
const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
const LOCAL_RECEIPT_BASE_DIR = path.resolve(process.cwd(), 'uploads', 'org-expenses');

type FxCacheEntry = {
  rate: number;
  effectiveDate: string;
  isHistorical: boolean;
  updatedAt: string;
  fetchedAt: number;
  ttlMs: number;
};

@Injectable()
export class OrganizationExpensesService {
  private usdInrCache = new Map<string, FxCacheEntry>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly orgAccess: OrganizationAccessService,
    @Optional() private readonly ai?: AiService,
    @Optional() private readonly storage?: StorageService,
  ) {}

  private parseStrictIsoDate(raw: string, fieldName: string): Date {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    if (!match) {
      throw new BadRequestException(`${fieldName} must be in YYYY-MM-DD format`);
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (
      dt.getUTCFullYear() !== year ||
      dt.getUTCMonth() !== month - 1 ||
      dt.getUTCDate() !== day
    ) {
      throw new BadRequestException(`${fieldName} is not a valid calendar date`);
    }
    return dt;
  }

  private toDateOnlyString(date: Date | null | undefined): string | null {
    if (!date) return null;
    return date.toISOString().slice(0, 10);
  }

  private toCents(value: Prisma.Decimal | number | string): number {
    return Math.round(Number(value) * 100);
  }

  private centsToMoney(cents: number): string {
    return (cents / 100).toFixed(2);
  }

  private mapCurrencyTotals(centsByCurrency: Map<string, number>): CurrencyTotal[] {
    return [...centsByCurrency.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, cents]) => ({
        currency,
        amount: this.centsToMoney(cents),
      }));
  }

  private async resolveProjectForOrg(
    orgId: string,
    projectId: string | null | undefined,
  ): Promise<{ id: string; name: string } | null> {
    if (!projectId) return null;
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, organizationId: orgId },
      select: { id: true, name: true },
    });
    if (!project) {
      throw new BadRequestException('Selected project does not belong to this organization');
    }
    return project;
  }

  private async resolvePaidByMember(
    orgId: string,
    paidByUserId: string | null | undefined,
  ): Promise<{ id: string; name: string } | null> {
    if (!paidByUserId) return null;
    const member = await this.prisma.organizationMember.findFirst({
      where: { organizationId: orgId, userId: paidByUserId, status: 'active' },
      select: {
        userId: true,
        user: { select: { name: true, fullName: true, email: true } },
      },
    });
    if (!member) {
      throw new BadRequestException('Selected payer must be an active member of this organization');
    }
    const displayName =
      member.user.fullName?.trim() ||
      member.user.name?.trim() ||
      member.user.email.split('@')[0] ||
      'Member';
    return { id: member.userId, name: displayName.slice(0, 120) };
  }

  private async resolveActorDisplayName(actor: AuthActor): Promise<string> {
    const raw = actor.name?.trim();
    if (raw) return raw.slice(0, 120);
    return actor.email?.split('@')[0]?.slice(0, 120) || 'Member';
  }

  private canManageAll(role: string | null, isSuperAdmin: boolean): boolean {
    return isSuperAdmin || role === 'owner' || role === 'admin';
  }

  private serializeExpense(
    row: any,
    actor: AuthActor,
    canManageOrg: boolean,
    role: string | null,
  ) {
    const isCreator = Boolean(row.createdById && row.createdById === actor.id);
    const canEdit = role !== 'viewer' && (canManageOrg || isCreator);
    return {
      id: row.id,
      organizationId: row.organizationId,
      title: row.title,
      category: row.category,
      amount: this.centsToMoney(this.toCents(row.amount)),
      currency: row.currency,
      expenseDate: this.toDateOnlyString(row.expenseDate),
      vendor: row.vendor ?? null,
      billingCycle: row.billingCycle,
      renewalDate: this.toDateOnlyString(row.renewalDate),
      projectId: row.projectId ?? null,
      projectName: row.project?.name ?? null,
      paidByUserId: row.paidByUserId ?? null,
      paidByName: row.paidByName ?? null,
      reimbursementStatus: row.reimbursementStatus,
      notes: row.notes ?? null,
      createdById: row.createdById ?? null,
      createdByName: row.createdByName ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      receipt: row.receiptKey
        ? {
            fileName: row.receiptFileName ?? 'receipt',
            mimeType: row.receiptMimeType ?? 'application/octet-stream',
            fileSize: row.receiptFileSize ?? 0,
            downloadUrl: `/api/organizations/${row.organizationId}/expenses/${row.id}/receipt`,
          }
        : null,
      canEdit,
      canSettle: canManageOrg,
    };
  }

  private sanitizeReceiptFileName(raw: string | undefined, fallbackExt: string): string {
    const base = path
      .basename(raw || `receipt.${fallbackExt}`)
      .replace(/[\r\n"\\/:*?<>|\x00-\x1f]/g, '_')
      .trim()
      .slice(0, 180);
    return base || `receipt.${fallbackExt}`;
  }

  private isExecutableBinary(buf: Buffer): boolean {
    if (buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) return true; // PE / MZ (.exe/.dll)
    if (
      buf.length >= 4 &&
      buf[0] === 0x7f &&
      buf[1] === 0x45 &&
      buf[2] === 0x4c &&
      buf[3] === 0x46
    ) {
      return true; // ELF
    }
    return false;
  }

  private detectGeminiInlineMime(
    buf: Buffer,
  ): 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp' | null {
    if (buf.length < 4) return null;
    if (buf.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return 'image/png';
    }
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return 'image/webp';
    }
    return null;
  }

  private detectSafeExtension(fileName: string | undefined): string {
    const rawExt = path.extname(fileName || '').replace(/^\./, '').toLowerCase();
    return /^[a-z0-9]{1,8}$/.test(rawExt) ? rawExt : 'bin';
  }

  private detectReceiptType(
    file: { originalname: string; mimetype?: string; buffer: Buffer },
  ): { ext: string; mimeType: string } | null {
    const buf = file.buffer;
    if (buf.length < 1 || buf.length > MAX_RECEIPT_BYTES) return null;
    if (this.isExecutableBinary(buf)) return null;

    const inlineMime = this.detectGeminiInlineMime(buf);
    if (inlineMime === 'application/pdf') return { ext: 'pdf', mimeType: 'application/pdf' };
    if (inlineMime === 'image/png') return { ext: 'png', mimeType: 'image/png' };
    if (inlineMime === 'image/jpeg') return { ext: 'jpg', mimeType: 'image/jpeg' };
    if (inlineMime === 'image/webp') return { ext: 'webp', mimeType: 'image/webp' };

    const ext = this.detectSafeExtension(file.originalname);
    if (ext === 'eml' && !buf.subarray(0, 512).includes(0)) {
      return { ext: 'eml', mimeType: 'message/rfc822' };
    }
    if (ext === 'txt' || ext === 'md' || ext === 'log') {
      return { ext, mimeType: 'text/plain; charset=utf-8' };
    }
    if (ext === 'csv') return { ext: 'csv', mimeType: 'text/csv; charset=utf-8' };
    if (ext === 'json') return { ext: 'json', mimeType: 'application/json' };
    // Never store/serve active web content (HTML, SVG, XML, JS) with executable MIME types
    return { ext, mimeType: 'application/octet-stream' };
  }

  private resolveLocalReceiptPath(storageKey: string): string | null {
    const normalized = storageKey.replace(/^org-expenses\//, '');
    const candidate = path.resolve(LOCAL_RECEIPT_BASE_DIR, normalized);
    if (!candidate.startsWith(LOCAL_RECEIPT_BASE_DIR + path.sep)) return null;
    return candidate;
  }

  private async deleteStoredReceipt(storageKey: string | null | undefined): Promise<void> {
    if (!storageKey) return;
    if (this.storage?.isConfigured()) {
      await this.storage.deleteObject(storageKey).catch(() => undefined);
    }
    const localPath = this.resolveLocalReceiptPath(storageKey);
    if (localPath) {
      await fs.unlink(localPath).catch(() => undefined);
    }
  }

  private async recordAudit(
    action: string,
    actor: AuthActor,
    targetId: string,
    details: Record<string, unknown>,
  ) {
    await this.prisma.auditLog
      .create({
        data: {
          action,
          actorId: actor.id,
          actorType: actor.actorType,
          actorName: actor.name,
          targetType: 'organization_expense',
          targetId,
          details: details as any,
        },
      })
      .catch(() => undefined);
  }

  async list(orgId: string, query: ListOrganizationExpensesQueryDto, actor: AuthActor) {
    const access = await this.orgAccess.assertOrgMember(orgId, actor);
    const canManageOrg = this.canManageAll(access.role, access.isSuperAdmin);

    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;

    const where: Prisma.OrganizationExpenseWhereInput = { organizationId: orgId };
    if (query.category) where.category = query.category;
    if (query.billingCycle) where.billingCycle = query.billingCycle;
    if (query.reimbursementStatus) where.reimbursementStatus = query.reimbursementStatus;
    if (query.paidByUserId) where.paidByUserId = query.paidByUserId;
    if (query.projectId) where.projectId = query.projectId;
    if (query.from || query.to) {
      where.expenseDate = {
        ...(query.from ? { gte: this.parseStrictIsoDate(query.from, 'from') } : {}),
        ...(query.to ? { lte: this.parseStrictIsoDate(query.to, 'to') } : {}),
      };
    }
    const q = query.q?.trim();
    if (q) {
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { vendor: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [items, totalCount, allForSummary] = await Promise.all([
      this.prisma.organizationExpense.findMany({
        where,
        include: { project: { select: { id: true, name: true } } },
        orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.organizationExpense.count({ where }),
      this.prisma.organizationExpense.findMany({
        where: { organizationId: orgId },
        select: {
          id: true,
          title: true,
          category: true,
          amount: true,
          currency: true,
          expenseDate: true,
          billingCycle: true,
          renewalDate: true,
          reimbursementStatus: true,
        },
      }),
    ]);

    const now = new Date();
    const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const currentYear = now.getUTCFullYear();
    const currentMonth = now.getUTCMonth();

    const totalsCents = new Map<string, number>();
    const monthCents = new Map<string, number>();
    const pendingCents = new Map<string, number>();
    const categoryBuckets = new Map<
      string,
      { category: string; currency: string; cents: number; count: number }
    >();
    const upcomingRenewals: Array<{
      id: string;
      title: string;
      category: string;
      renewalDate: string;
      daysUntil: number;
      amount: string;
      currency: string;
    }> = [];

    for (const row of allForSummary) {
      const cents = this.toCents(row.amount);
      totalsCents.set(row.currency, (totalsCents.get(row.currency) ?? 0) + cents);

      if (
        row.expenseDate.getUTCFullYear() === currentYear &&
        row.expenseDate.getUTCMonth() === currentMonth
      ) {
        monthCents.set(row.currency, (monthCents.get(row.currency) ?? 0) + cents);
      }

      if (row.reimbursementStatus === 'pending') {
        pendingCents.set(row.currency, (pendingCents.get(row.currency) ?? 0) + cents);
      }

      const catKey = `${row.category}::${row.currency}`;
      const existingCat = categoryBuckets.get(catKey) ?? {
        category: row.category,
        currency: row.currency,
        cents: 0,
        count: 0,
      };
      existingCat.cents += cents;
      existingCat.count += 1;
      categoryBuckets.set(catKey, existingCat);

      if (row.billingCycle !== 'one_time' && row.renewalDate) {
        const daysUntil = Math.round((row.renewalDate.getTime() - todayUtcMs) / DAY_MS);
        if (daysUntil >= 0 && daysUntil <= RENEWAL_WINDOW_DAYS) {
          upcomingRenewals.push({
            id: row.id,
            title: row.title,
            category: row.category,
            renewalDate: this.toDateOnlyString(row.renewalDate)!,
            daysUntil,
            amount: this.centsToMoney(cents),
            currency: row.currency,
          });
        }
      }
    }

    upcomingRenewals.sort((a, b) => a.daysUntil - b.daysUntil);

    return {
      expenses: items.map((row) =>
        this.serializeExpense(row, actor, canManageOrg, access.role),
      ),
      pagination: {
        page,
        limit,
        total: totalCount,
        totalPages: Math.max(1, Math.ceil(totalCount / limit)),
      },
      summary: {
        totalsByCurrency: this.mapCurrencyTotals(totalsCents),
        thisMonthByCurrency: this.mapCurrencyTotals(monthCents),
        pendingReimbursementByCurrency: this.mapCurrencyTotals(pendingCents),
        byCategory: [...categoryBuckets.values()]
          .sort((a, b) => b.cents - a.cents)
          .map(({ category, currency, cents, count }) => ({
            category,
            currency,
            amount: this.centsToMoney(cents),
            count,
          })),
        upcomingRenewals,
      },
      permissions: {
        canCreate: access.isSuperAdmin || access.role !== 'viewer',
        canManageAll: canManageOrg,
      },
    };
  }

  async create(orgId: string, dto: CreateOrganizationExpenseDto, actor: AuthActor) {
    const access = await this.orgAccess.assertOrgMember(orgId, actor);
    if (!access.isSuperAdmin && access.role === 'viewer') {
      throw new ForbiddenException('Viewer members cannot add expenses');
    }
    const canManageOrg = this.canManageAll(access.role, access.isSuperAdmin);

    const status = dto.reimbursementStatus ?? 'company';
    if (status === 'reimbursed' && !canManageOrg) {
      throw new ForbiddenException(
        'Only organization owners or partners can mark an expense as reimbursed',
      );
    }

    const title = dto.title.trim();
    if (!title) throw new BadRequestException('Title is required');

    const expenseDate = this.parseStrictIsoDate(dto.expenseDate, 'expenseDate');
    const billingCycle = dto.billingCycle ?? 'one_time';
    const renewalDate =
      billingCycle === 'one_time' || !dto.renewalDate
        ? null
        : this.parseStrictIsoDate(dto.renewalDate, 'renewalDate');

    const project = await this.resolveProjectForOrg(orgId, dto.projectId);
    const actorName = await this.resolveActorDisplayName(actor);

    let paidByUserId: string | null = null;
    let paidByName: string | null = null;
    if (dto.paidByUserId) {
      const payer = await this.resolvePaidByMember(orgId, dto.paidByUserId);
      paidByUserId = payer?.id ?? null;
      paidByName = payer?.name ?? null;
    } else if (dto.paidByUserId === undefined) {
      paidByUserId = actor.id;
      paidByName = actorName;
    }

    const created = await this.prisma.organizationExpense.create({
      data: {
        organizationId: orgId,
        title,
        category: dto.category,
        amount: new Prisma.Decimal(dto.amount.toFixed(2)),
        currency: dto.currency ?? 'INR',
        expenseDate,
        vendor: dto.vendor?.trim() || null,
        billingCycle,
        renewalDate,
        projectId: project?.id ?? null,
        paidByUserId,
        paidByName,
        reimbursementStatus: status,
        notes: dto.notes?.trim() || null,
        createdById: actor.id,
        createdByName: actorName,
      },
      include: { project: { select: { id: true, name: true } } },
    });

    await this.recordAudit('org_expense.created', actor, created.id, {
      organizationId: orgId,
      title: created.title,
      category: created.category,
      amount: this.centsToMoney(this.toCents(created.amount)),
      currency: created.currency,
    });

    return {
      expense: this.serializeExpense(created, actor, canManageOrg, access.role),
    };
  }

  async update(
    orgId: string,
    expenseId: string,
    dto: UpdateOrganizationExpenseDto,
    actor: AuthActor,
  ) {
    const access = await this.orgAccess.assertOrgMember(orgId, actor);
    if (!access.isSuperAdmin && access.role === 'viewer') {
      throw new ForbiddenException('Viewer members cannot edit expenses');
    }
    const canManageOrg = this.canManageAll(access.role, access.isSuperAdmin);

    const existing = await this.prisma.organizationExpense.findFirst({
      where: { id: expenseId, organizationId: orgId },
    });
    if (!existing) {
      throw new NotFoundException('Expense not found');
    }
    if (!canManageOrg && existing.createdById !== actor.id) {
      throw new ForbiddenException('You can only edit expenses you added');
    }

    if (
      dto.reimbursementStatus !== undefined &&
      dto.reimbursementStatus !== existing.reimbursementStatus &&
      (dto.reimbursementStatus === 'reimbursed' ||
        existing.reimbursementStatus === 'reimbursed') &&
      !canManageOrg
    ) {
      throw new ForbiddenException(
        'Only organization owners or partners can change reimbursement settlement status',
      );
    }

    const data: Prisma.OrganizationExpenseUncheckedUpdateInput = {};

    if (dto.title !== undefined) {
      const trimmed = dto.title.trim();
      if (!trimmed) throw new BadRequestException('Title cannot be empty');
      data.title = trimmed;
    }
    if (dto.category !== undefined) data.category = dto.category;
    if (dto.amount !== undefined) data.amount = new Prisma.Decimal(dto.amount.toFixed(2));
    if (dto.currency !== undefined) data.currency = dto.currency;
    if (dto.expenseDate !== undefined) {
      data.expenseDate = this.parseStrictIsoDate(dto.expenseDate, 'expenseDate');
    }
    if (dto.vendor !== undefined) data.vendor = dto.vendor?.trim() || null;

    const effectiveCycle = dto.billingCycle ?? existing.billingCycle;
    if (dto.billingCycle !== undefined) data.billingCycle = dto.billingCycle;
    if (effectiveCycle === 'one_time') {
      data.renewalDate = null;
    } else if (dto.renewalDate !== undefined) {
      data.renewalDate = dto.renewalDate
        ? this.parseStrictIsoDate(dto.renewalDate, 'renewalDate')
        : null;
    }

    if (dto.projectId !== undefined) {
      const project = await this.resolveProjectForOrg(orgId, dto.projectId);
      data.projectId = project?.id ?? null;
    }

    if (dto.paidByUserId !== undefined) {
      const payer = await this.resolvePaidByMember(orgId, dto.paidByUserId);
      data.paidByUserId = payer?.id ?? null;
      data.paidByName = payer?.name ?? null;
    }

    if (dto.reimbursementStatus !== undefined) {
      data.reimbursementStatus = dto.reimbursementStatus;
    }
    if (dto.notes !== undefined) data.notes = dto.notes?.trim() || null;

    const updated = await this.prisma.organizationExpense.update({
      where: { id: expenseId },
      data,
      include: { project: { select: { id: true, name: true } } },
    });

    await this.recordAudit('org_expense.updated', actor, updated.id, {
      organizationId: orgId,
      title: updated.title,
      category: updated.category,
      amount: this.centsToMoney(this.toCents(updated.amount)),
      currency: updated.currency,
      reimbursementStatus: updated.reimbursementStatus,
    });

    return {
      expense: this.serializeExpense(updated, actor, canManageOrg, access.role),
    };
  }

  async remove(orgId: string, expenseId: string, actor: AuthActor) {
    const access = await this.orgAccess.assertOrgMember(orgId, actor);
    if (!access.isSuperAdmin && access.role === 'viewer') {
      throw new ForbiddenException('Viewer members cannot delete expenses');
    }
    const canManageOrg = this.canManageAll(access.role, access.isSuperAdmin);

    const existing = await this.prisma.organizationExpense.findFirst({
      where: { id: expenseId, organizationId: orgId },
    });
    if (!existing) {
      throw new NotFoundException('Expense not found');
    }
    if (!canManageOrg && existing.createdById !== actor.id) {
      throw new ForbiddenException('You can only delete expenses you added');
    }

    await this.prisma.organizationExpense.delete({ where: { id: expenseId } });
    await this.deleteStoredReceipt(existing.receiptKey);

    await this.recordAudit('org_expense.deleted', actor, existing.id, {
      organizationId: orgId,
      title: existing.title,
      category: existing.category,
      amount: this.centsToMoney(this.toCents(existing.amount)),
      currency: existing.currency,
    });

    return { deleted: true, id: existing.id };
  }

  private normalizeExtractedDate(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
    try {
      return this.toDateOnlyString(this.parseStrictIsoDate(trimmed, 'date'));
    } catch {
      return null;
    }
  }

  async parseEml(
    orgId: string,
    file:
      | { originalname: string; mimetype: string; size: number; buffer: Buffer }
      | undefined,
    actor: AuthActor,
  ) {
    return this.parseExpenseFile(orgId, file, actor);
  }

  async parseExpenseFile(
    orgId: string,
    file:
      | { originalname: string; mimetype: string; size: number; buffer: Buffer }
      | undefined,
    actor: AuthActor,
  ) {
    const access = await this.orgAccess.assertOrgMember(orgId, actor);
    if (!access.isSuperAdmin && access.role === 'viewer') {
      throw new ForbiddenException('Viewer members cannot add expenses');
    }
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Please upload a valid receipt or invoice file');
    }
    if (file.buffer.length > MAX_RECEIPT_BYTES) {
      throw new BadRequestException('File must be 5 MB or smaller');
    }
    if (this.isExecutableBinary(file.buffer)) {
      throw new BadRequestException('Executable binary files are not allowed');
    }
    if (!this.ai?.isConfigured()) {
      throw new ServiceUnavailableException(
        'AI parsing is not configured on this server (missing GEMINI_API_KEY)',
      );
    }

    const ext = this.detectSafeExtension(file.originalname);
    const safeDisplayName = this.sanitizeReceiptFileName(file.originalname, ext);
    const inlineMime = this.detectGeminiInlineMime(file.buffer);
    const isTextLike = !file.buffer.subarray(0, 512).includes(0);

    let aiInput: {
      subject: string;
      from: string;
      date: string;
      textBody: string;
      attachment: {
        fileName: string;
        mimeType: 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp';
        data: Buffer;
      } | null;
    } | null = null;
    let attachmentUsed: string | null = null;

    if (ext === 'eml' && isTextLike) {
      const parsed = parseEmlBuffer(file.buffer);
      if (parsed.subject || parsed.textBody || parsed.attachment) {
        aiInput = {
          subject: parsed.subject,
          from: parsed.from,
          date: parsed.date,
          textBody: parsed.textBody,
          attachment: parsed.attachment,
        };
        attachmentUsed = parsed.attachment?.fileName ?? null;
      }
    } else if (inlineMime) {
      aiInput = {
        subject: safeDisplayName,
        from: '',
        date: '',
        textBody: '',
        attachment: {
          fileName: safeDisplayName,
          mimeType: inlineMime,
          data: file.buffer,
        },
      };
      attachmentUsed = safeDisplayName;
    } else if (isTextLike) {
      const rawText = file.buffer.toString('utf8');
      const textBody =
        ext === 'html' || ext === 'htm'
          ? htmlToPlainText(rawText).slice(0, 16_000)
          : rawText.slice(0, 16_000).trim();
      if (textBody) {
        aiInput = {
          subject: safeDisplayName,
          from: '',
          date: '',
          textBody,
          attachment: null,
        };
      }
    }

    if (!aiInput) {
      const fallbackTitle = safeDisplayName
        .replace(/\.[a-z0-9]{1,8}$/i, '')
        .replace(/[_-]+/g, ' ')
        .trim()
        .slice(0, 160);
      return {
        draft: {
          title: fallbackTitle || 'Uploaded receipt',
          category: 'other' as ExpenseCategory,
          amount: '',
          currency: 'INR' as ExpenseCurrency,
          expenseDate: new Date().toISOString().slice(0, 10),
          vendor: null,
          billingCycle: 'one_time' as ExpenseBillingCycle,
          renewalDate: null,
          notes: `Attached file: ${safeDisplayName}`.slice(0, 2000),
          reimbursementStatus: 'company',
        },
        meta: {
          subject: safeDisplayName,
          from: null,
          attachmentUsed: null,
        },
        warnings: [
          'This file format cannot be read automatically by AI — it will still be attached as the receipt. Please fill in the details.',
        ],
      };
    }

    const extracted = await this.ai.parseExpenseFromEmail(aiInput);
    if (!extracted) {
      throw new ServiceUnavailableException(
        'AI could not extract expense details from this file. Please enter it manually.',
      );
    }

    const warnings: string[] = Array.isArray(extracted.warnings)
      ? extracted.warnings.map((w) => String(w).trim()).filter(Boolean).slice(0, 5)
      : [];

    const rawCategory = String(extracted.category ?? 'other').toLowerCase().trim();
    const category: ExpenseCategory = (EXPENSE_CATEGORIES as readonly string[]).includes(
      rawCategory,
    )
      ? (rawCategory as ExpenseCategory)
      : 'other';

    const rawCurrency = String(extracted.currency ?? 'INR').toUpperCase().trim();
    const currency: ExpenseCurrency = (EXPENSE_CURRENCIES as readonly string[]).includes(
      rawCurrency,
    )
      ? (rawCurrency as ExpenseCurrency)
      : 'INR';

    const rawCycle = String(extracted.billingCycle ?? 'one_time').toLowerCase().trim();
    const billingCycle: ExpenseBillingCycle = (
      EXPENSE_BILLING_CYCLES as readonly string[]
    ).includes(rawCycle)
      ? (rawCycle as ExpenseBillingCycle)
      : 'one_time';

    const rawAmount = Number(extracted.amount);
    const amount =
      Number.isFinite(rawAmount) && rawAmount > 0 && rawAmount <= 999_999_999.99
        ? rawAmount.toFixed(2)
        : '';
    if (!amount) {
      warnings.push('Could not confirm the exact amount — please verify before saving.');
    }

    const parsedHeaderDate = aiInput.date ? new Date(aiInput.date) : null;
    const headerIsoDate =
      parsedHeaderDate && Number.isFinite(parsedHeaderDate.getTime())
        ? this.toDateOnlyString(parsedHeaderDate)
        : null;
    const expenseDate =
      this.normalizeExtractedDate(extracted.expenseDate) ??
      headerIsoDate ??
      new Date().toISOString().slice(0, 10);

    const renewalDate =
      billingCycle === 'one_time'
        ? null
        : this.normalizeExtractedDate(extracted.renewalDate);

    const title =
      (typeof extracted.title === 'string' && extracted.title.trim()) ||
      aiInput.subject.trim() ||
      'Imported receipt expense';

    const vendor =
      typeof extracted.vendor === 'string' && extracted.vendor.trim()
        ? extracted.vendor.trim().slice(0, 120)
        : null;

    const notes =
      typeof extracted.notes === 'string' && extracted.notes.trim()
        ? extracted.notes.trim().slice(0, 2000)
        : aiInput.subject
          ? `Imported from file: ${aiInput.subject}`.slice(0, 2000)
          : null;

    return {
      draft: {
        title: title.slice(0, 160),
        category,
        amount,
        currency,
        expenseDate,
        vendor,
        billingCycle,
        renewalDate,
        notes,
        reimbursementStatus: 'company',
      },
      meta: {
        subject: aiInput.subject || null,
        from: aiInput.from || null,
        attachmentUsed,
      },
      warnings,
    };
  }

  private setFxCache(key: string, entry: FxCacheEntry) {
    if (this.usdInrCache.size >= FX_MAX_CACHE_ENTRIES && !this.usdInrCache.has(key)) {
      const oldestKey = this.usdInrCache.keys().next().value;
      if (oldestKey !== undefined) this.usdInrCache.delete(oldestKey);
    }
    this.usdInrCache.set(key, entry);
  }

  private async fetchWithTimeout(url: string): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FX_TIMEOUT_MS);
    try {
      return await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async getUsdInrRate(orgId: string, actor: AuthActor, rawDate?: string) {
    await this.orgAccess.assertOrgMember(orgId, actor);

    const todayStr = new Date().toISOString().slice(0, 10);
    let requestedDate: string | null = null;
    if (rawDate !== undefined && rawDate.trim() !== '') {
      const parsed = this.parseStrictIsoDate(rawDate.trim(), 'date');
      requestedDate = this.toDateOnlyString(parsed)!;
    }

    const useHistorical = Boolean(requestedDate && requestedDate < todayStr);
    const cacheKey = useHistorical ? requestedDate! : 'latest';
    const now = Date.now();
    const cached = this.usdInrCache.get(cacheKey);
    if (cached && now - cached.fetchedAt < cached.ttlMs) {
      return {
        base: 'USD',
        quote: 'INR',
        rate: cached.rate,
        requestedDate: requestedDate ?? todayStr,
        effectiveDate: cached.effectiveDate,
        isHistorical: cached.isHistorical,
        updatedAt: cached.updatedAt,
        cached: true,
      };
    }

    // 1. Try historical rate on the expense date when requested date is in the past
    if (useHistorical && requestedDate) {
      try {
        const res = await this.fetchWithTimeout(
          `${FRANKFURTER_BASE_URL}/${requestedDate}?base=USD&symbols=INR`,
        );
        if (!res.ok) throw new Error(`Historical FX status ${res.status}`);
        const data = (await res.json()) as {
          date?: unknown;
          rates?: Record<string, unknown>;
        };
        const rawRate = data?.rates?.INR;
        if (
          typeof rawRate === 'number' &&
          Number.isFinite(rawRate) &&
          rawRate > 0 &&
          rawRate < 10_000
        ) {
          const effectiveDate =
            typeof data.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.date)
              ? data.date
              : requestedDate;
          const entry: FxCacheEntry = {
            rate: rawRate,
            effectiveDate,
            isHistorical: true,
            updatedAt: effectiveDate,
            fetchedAt: now,
            ttlMs: FX_HISTORICAL_CACHE_TTL_MS,
          };
          this.setFxCache(cacheKey, entry);
          return {
            base: 'USD',
            quote: 'INR',
            rate: entry.rate,
            requestedDate,
            effectiveDate: entry.effectiveDate,
            isHistorical: true,
            updatedAt: entry.updatedAt,
            cached: false,
          };
        }
      } catch {
        // Fall through to stale historical cache or latest live rate
      }
      if (cached) {
        return {
          base: 'USD',
          quote: 'INR',
          rate: cached.rate,
          requestedDate,
          effectiveDate: cached.effectiveDate,
          isHistorical: cached.isHistorical,
          updatedAt: cached.updatedAt,
          cached: true,
        };
      }
    }

    // 2. Latest live rate (for today/future or fallback if historical endpoint unavailable)
    const latestCached = this.usdInrCache.get('latest');
    if (latestCached && now - latestCached.fetchedAt < latestCached.ttlMs) {
      return {
        base: 'USD',
        quote: 'INR',
        rate: latestCached.rate,
        requestedDate: requestedDate ?? todayStr,
        effectiveDate: latestCached.effectiveDate,
        isHistorical: false,
        updatedAt: latestCached.updatedAt,
        cached: true,
      };
    }

    try {
      const res = await this.fetchWithTimeout(USD_FX_URL);
      if (!res.ok) throw new Error(`FX status ${res.status}`);
      const data = (await res.json()) as {
        result?: unknown;
        rates?: Record<string, unknown>;
        time_last_update_utc?: unknown;
      };
      const rawRate = data?.rates?.INR;
      if (
        data?.result !== 'success' ||
        typeof rawRate !== 'number' ||
        !Number.isFinite(rawRate) ||
        rawRate <= 0 ||
        rawRate >= 10_000
      ) {
        throw new Error('Invalid FX payload');
      }
      const updatedAt =
        typeof data.time_last_update_utc === 'string' && data.time_last_update_utc.trim()
          ? data.time_last_update_utc.trim()
          : new Date(now).toISOString();
      const entry: FxCacheEntry = {
        rate: rawRate,
        effectiveDate: todayStr,
        isHistorical: false,
        updatedAt,
        fetchedAt: now,
        ttlMs: FX_CACHE_TTL_MS,
      };
      this.setFxCache('latest', entry);
      return {
        base: 'USD',
        quote: 'INR',
        rate: entry.rate,
        requestedDate: requestedDate ?? todayStr,
        effectiveDate: entry.effectiveDate,
        isHistorical: false,
        updatedAt: entry.updatedAt,
        cached: false,
      };
    } catch {
      if (latestCached) {
        return {
          base: 'USD',
          quote: 'INR',
          rate: latestCached.rate,
          requestedDate: requestedDate ?? todayStr,
          effectiveDate: latestCached.effectiveDate,
          isHistorical: false,
          updatedAt: latestCached.updatedAt,
          cached: true,
        };
      }
      return {
        base: 'USD',
        quote: 'INR',
        rate: null,
        requestedDate: requestedDate ?? todayStr,
        effectiveDate: null,
        isHistorical: false,
        updatedAt: null,
        cached: false,
      };
    }
  }

  async uploadReceipt(
    orgId: string,
    expenseId: string,
    file:
      | { originalname: string; mimetype: string; size: number; buffer: Buffer }
      | undefined,
    actor: AuthActor,
  ) {
    const access = await this.orgAccess.assertOrgMember(orgId, actor);
    if (!access.isSuperAdmin && access.role === 'viewer') {
      throw new ForbiddenException('Viewer members cannot upload receipts');
    }
    const canManageOrg = this.canManageAll(access.role, access.isSuperAdmin);

    const existing = await this.prisma.organizationExpense.findFirst({
      where: { id: expenseId, organizationId: orgId },
    });
    if (!existing) {
      throw new NotFoundException('Expense not found');
    }
    if (!canManageOrg && existing.createdById !== actor.id) {
      throw new ForbiddenException('You can only attach receipts to expenses you added');
    }
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Please upload a receipt file');
    }
    if (file.buffer.length > MAX_RECEIPT_BYTES) {
      throw new BadRequestException('Receipt file must be 5 MB or smaller');
    }

    const detected = this.detectReceiptType(file);
    if (!detected) {
      throw new BadRequestException('Executable or invalid receipt files are not allowed');
    }

    const fileName = this.sanitizeReceiptFileName(file.originalname, detected.ext);
    const storageKey = `org-expenses/${orgId}/${expenseId}-${randomUUID()}.${detected.ext}`;

    let stored = false;
    if (this.storage?.isConfigured()) {
      const uploaded = await this.storage.uploadObject(
        storageKey,
        file.buffer,
        detected.mimeType,
      );
      stored = Boolean(uploaded);
    }
    if (!stored) {
      const localPath = this.resolveLocalReceiptPath(storageKey);
      if (!localPath) {
        throw new BadRequestException('Invalid storage path');
      }
      await fs.mkdir(path.dirname(localPath), { recursive: true });
      await fs.writeFile(localPath, file.buffer);
    }

    const previousKey = existing.receiptKey;
    const updated = await this.prisma.organizationExpense.update({
      where: { id: expenseId },
      data: {
        receiptKey: storageKey,
        receiptFileName: fileName,
        receiptMimeType: detected.mimeType,
        receiptFileSize: file.buffer.length,
      },
      include: { project: { select: { id: true, name: true } } },
    });

    if (previousKey && previousKey !== storageKey) {
      await this.deleteStoredReceipt(previousKey);
    }

    await this.recordAudit('org_expense.receipt_uploaded', actor, updated.id, {
      organizationId: orgId,
      fileName,
      mimeType: detected.mimeType,
      fileSize: file.buffer.length,
    });

    return {
      expense: this.serializeExpense(updated, actor, canManageOrg, access.role),
    };
  }

  async getReceipt(orgId: string, expenseId: string, actor: AuthActor) {
    await this.orgAccess.assertOrgMember(orgId, actor);

    const existing = await this.prisma.organizationExpense.findFirst({
      where: { id: expenseId, organizationId: orgId },
      select: {
        receiptKey: true,
        receiptFileName: true,
        receiptMimeType: true,
      },
    });
    if (!existing || !existing.receiptKey) {
      throw new NotFoundException('Receipt not found');
    }

    const fileName = this.sanitizeReceiptFileName(existing.receiptFileName ?? 'receipt', 'bin');
    const fallbackMime = existing.receiptMimeType || 'application/octet-stream';

    if (this.storage?.isConfigured()) {
      const obj = await this.storage.getObject(existing.receiptKey);
      if (obj) {
        return {
          body: Buffer.from(obj.body),
          contentType: existing.receiptMimeType || obj.contentType || fallbackMime,
          fileName,
        };
      }
    }

    const localPath = this.resolveLocalReceiptPath(existing.receiptKey);
    if (localPath) {
      try {
        const body = await fs.readFile(localPath);
        return { body, contentType: fallbackMime, fileName };
      } catch {
        // fall through to 404
      }
    }

    throw new NotFoundException('Receipt file could not be found');
  }

  async deleteReceipt(orgId: string, expenseId: string, actor: AuthActor) {
    const access = await this.orgAccess.assertOrgMember(orgId, actor);
    if (!access.isSuperAdmin && access.role === 'viewer') {
      throw new ForbiddenException('Viewer members cannot remove receipts');
    }
    const canManageOrg = this.canManageAll(access.role, access.isSuperAdmin);

    const existing = await this.prisma.organizationExpense.findFirst({
      where: { id: expenseId, organizationId: orgId },
    });
    if (!existing) {
      throw new NotFoundException('Expense not found');
    }
    if (!canManageOrg && existing.createdById !== actor.id) {
      throw new ForbiddenException('You can only remove receipts from expenses you added');
    }

    const previousKey = existing.receiptKey;
    const updated = await this.prisma.organizationExpense.update({
      where: { id: expenseId },
      data: {
        receiptKey: null,
        receiptFileName: null,
        receiptMimeType: null,
        receiptFileSize: null,
      },
      include: { project: { select: { id: true, name: true } } },
    });

    await this.deleteStoredReceipt(previousKey);

    await this.recordAudit('org_expense.receipt_deleted', actor, updated.id, {
      organizationId: orgId,
    });

    return {
      expense: this.serializeExpense(updated, actor, canManageOrg, access.role),
    };
  }
}
