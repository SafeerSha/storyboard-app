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
  const origEnv = {
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    SMTP_KEY: process.env.SMTP_KEY,
    MAIL_FROM_NAME: process.env.MAIL_FROM_NAME,
    MAIL_FROM_EMAIL: process.env.MAIL_FROM_EMAIL,
    EMAIL_FROM: process.env.EMAIL_FROM,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SMTP_USER = 'test@example.com';
    process.env.SMTP_PASS = 'app-password';
    delete process.env.SMTP_KEY;
    delete process.env.MAIL_FROM_NAME;
    delete process.env.MAIL_FROM_EMAIL;
    delete process.env.EMAIL_FROM;
    service = new MailService(prismaMock as any);
  });

  afterEach(() => {
    service.onModuleDestroy();
    for (const [key, value] of Object.entries(origEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('sendSignupOtpEmail enqueues a pending job without blocking on SMTP', async () => {
    const ok = await service.sendSignupOtpEmail('New@Example.com', '123456');
    expect(ok).toBe(true);
    expect(prismaMock.emailJob.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        toEmail: 'new@example.com',
        status: 'pending',
        subject: 'Your REQly verification code',
      }),
    });
  });

  it('sendOtpEmail uses light transactional HTML synced with text/plain and no links or tracking', async () => {
    await service.sendOtpEmail('user@example.com', '654321');
    const data = prismaMock.emailJob.create.mock.calls[0][0].data;

    expect(data.subject).toBe('Your REQly password reset code');
    expect(data.textBody).toContain('654321');
    expect(data.textBody).toContain('15 minutes');
    expect(data.textBody).toContain('did not request a password reset');

    expect(data.htmlBody).toContain('654321');
    expect(data.htmlBody).toContain('15 minutes');
    expect(data.htmlBody).toContain('did not request a password reset');
    expect(data.htmlBody).toContain('#FFFFFF');
    expect(data.htmlBody).toContain('#F6F7F9');
    expect(data.htmlBody).not.toContain('#080706');
    expect(data.htmlBody).not.toContain('#12100E');
    expect(data.htmlBody).not.toMatch(/<a\b/i);
    expect(data.htmlBody).not.toMatch(/<img\b/i);
  });

  it('sends via SMTP with default REQly <noreply@xmiravo.com> and no Reply-To or bulk headers', async () => {
    const sendMailMock = vi.fn().mockResolvedValue({ messageId: '<msg-1>' });
    vi.spyOn(service as any, 'getTransporter').mockReturnValue({
      sendMail: sendMailMock,
    });

    const res = await service.sendMailWithInfo({
      to: 'user@example.com',
      subject: 'Your REQly password reset code',
      text: 'Code: 123456',
      html: '<p>Code: 123456</p>',
    });

    expect(res).toEqual({ sent: true, messageId: '<msg-1>' });
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    const payload = sendMailMock.mock.calls[0][0];
    expect(payload.from).toBe('"REQly" <noreply@xmiravo.com>');
    expect(payload.replyTo).toBeUndefined();
    expect(payload.headers).toBeUndefined();
  });

  it('honors MAIL_FROM_NAME and MAIL_FROM_EMAIL and accepts SMTP_KEY fallback', () => {
    delete process.env.SMTP_PASS;
    process.env.SMTP_KEY = 'brevo-smtp-key';
    process.env.MAIL_FROM_NAME = 'REQly Security';
    process.env.MAIL_FROM_EMAIL = 'no-reply@xmiravo.com';

    expect(service.isConfigured()).toBe(true);
    const sender = (service as any).resolveFromAddress();
    expect(sender).toBe('"REQly Security" <no-reply@xmiravo.com>');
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
