import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import { OrganizationExpensesService } from './organization-expenses.service.js';
import { parseEmlBuffer } from './eml-parser.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { OrganizationAccessService } from '../../common/auth/organization-access.service.js';
import type { AiService } from '../../common/services/ai.service.js';
import type { StorageService } from '../../common/services/storage.service.js';
import type { AuthActor } from '../../common/auth/auth.types.js';

function createService(opts: {
  prisma?: Partial<PrismaService>;
  access?: Partial<OrganizationAccessService>;
  ai?: Partial<AiService>;
  storage?: Partial<StorageService>;
}) {
  const defaultAudit = { create: vi.fn().mockResolvedValue({}) };
  const prisma = {
    auditLog: defaultAudit,
    project: { findFirst: vi.fn().mockResolvedValue(null) },
    organizationMember: { findFirst: vi.fn().mockResolvedValue(null) },
    organizationExpense: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    ...opts.prisma,
  } as unknown as PrismaService;

  const orgAccess = {
    assertOrgMember: vi.fn().mockResolvedValue({
      organization: { id: 'org-1', name: 'XMiravo' },
      membership: { role: 'member', status: 'active' },
      role: 'member',
      isSuperAdmin: false,
    }),
    ...opts.access,
  } as unknown as OrganizationAccessService;

  const ai = opts.ai as unknown as AiService | undefined;
  const storage = opts.storage as unknown as StorageService | undefined;

  return {
    service: new OrganizationExpensesService(prisma, orgAccess, ai, storage),
    prisma: prisma as any,
    orgAccess: orgAccess as any,
  };
}

const memberActor: AuthActor = {
  id: 'u-member',
  actorType: 'freelancer',
  role: 'freelancer',
  name: 'Vivek Babu',
  email: 'vivek@example.com',
};

const ownerActor: AuthActor = {
  id: 'u-owner',
  actorType: 'freelancer',
  role: 'freelancer',
  name: 'Safeer',
  email: 'safeer@example.com',
};

describe('OrganizationExpensesService', () => {
  it('groups totals by currency without mixing INR and USD and detects upcoming renewals', async () => {
    const today = new Date();
    const soon = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + 10));
    const later = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + 60));
    const thisMonthDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));

    const rows = [
      {
        id: 'e1',
        organizationId: 'org-1',
        title: 'Hetzner VPS',
        category: 'vps',
        amount: new Prisma.Decimal('1450.10'),
        currency: 'INR',
        expenseDate: thisMonthDate,
        vendor: 'Hetzner',
        billingCycle: 'monthly',
        renewalDate: soon,
        projectId: null,
        project: null,
        paidByUserId: 'u-owner',
        paidByName: 'Safeer',
        reimbursementStatus: 'company',
        notes: null,
        createdById: 'u-owner',
        createdByName: 'Safeer',
        createdAt: today,
        updatedAt: today,
      },
      {
        id: 'e2',
        organizationId: 'org-1',
        title: 'Kochi Travel',
        category: 'travel',
        amount: new Prisma.Decimal('0.20'),
        currency: 'INR',
        expenseDate: thisMonthDate,
        vendor: 'IndiGo',
        billingCycle: 'one_time',
        renewalDate: null,
        projectId: null,
        project: null,
        paidByUserId: 'u-member',
        paidByName: 'Vivek Babu',
        reimbursementStatus: 'pending',
        notes: null,
        createdById: 'u-member',
        createdByName: 'Vivek Babu',
        createdAt: today,
        updatedAt: today,
      },
      {
        id: 'e3',
        organizationId: 'org-1',
        title: 'Domain renewal',
        category: 'domain',
        amount: new Prisma.Decimal('15.00'),
        currency: 'USD',
        expenseDate: new Date('2025-01-10T00:00:00.000Z'),
        vendor: 'Cloudflare',
        billingCycle: 'yearly',
        renewalDate: later,
        projectId: null,
        project: null,
        paidByUserId: 'u-owner',
        paidByName: 'Safeer',
        reimbursementStatus: 'company',
        notes: null,
        createdById: 'u-owner',
        createdByName: 'Safeer',
        createdAt: today,
        updatedAt: today,
      },
    ];

    const { service } = createService({
      prisma: {
        organizationExpense: {
          findMany: vi
            .fn()
            .mockResolvedValueOnce(rows)
            .mockResolvedValueOnce(rows),
          count: vi.fn().mockResolvedValue(rows.length),
          findFirst: vi.fn(),
          create: vi.fn(),
          update: vi.fn(),
          delete: vi.fn(),
        } as any,
      },
    });

    const result = await service.list('org-1', {}, memberActor);
    expect(result.summary.totalsByCurrency).toEqual([
      { currency: 'INR', amount: '1450.30' },
      { currency: 'USD', amount: '15.00' },
    ]);
    expect(result.summary.pendingReimbursementByCurrency).toEqual([
      { currency: 'INR', amount: '0.20' },
    ]);
    expect(result.summary.upcomingRenewals).toHaveLength(1);
    expect(result.summary.upcomingRenewals[0]?.id).toBe('e1');
    expect(result.expenses[0]?.canEdit).toBe(false);
    expect(result.expenses[1]?.canEdit).toBe(true);
  });

  it('denies non-members from listing expenses', async () => {
    const { service } = createService({
      access: {
        assertOrgMember: vi.fn().mockRejectedValue(new ForbiddenException('no access')),
      },
    });
    await expect(service.list('org-other', {}, memberActor)).rejects.toThrow(ForbiddenException);
  });

  it('blocks viewers from creating, editing, or deleting expenses', async () => {
    const { service } = createService({
      access: {
        assertOrgMember: vi.fn().mockResolvedValue({
          organization: { id: 'org-1' },
          membership: { role: 'viewer', status: 'active' },
          role: 'viewer',
          isSuperAdmin: false,
        }),
      },
    });

    await expect(
      service.create(
        'org-1',
        { title: 'VPS', category: 'vps', amount: 100, expenseDate: '2026-12-30' },
        memberActor,
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.update('org-1', 'e1', { title: 'Edited' }, memberActor),
    ).rejects.toThrow(ForbiddenException);

    await expect(service.remove('org-1', 'e1', memberActor)).rejects.toThrow(ForbiddenException);
  });

  it('prevents members from setting reimbursed status or modifying another member expense', async () => {
    const { service, prisma } = createService({});
    await expect(
      service.create(
        'org-1',
        {
          title: 'Travel',
          category: 'travel',
          amount: 500,
          expenseDate: '2026-12-30',
          reimbursementStatus: 'reimbursed',
        },
        memberActor,
      ),
    ).rejects.toThrow(ForbiddenException);

    prisma.organizationExpense.findFirst.mockResolvedValueOnce({
      id: 'e-other',
      organizationId: 'org-1',
      createdById: 'u-owner',
      reimbursementStatus: 'pending',
      billingCycle: 'one_time',
    });
    await expect(
      service.update('org-1', 'e-other', { title: 'Tamper' }, memberActor),
    ).rejects.toThrow(ForbiddenException);

    prisma.organizationExpense.findFirst.mockResolvedValueOnce({
      id: 'e-other',
      organizationId: 'org-1',
      createdById: 'u-owner',
    });
    await expect(service.remove('org-1', 'e-other', memberActor)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('returns 404 when updating or deleting an expense from another organization', async () => {
    const { service, prisma } = createService({});
    prisma.organizationExpense.findFirst.mockResolvedValue(null);
    await expect(
      service.update('org-1', 'e-foreign', { title: 'Nope' }, memberActor),
    ).rejects.toThrow(NotFoundException);
    await expect(service.remove('org-1', 'e-foreign', memberActor)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('rejects invalid calendar dates, cross-org projects, and non-member payers', async () => {
    const { service, prisma } = createService({});
    await expect(
      service.create(
        'org-1',
        { title: 'Domain', category: 'domain', amount: 12, expenseDate: '2026-02-31' },
        memberActor,
      ),
    ).rejects.toThrow(BadRequestException);

    prisma.project.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.create(
        'org-1',
        {
          title: 'Domain',
          category: 'domain',
          amount: 12,
          expenseDate: '2026-12-30',
          projectId: '00000000-0000-0000-0000-000000000099',
        },
        memberActor,
      ),
    ).rejects.toThrow(BadRequestException);

    prisma.project.findFirst.mockResolvedValueOnce({ id: 'p-1', name: 'REQly' });
    prisma.organizationMember.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.create(
        'org-1',
        {
          title: 'Domain',
          category: 'domain',
          amount: 12,
          expenseDate: '2026-12-30',
          projectId: 'p-1',
          paidByUserId: '00000000-0000-0000-0000-000000000088',
        },
        memberActor,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('allows owner to settle reimbursement, clears renewalDate for one_time, and records audit log', async () => {
    const { service, prisma } = createService({
      access: {
        assertOrgMember: vi.fn().mockResolvedValue({
          organization: { id: 'org-1' },
          membership: { role: 'owner', status: 'active' },
          role: 'owner',
          isSuperAdmin: false,
        }),
      },
    });
    const now = new Date('2026-12-30T00:00:00.000Z');
    prisma.organizationExpense.findFirst.mockResolvedValueOnce({
      id: 'e-1',
      organizationId: 'org-1',
      createdById: 'u-member',
      billingCycle: 'monthly',
      reimbursementStatus: 'pending',
    });
    prisma.organizationExpense.update.mockResolvedValueOnce({
      id: 'e-1',
      organizationId: 'org-1',
      title: 'Travel',
      category: 'travel',
      amount: new Prisma.Decimal('4250.00'),
      currency: 'INR',
      expenseDate: now,
      vendor: 'IndiGo',
      billingCycle: 'one_time',
      renewalDate: null,
      projectId: null,
      project: null,
      paidByUserId: 'u-member',
      paidByName: 'Vivek Babu',
      reimbursementStatus: 'reimbursed',
      notes: null,
      createdById: 'u-member',
      createdByName: 'Vivek Babu',
      createdAt: now,
      updatedAt: now,
    });

    const result = await service.update(
      'org-1',
      'e-1',
      { billingCycle: 'one_time', reimbursementStatus: 'reimbursed' },
      ownerActor,
    );
    expect(prisma.organizationExpense.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          billingCycle: 'one_time',
          renewalDate: null,
          reimbursementStatus: 'reimbursed',
        }),
      }),
    );
    expect(result.expense.reimbursementStatus).toBe('reimbursed');
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'org_expense.updated',
          targetType: 'organization_expense',
          targetId: 'e-1',
        }),
      }),
    );
  });

  it('parses multipart .eml with quoted-printable HTML, encoded subject, and verified PDF attachment', () => {
    const fakePdf = Buffer.from('%PDF-1.7\nhello invoice world');
    const badPdf = Buffer.from('not really a pdf file at all');
    const encodedSubject = `=?UTF-8?B?${Buffer.from('Invoice — Hetzner VPS').toString('base64')}?=`;
    const eml = [
      `From: Billing <billing@hetzner.com>`,
      `Subject: ${encodedSubject}`,
      `Date: Mon, 15 Dec 2026 10:00:00 +0000`,
      `Content-Type: multipart/mixed; boundary="BOUND"`,
      ``,
      `--BOUND`,
      `Content-Type: text/html; charset="UTF-8"`,
      `Content-Transfer-Encoding: quoted-printable`,
      ``,
      `<html><head><script>alert(1)</script></head><body><p>Total due: =E2=82=B91,450.00</p></body></html>`,
      `--BOUND`,
      `Content-Type: application/pdf; name="fake.pdf"`,
      `Content-Disposition: attachment; filename="fake.pdf"`,
      `Content-Transfer-Encoding: base64`,
      ``,
      badPdf.toString('base64'),
      `--BOUND`,
      `Content-Type: application/pdf; name="invoice.pdf"`,
      `Content-Disposition: attachment; filename="invoice.pdf"`,
      `Content-Transfer-Encoding: base64`,
      ``,
      fakePdf.toString('base64'),
      `--BOUND--`,
    ].join('\r\n');

    const parsed = parseEmlBuffer(Buffer.from(eml, 'utf8'));
    expect(parsed.subject).toBe('Invoice — Hetzner VPS');
    expect(parsed.textBody).toContain('Total due:');
    expect(parsed.textBody).not.toContain('alert(1)');
    expect(parsed.attachment?.fileName).toBe('invoice.pdf');
    expect(parsed.attachment?.mimeType).toBe('application/pdf');
  });

  it('rejects non-.eml, binary, viewer uploads, and sanitizes untrusted AI output', async () => {
    const sampleEml = Buffer.from(
      'From: billing@example.com\r\nSubject: Server bill\r\nDate: Tue, 15 Dec 2026 09:00:00 +0000\r\n\r\nAmount: 1450 INR',
      'utf8',
    );

    const viewer = createService({
      access: {
        assertOrgMember: vi.fn().mockResolvedValue({
          organization: { id: 'org-1' },
          membership: { role: 'viewer', status: 'active' },
          role: 'viewer',
          isSuperAdmin: false,
        }),
      },
      ai: { isConfigured: vi.fn().mockReturnValue(true) },
    });
    await expect(
      viewer.service.parseEml(
        'org-1',
        { originalname: 'bill.eml', mimetype: 'message/rfc822', size: sampleEml.length, buffer: sampleEml },
        memberActor,
      ),
    ).rejects.toThrow(ForbiddenException);

    const noAi = createService({ ai: { isConfigured: vi.fn().mockReturnValue(false) } });
    await expect(
      noAi.service.parseEml(
        'org-1',
        { originalname: 'bill.eml', mimetype: 'message/rfc822', size: sampleEml.length, buffer: sampleEml },
        memberActor,
      ),
    ).rejects.toThrow(ServiceUnavailableException);

    const withAi = createService({
      ai: {
        isConfigured: vi.fn().mockReturnValue(true),
        parseExpenseFromEmail: vi.fn().mockResolvedValue({
          title: 'Hetzner VPS',
          vendor: 'Hetzner',
          category: 'evil_category',
          amount: -50,
          currency: 'BTC',
          expenseDate: '2026-02-31',
          billingCycle: 'monthly',
          renewalDate: '2027-01-15',
          notes: 'Invoice #123',
        }),
      },
    });

    await expect(
      withAi.service.parseEml(
        'org-1',
        {
          originalname: 'bill.exe',
          mimetype: 'application/octet-stream',
          size: 4,
          buffer: Buffer.from([0x4d, 0x5a, 0x90, 0x00]),
        },
        memberActor,
      ),
    ).rejects.toThrow(BadRequestException);

    // Non-text binary file falls back gracefully with draft + warning instead of failing
    const binFallback = await withAi.service.parseExpenseFile(
      'org-1',
      {
        originalname: 'hetzner_invoice.xlsx',
        mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        size: 4,
        buffer: Buffer.from([0x50, 0x4b, 0x00, 0x00]),
      },
      memberActor,
    );
    expect(binFallback.draft.title).toBe('hetzner invoice');
    expect(binFallback.warnings.length).toBeGreaterThan(0);

    // PDF magic-byte file passes directly to Gemini inlineData
    const pdfBuf = Buffer.from('%PDF-1.7\nContabo 11.33 USD', 'utf8');
    const pdfParsed = await withAi.service.parseExpenseFile(
      'org-1',
      { originalname: 'invoice.pdf', mimetype: 'application/pdf', size: pdfBuf.length, buffer: pdfBuf },
      memberActor,
    );
    expect(pdfParsed.meta.attachmentUsed).toBe('invoice.pdf');

    // HTML invoice file is stripped to plain text and parsed
    const htmlBuf = Buffer.from('<html><script>x()</script><body>Invoice $12</body></html>', 'utf8');
    const htmlParsed = await withAi.service.parseExpenseFile(
      'org-1',
      { originalname: 'bill.html', mimetype: 'text/html', size: htmlBuf.length, buffer: htmlBuf },
      memberActor,
    );
    expect(htmlParsed.meta.subject).toBe('bill.html');

    const res = await withAi.service.parseEml(
      'org-1',
      { originalname: 'bill.eml', mimetype: 'message/rfc822', size: sampleEml.length, buffer: sampleEml },
      memberActor,
    );
    expect(res.draft.category).toBe('other');
    expect(res.draft.currency).toBe('INR');
    expect(res.draft.amount).toBe('');
    expect(res.draft.expenseDate).toBe('2026-12-15');
    expect(res.draft.renewalDate).toBe('2027-01-15');
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('fetches, validates, and caches USD to INR live rate with safe fallback', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      const { service } = createService({});
      fetchSpy.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          result: 'success',
          rates: { INR: 85.5 },
          time_last_update_utc: 'Tue, 30 Dec 2026 00:00:00 +0000',
        }),
      } as Response);

      const first = await service.getUsdInrRate('org-1', memberActor);
      expect(first).toMatchObject({ base: 'USD', quote: 'INR', rate: 85.5, cached: false });

      const second = await service.getUsdInrRate('org-1', memberActor);
      expect(second).toMatchObject({ base: 'USD', quote: 'INR', rate: 85.5, cached: true });
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      const fresh = createService({});
      fetchSpy.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ result: 'success', rates: { INR: -1 } }),
      } as Response);
      const fallback = await fresh.service.getUsdInrRate('org-1', memberActor);
      expect(fallback.rate).toBeNull();

      // Historical date lookup uses Frankfurter API and caches it
      const hist = createService({});
      fetchSpy.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          date: '2026-10-23',
          base: 'USD',
          rates: { INR: 84.12 },
        }),
      } as Response);
      const histFirst = await hist.service.getUsdInrRate('org-1', memberActor, '2026-10-24');
      expect(histFirst).toMatchObject({
        base: 'USD',
        quote: 'INR',
        rate: 84.12,
        requestedDate: '2026-10-24',
        effectiveDate: '2026-10-23',
        isHistorical: true,
        cached: false,
      });
      const histSecond = await hist.service.getUsdInrRate('org-1', memberActor, '2026-10-24');
      expect(histSecond.cached).toBe(true);

      // Invalid calendar date is rejected
      await expect(
        hist.service.getUsdInrRate('org-1', memberActor, '2026-02-31'),
      ).rejects.toThrow(BadRequestException);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('uploads, serves, and hides storage key for .eml receipt; rejects spoofed files and other org users', async () => {
    const uploadObject = vi.fn().mockResolvedValue({ key: 'k', url: 'u' });
    const getObject = vi.fn().mockResolvedValue({
      body: new Uint8Array(Buffer.from('From: a@b.com\r\nSubject: Bill\r\n\r\nTotal $10')),
      contentType: 'message/rfc822',
    });
    const deleteObject = vi.fn().mockResolvedValue(true);

    const { service, prisma } = createService({
      storage: {
        isConfigured: vi.fn().mockReturnValue(true),
        uploadObject,
        getObject,
        deleteObject,
      },
    });

    const emlBuf = Buffer.from('From: a@b.com\r\nSubject: Bill\r\n\r\nTotal $10', 'utf8');
    prisma.organizationExpense.findFirst.mockResolvedValueOnce({
      id: 'e1',
      organizationId: 'org-1',
      createdById: memberActor.id,
      receiptKey: null,
    });
    await expect(
      service.uploadReceipt(
        'org-1',
        'e1',
        {
          originalname: 'bad.exe',
          mimetype: 'application/octet-stream',
          size: 4,
          buffer: Buffer.from([0x4d, 0x5a, 0x90, 0x00]),
        },
        memberActor,
      ),
    ).rejects.toThrow(BadRequestException);

    // HTML receipt is allowed as download-only with safe octet-stream MIME (never executed inline)
    prisma.organizationExpense.findFirst.mockResolvedValueOnce({
      id: 'e1',
      organizationId: 'org-1',
      createdById: memberActor.id,
      receiptKey: null,
    });
    const htmlNow = new Date('2026-12-30T00:00:00.000Z');
    prisma.organizationExpense.update.mockImplementationOnce(async ({ data }: any) => ({
      id: 'e1',
      organizationId: 'org-1',
      title: 'Receipt',
      category: 'other',
      amount: new Prisma.Decimal('10.00'),
      currency: 'USD',
      expenseDate: htmlNow,
      vendor: null,
      billingCycle: 'one_time',
      renewalDate: null,
      projectId: null,
      project: null,
      paidByUserId: memberActor.id,
      paidByName: memberActor.name,
      reimbursementStatus: 'company',
      notes: null,
      receiptKey: data.receiptKey,
      receiptFileName: data.receiptFileName,
      receiptMimeType: data.receiptMimeType,
      receiptFileSize: data.receiptFileSize,
      createdById: memberActor.id,
      createdByName: memberActor.name,
      createdAt: htmlNow,
      updatedAt: htmlNow,
    }));
    const htmlReceipt = await service.uploadReceipt(
      'org-1',
      'e1',
      {
        originalname: 'invoice.html',
        mimetype: 'text/html',
        size: 20,
        buffer: Buffer.from('<html><script>bad</script></html>'),
      },
      memberActor,
    );
    expect(htmlReceipt.expense.receipt?.mimeType).toBe('application/octet-stream');

    prisma.organizationExpense.findFirst.mockResolvedValueOnce({
      id: 'e1',
      organizationId: 'org-1',
      createdById: memberActor.id,
      receiptKey: 'org-expenses/org-1/old.eml',
    });
    const now = new Date('2026-12-30T00:00:00.000Z');
    prisma.organizationExpense.update.mockImplementationOnce(async ({ data }: any) => ({
      id: 'e1',
      organizationId: 'org-1',
      title: 'Contabo VPS',
      category: 'vps',
      amount: new Prisma.Decimal('11.33'),
      currency: 'USD',
      expenseDate: now,
      vendor: 'Contabo',
      billingCycle: 'monthly',
      renewalDate: null,
      projectId: null,
      project: null,
      paidByUserId: memberActor.id,
      paidByName: memberActor.name,
      reimbursementStatus: 'company',
      notes: null,
      receiptKey: data.receiptKey,
      receiptFileName: data.receiptFileName,
      receiptMimeType: data.receiptMimeType,
      receiptFileSize: data.receiptFileSize,
      createdById: memberActor.id,
      createdByName: memberActor.name,
      createdAt: now,
      updatedAt: now,
    }));

    const uploaded = await service.uploadReceipt(
      'org-1',
      'e1',
      {
        originalname: '../contabo invoice.eml',
        mimetype: 'message/rfc822',
        size: emlBuf.length,
        buffer: emlBuf,
      },
      memberActor,
    );

    expect(uploadObject).toHaveBeenCalledTimes(2);
    expect(deleteObject).toHaveBeenCalledWith('org-expenses/org-1/old.eml');
    expect(uploaded.expense).not.toHaveProperty('receiptKey');
    expect(uploaded.expense.receipt).toEqual({
      fileName: 'contabo invoice.eml',
      mimeType: 'message/rfc822',
      fileSize: emlBuf.length,
      downloadUrl: '/api/organizations/org-1/expenses/e1/receipt',
    });

    prisma.organizationExpense.findFirst.mockResolvedValueOnce({
      receiptKey: 'org-expenses/org-1/saved.eml',
      receiptFileName: 'contabo invoice.eml',
      receiptMimeType: 'message/rfc822',
    });
    const downloaded = await service.getReceipt('org-1', 'e1', memberActor);
    expect(downloaded.contentType).toBe('message/rfc822');
    expect(downloaded.fileName).toBe('contabo invoice.eml');
  });
});
