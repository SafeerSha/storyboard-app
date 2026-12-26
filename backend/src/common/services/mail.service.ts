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

  private isBrevoConfigured(): boolean {
    return Boolean(process.env.BREVO_API_KEY?.trim());
  }

  isConfigured(): boolean {
    return (
      this.isBrevoConfigured() ||
      Boolean(process.env.SMTP_USER && process.env.SMTP_PASS)
    );
  }

  private getTransporter(): Transporter {
    if (!this.transporter) {
      const host = process.env.SMTP_HOST?.trim() || 'smtp.zoho.in';
      const port = Number(process.env.SMTP_PORT || '465');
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
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });
    }
    return this.transporter;
  }

  private parseSender(fromName?: string): { name: string; email: string } {
    const rawFrom = (
      process.env.EMAIL_FROM ||
      process.env.SMTP_USER ||
      'no-reply@xmiravo.com'
    ).trim();
    const match = rawFrom.match(/^\s*"?([^"<]+?)"?\s*<([^>]+)>\s*$/);
    const parsedName = match ? match[1].trim() : undefined;
    const email = (match ? match[2] : rawFrom).replace(/[\r\n<>]/g, '').trim();
    const cleanOverride = fromName?.replace(/[\r\n"<>]/g, '').trim();
    const name =
      cleanOverride ||
      parsedName ||
      process.env.BREVO_SENDER_NAME?.trim() ||
      'REQly';
    return { name, email };
  }

  private resolveFromAddress(fromName?: string): string | undefined {
    const rawFrom = (process.env.EMAIL_FROM || process.env.SMTP_USER || '').trim();
    if (!rawFrom) return undefined;
    if (!fromName) return rawFrom;
    const cleanName = fromName.replace(/[\r\n"<>]/g, '').trim();
    if (!cleanName) return rawFrom;
    const emailMatch = rawFrom.match(/<([^>]+)>/);
    const emailAddress = emailMatch ? emailMatch[1].trim() : rawFrom;
    return `"${cleanName}" <${emailAddress}>`;
  }

  private async sendViaBrevo(options: {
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
    const apiKey = process.env.BREVO_API_KEY?.trim();
    if (!apiKey) {
      throw new Error('BREVO_API_KEY is not configured.');
    }

    const recipients = (Array.isArray(options.to) ? options.to : [options.to])
      .map((email) => email.trim())
      .filter(Boolean)
      .map((email) => ({ email }));

    const payload: Record<string, unknown> = {
      sender: this.parseSender(options.fromName),
      to: recipients,
      subject: options.subject,
    };

    if (options.html) payload.htmlContent = options.html;
    if (options.text) payload.textContent = options.text;
    if (options.replyTo) payload.replyTo = { email: options.replyTo };
    if (options.attachments && options.attachments.length > 0) {
      payload.attachment = options.attachments.map((att) => ({
        name: att.filename.replace(/[\r\n]/g, '').trim(),
        content: Buffer.isBuffer(att.content)
          ? att.content.toString('base64')
          : Buffer.from(att.content).toString('base64'),
      }));
    }

    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': apiKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });

    const rawBody = await res.text();
    if (!res.ok) {
      throw new Error(
        `Brevo API error (${res.status}): ${rawBody.slice(0, 300)}`,
      );
    }

    let messageId: string | undefined;
    try {
      const parsed = JSON.parse(rawBody) as { messageId?: string };
      messageId = parsed.messageId;
    } catch {
      // Non-JSON 2xx response is still considered accepted
    }

    return { sent: true, messageId };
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
        `Email provider not configured; skipped email "${options.subject}"`,
      );
      return { sent: false };
    }

    const sanitizedSubject = options.subject.replace(/[\r\n]/g, ' ').trim();
    const sanitizedReplyTo = options.replyTo
      ? options.replyTo.replace(/[\r\n]/g, '').trim()
      : undefined;

    if (this.isBrevoConfigured()) {
      return this.sendViaBrevo({
        ...options,
        subject: sanitizedSubject,
        replyTo: sanitizedReplyTo,
      });
    }

    const info = await this.getTransporter().sendMail({
      from: this.resolveFromAddress(options.fromName),
      to: Array.isArray(options.to) ? options.to.join(', ') : options.to,
      subject: sanitizedSubject,
      text: options.text,
      html: options.html,
      replyTo: sanitizedReplyTo,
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
    eyebrow: string;
    heading: string;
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
<body style="margin:0;padding:0;background-color:#080706;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#080706;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background-color:#12100E;border:1px solid #26211D;border-radius:16px;overflow:hidden;">
          <!-- Header -->
          <tr>
            <td style="padding:24px 28px 20px;border-bottom:1px solid #26211D;background-color:#0E0C0A;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="middle">
                    <span style="font-size:22px;font-weight:800;letter-spacing:-0.5px;color:#FFFFFF;">REQ<span style="color:#F97316;">ly</span></span>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:rgba(249,115,22,0.12);border:1px solid rgba(249,115,22,0.28);font-size:10px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:#FDBA74;">${params.eyebrow}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding:28px 28px 24px;">
              <h1 style="margin:0 0 10px;font-size:20px;font-weight:700;line-height:1.3;color:#FFFFFF;letter-spacing:-0.3px;">${params.heading}</h1>
              <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#A8A29E;">${params.intro}</p>

              <!-- OTP Box -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#1A1614;border:1px solid rgba(249,115,22,0.38);border-radius:12px;">
                <tr>
                  <td align="center" style="padding:20px 18px;">
                    <div style="font-size:10px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#A8A29E;margin-bottom:10px;">${params.codeLabel}</div>
                    <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:32px;font-weight:800;letter-spacing:8px;padding-left:8px;line-height:1.2;color:#FB923C;-webkit-user-select:all;-moz-user-select:all;-ms-user-select:all;user-select:all;">${safeOtp}</div>
                    <div style="margin-top:12px;font-size:11px;color:#A8A29E;">
                      Tap or click the code to select &amp; copy &nbsp;&bull;&nbsp; <span style="color:#E7E5E4;font-weight:600;">Expires in 15 minutes</span>
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Security Notice -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;background-color:#0E0C0A;border:1px solid #26211D;border-radius:10px;">
                <tr>
                  <td style="padding:12px 14px;font-size:12px;line-height:1.5;color:#A8A29E;">
                    <strong style="color:#E7E5E4;">Security note:</strong> ${params.securityNote}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:18px 28px 22px;border-top:1px solid #26211D;background-color:#0E0C0A;">
              <p style="margin:0 0 6px;font-size:12px;line-height:1.5;color:#A8A29E;">
                From first requirement to final delivery &mdash; plan, review, and ship together.
              </p>
              <p style="margin:0;font-size:11px;line-height:1.5;color:#78716C;">
                &copy; ${year} REQly. All rights reserved. This is an automated security email &mdash; please do not reply directly.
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

  async sendOtpEmail(to: string, otp: string): Promise<boolean> {
    return this.enqueueEmail({
      to,
      subject: 'REQly — Your Password Reset Code',
      text: `REQly Password Reset Code\n\nYour 6-digit verification code is: ${otp}\nThis code expires in 15 minutes.\n\nSecurity note: If you did not request a password reset, you can safely ignore this email. Never share this code with anyone.\n\n—\nREQly — From first requirement to final delivery — plan, review, and ship together.`,
      html: this.buildOtpEmailHtml({
        eyebrow: 'Security',
        heading: 'Reset your REQly password',
        intro: 'Use the 6-digit verification code below to reset your password and regain access to your account.',
        otp,
        codeLabel: 'Password Reset Code',
        securityNote: "If you didn't request a password reset, you can safely ignore this email. Never share this code with anyone.",
      }),
    });
  }

  async sendSignupOtpEmail(to: string, otp: string): Promise<boolean> {
    return this.enqueueEmail({
      to,
      subject: 'REQly — Verify Your Email Address',
      text: `Welcome to REQly!\n\nYour 6-digit email verification code is: ${otp}\nThis code expires in 15 minutes.\n\nSecurity note: If you didn't create a REQly account, you can safely ignore this email. Never share this code with anyone.\n\n—\nREQly — From first requirement to final delivery — plan, review, and ship together.`,
      html: this.buildOtpEmailHtml({
        eyebrow: 'Account Verification',
        heading: 'Verify your REQly email',
        intro: 'Welcome to REQly! Enter the 6-digit verification code below to activate your account and get started.',
        otp,
        codeLabel: 'Verification Code',
        securityNote: "If you didn't create a REQly account, you can safely ignore this email. Never share this code with anyone.",
      }),
    });
  }
}
