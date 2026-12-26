import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { PrismaService } from '../../prisma/prisma.service.js';

interface ClaimedEmailJob {
  id: string;
  to_email: string;
  subject: string;
  text_body: string;
  html_body: string | null;
  attempts: number;
  max_attempts: number;
}

const POLL_INTERVAL_MS = 10_000;
const BATCH_SIZE = 5;

@Injectable()
export class MailService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private isProcessing = false;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.pollTimer = setInterval(() => {
      void this.processQueue();
    }, POLL_INTERVAL_MS);
    this.pollTimer.unref?.();
    // Drain any jobs left pending across restarts
    void this.processQueue();
  }

  onModuleDestroy(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.transporter) {
      this.transporter.close();
      this.transporter = null;
    }
  }

  private getSmtpPass(): string {
    return (
      process.env.SMTP_PASS?.trim() || process.env.SMTP_KEY?.trim() || ''
    );
  }

  isConfigured(): boolean {
    return Boolean(process.env.SMTP_USER?.trim() && this.getSmtpPass());
  }

  private getTransporter(): Transporter {
    if (!this.transporter) {
      const host = process.env.SMTP_HOST?.trim() || 'smtp-relay.brevo.com';
      const port = Number(process.env.SMTP_PORT || '587');
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        pool: true,
        maxConnections: 5,
        maxMessages: 100,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
        auth: {
          user: process.env.SMTP_USER?.trim(),
          pass: this.getSmtpPass(),
        },
      });
    }
    return this.transporter;
  }

  private parseSender(fromName?: string): { name: string; email: string } {
    const rawFrom = (
      process.env.MAIL_FROM_EMAIL ||
      process.env.EMAIL_FROM ||
      'noreply@xmiravo.com'
    ).trim();
    const match = rawFrom.match(/^\s*"?([^"<]+?)"?\s*<([^>]+)>\s*$/);
    const parsedName = match ? match[1].trim() : undefined;
    const email = (match ? match[2] : rawFrom).replace(/[\r\n<>]/g, '').trim();
    const cleanOverride = fromName?.replace(/[\r\n"<>]/g, '').trim();
    const envName = process.env.MAIL_FROM_NAME?.replace(/[\r\n"<>]/g, '').trim();
    const name = cleanOverride || envName || parsedName || 'REQly';
    return { name, email };
  }

  private resolveFromAddress(fromName?: string): string {
    const { name, email } = this.parseSender(fromName);
    return `"${name}" <${email}>`;
  }

  async sendMailWithInfo(options: {
    to: string | string[];
    subject: string;
    text: string;
    html?: string;
    fromName?: string;
    replyTo?: string;
    attachments?: Array<{
      filename: string;
      content: Buffer | string;
      contentType?: string;
    }>;
  }): Promise<{ sent: boolean; messageId?: string }> {
    if (!this.isConfigured()) {
      this.logger.warn(
        `SMTP not configured; skipped email "${options.subject}"`,
      );
      return { sent: false };
    }

    const sanitizedSubject = options.subject.replace(/[\r\n]/g, ' ').trim();
    const sanitizedReplyTo = options.replyTo
      ? options.replyTo.replace(/[\r\n]/g, '').trim()
      : undefined;

    const info = await this.getTransporter().sendMail({
      from: this.resolveFromAddress(options.fromName),
      to: Array.isArray(options.to) ? options.to.join(', ') : options.to,
      subject: sanitizedSubject,
      text: options.text,
      html: options.html,
      ...(sanitizedReplyTo ? { replyTo: sanitizedReplyTo } : {}),
      attachments: options.attachments,
    });

    return { sent: true, messageId: info.messageId };
  }

  async sendMail(options: {
    to: string;
    subject: string;
    text: string;
    html?: string;
  }): Promise<boolean> {
    const result = await this.sendMailWithInfo(options);
    return result.sent;
  }

  async enqueueEmail(options: {
    to: string;
    subject: string;
    text: string;
    html?: string;
  }): Promise<boolean> {
    const sanitizedSubject = options.subject.replace(/[\r\n]/g, ' ').trim();
    await this.prisma.emailJob.create({
      data: {
        toEmail: options.to.trim().toLowerCase(),
        subject: sanitizedSubject,
        textBody: options.text,
        htmlBody: options.html ?? null,
        status: 'pending',
        nextRunAt: new Date(),
      },
    });

    if (process.env.NODE_ENV !== 'test') {
      void this.processQueue();
    }
    return true;
  }

  async processQueue(): Promise<number> {
    if (this.isProcessing || !this.isConfigured()) {
      return 0;
    }

    this.isProcessing = true;
    let processed = 0;

    try {
      const jobs = await this.prisma.$queryRaw<ClaimedEmailJob[]>`
        WITH claimed AS (
          SELECT id
          FROM public.email_jobs
          WHERE status = 'pending' AND next_run_at <= now()
          ORDER BY next_run_at ASC
          LIMIT ${BATCH_SIZE}
          FOR UPDATE SKIP LOCKED
        )
        UPDATE public.email_jobs ej
        SET status = 'processing', attempts = ej.attempts + 1, updated_at = now()
        FROM claimed
        WHERE ej.id = claimed.id
        RETURNING ej.id, ej.to_email, ej.subject, ej.text_body, ej.html_body, ej.attempts, ej.max_attempts
      `;

      for (const job of jobs) {
        try {
          await this.sendMail({
            to: job.to_email,
            subject: job.subject,
            text: job.text_body,
            html: job.html_body ?? undefined,
          });

          // Clear body content after delivery so OTP codes do not linger in DB
          await this.prisma.emailJob.update({
            where: { id: job.id },
            data: {
              status: 'sent',
              sentAt: new Date(),
              textBody: '',
              htmlBody: null,
              lastError: null,
            },
          });
          processed += 1;
        } catch (err) {
          const message =
            err instanceof Error ? err.message.slice(0, 500) : 'SMTP send failed';
          const exhausted = job.attempts >= job.max_attempts;
          const backoffSeconds = Math.min(600, 5 * 2 ** Math.max(0, job.attempts - 1));

          await this.prisma.emailJob.update({
            where: { id: job.id },
            data: {
              status: exhausted ? 'failed' : 'pending',
              nextRunAt: exhausted
                ? new Date()
                : new Date(Date.now() + backoffSeconds * 1000),
              lastError: message,
              ...(exhausted ? { textBody: '', htmlBody: null } : {}),
            },
          });

          this.logger.warn(
            `Email job ${job.id} failed (attempt ${job.attempts}/${job.max_attempts}): ${message}`,
          );
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(`Email queue poll failed: ${msg}`);
    } finally {
      this.isProcessing = false;
    }

    return processed;
  }

  private buildOtpEmailHtml(params: {
    heading: string;
    preheader: string;
    intro: string;
    otp: string;
    codeLabel: string;
    securityNote: string;
  }): string {
    const safeOtp = String(params.otp).replace(/[^0-9A-Za-z-]/g, '');
    const year = new Date().getFullYear();

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${params.heading}</title>
</head>
<body style="margin:0;padding:0;background-color:#F6F7F9;color:#111827;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${params.preheader}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F6F7F9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background-color:#FFFFFF;border:1px solid #E5E7EB;border-radius:12px;">
          <tr>
            <td style="padding:24px 28px 16px;border-bottom:1px solid #F3F4F6;">
              <span style="font-size:20px;font-weight:700;letter-spacing:-0.4px;color:#111827;">REQ<span style="color:#EA580C;">ly</span></span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 28px 24px;">
              <h1 style="margin:0 0 12px;font-size:20px;font-weight:600;line-height:1.3;color:#111827;">${params.heading}</h1>
              <p style="margin:0 0 22px;font-size:15px;line-height:1.55;color:#4B5563;">${params.intro}</p>

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F9FAFB;border:1px solid #D1D5DB;border-radius:8px;">
                <tr>
                  <td align="center" style="padding:18px 16px;">
                    <div style="font-size:11px;font-weight:600;letter-spacing:0.8px;text-transform:uppercase;color:#6B7280;margin-bottom:8px;">${params.codeLabel}</div>
                    <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:32px;font-weight:700;letter-spacing:8px;padding-left:8px;line-height:1.2;color:#111827;">${safeOtp}</div>
                    <div style="margin-top:8px;font-size:13px;color:#6B7280;">Expires in 15 minutes</div>
                  </td>
                </tr>
              </table>

              <p style="margin:20px 0 0;font-size:13px;line-height:1.55;color:#4B5563;">
                ${params.securityNote}
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px 20px;border-top:1px solid #F3F4F6;">
              <p style="margin:0;font-size:12px;line-height:1.5;color:#6B7280;">
                &copy; ${year} REQly. This is an automated security message. Replies to this address are not monitored.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
  }

  buildOtpEmailMessage(kind: 'reset' | 'signup', otp: string): {
    subject: string;
    text: string;
    html: string;
  } {
    const safeOtp = String(otp).replace(/[^0-9A-Za-z-]/g, '');

    if (kind === 'reset') {
      return {
        subject: 'Your REQly password reset code',
        text: [
          'Reset your REQly password',
          '',
          `Your password reset code is: ${safeOtp}`,
          'This code expires in 15 minutes.',
          '',
          'If you did not request a password reset, you can ignore this email. Never share this code with anyone.',
          '',
          'REQly — This is an automated security message. Replies to this address are not monitored.',
        ].join('\n'),
        html: this.buildOtpEmailHtml({
          heading: 'Reset your REQly password',
          preheader: `Your REQly password reset code is ${safeOtp}. It expires in 15 minutes.`,
          intro: 'Enter the 6-digit code below to reset your password.',
          otp: safeOtp,
          codeLabel: 'Password reset code',
          securityNote:
            'If you did not request a password reset, you can ignore this email. Never share this code with anyone.',
        }),
      };
    }

    return {
      subject: 'Your REQly verification code',
      text: [
        'Verify your REQly email',
        '',
        `Your verification code is: ${safeOtp}`,
        'This code expires in 15 minutes.',
        '',
        'If you did not create a REQly account, you can ignore this email. Never share this code with anyone.',
        '',
        'REQly — This is an automated security message. Replies to this address are not monitored.',
      ].join('\n'),
      html: this.buildOtpEmailHtml({
        heading: 'Verify your REQly email',
        preheader: `Your REQly verification code is ${safeOtp}. It expires in 15 minutes.`,
        intro: 'Enter the 6-digit code below to verify your email address and activate your account.',
        otp: safeOtp,
        codeLabel: 'Verification code',
        securityNote:
          'If you did not create a REQly account, you can ignore this email. Never share this code with anyone.',
      }),
    };
  }

  async sendOtpEmail(to: string, otp: string): Promise<boolean> {
    const msg = this.buildOtpEmailMessage('reset', otp);
    return this.enqueueEmail({ to, ...msg });
  }

  async sendSignupOtpEmail(to: string, otp: string): Promise<boolean> {
    const msg = this.buildOtpEmailMessage('signup', otp);
    return this.enqueueEmail({ to, ...msg });
  }
}
