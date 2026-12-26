import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MailService } from './mail.service.js';

describe('MailService queue', () => {
  const prismaMock = {
    emailJob: {
      create: vi.fn().mockResolvedValue({ id: 'job-1' }),
      update: vi.fn().mockResolvedValue({}),
    },
    $queryRaw: vi.fn(),
  };

  let service: MailService;
  const origUser = process.env.SMTP_USER;
  const origPass = process.env.SMTP_PASS;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SMTP_USER = 'test@example.com';
    process.env.SMTP_PASS = 'app-password';
    service = new MailService(prismaMock as any);
  });

  afterEach(() => {
    service.onModuleDestroy();
    process.env.SMTP_USER = origUser;
    process.env.SMTP_PASS = origPass;
  });

  it('sendSignupOtpEmail enqueues a pending job without blocking on SMTP', async () => {
    const ok = await service.sendSignupOtpEmail('New@Example.com', '123456');
    expect(ok).toBe(true);
    expect(prismaMock.emailJob.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        toEmail: 'new@example.com',
        status: 'pending',
        subject: 'REQly — Verify Your Email Address',
      }),
    });
  });

  it('processQueue delivers claimed job and clears body content afterward', async () => {
    prismaMock.$queryRaw.mockResolvedValue([
      {
        id: 'job-1',
        to_email: 'user@example.com',
        subject: 'Verify',
        text_body: 'Code 123456',
        html_body: '<p>Code 123456</p>',
        attempts: 1,
        max_attempts: 5,
      },
    ]);
    const sendSpy = vi.spyOn(service, 'sendMail').mockResolvedValue(true);

    const processed = await service.processQueue();
    expect(processed).toBe(1);
    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(prismaMock.emailJob.update).toHaveBeenCalledWith({
      where: { id: 'job-1' },
      data: expect.objectContaining({
        status: 'sent',
        textBody: '',
        htmlBody: null,
        lastError: null,
      }),
    });
  });

  it('processQueue retries failed job with exponential backoff', async () => {
    prismaMock.$queryRaw.mockResolvedValue([
      {
        id: 'job-2',
        to_email: 'user@example.com',
        subject: 'Verify',
        text_body: 'Code 123456',
        html_body: '<p>Code 123456</p>',
        attempts: 1,
        max_attempts: 5,
      },
    ]);
    vi.spyOn(service, 'sendMail').mockRejectedValue(new Error('421 Temporary failure'));

    const processed = await service.processQueue();
    expect(processed).toBe(0);
    expect(prismaMock.emailJob.update).toHaveBeenCalledWith({
      where: { id: 'job-2' },
      data: expect.objectContaining({
        status: 'pending',
        lastError: '421 Temporary failure',
      }),
    });
  });
});
