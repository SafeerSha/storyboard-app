import { Injectable, Logger } from '@nestjs/common';
import nodemailer from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  isConfigured(): boolean {
    return Boolean(
      process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS,
    );
  }

  async sendMail(options: {
    to: string;
    subject: string;
    text: string;
    html?: string;
  }): Promise<boolean> {
    if (!this.isConfigured()) {
      this.logger.warn(
        `SMTP not configured; skipped email "${options.subject}"`,
      );
      return false;
    }

    const port = Number(process.env.SMTP_PORT || '587');
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });

    await transporter.sendMail({
      from: process.env.EMAIL_FROM || process.env.SMTP_USER,
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html,
    });

    return true;
  }

  async sendOtpEmail(to: string, otp: string): Promise<boolean> {
    return this.sendMail({
      to,
      subject: 'REQly — Your Password Reset Code',
      text: `Your REQly verification code is: ${otp}\n\nThis code expires in 15 minutes.`,
      html: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#09090B;color:#F4F4F5;border-radius:12px;border:1px solid #27272A;">
        <h2 style="margin:0 0 12px;color:#CCA038;">REQly Verification Code</h2>
        <p style="margin:0 0 16px;color:#D4D4D8;">Use the code below to reset your password. It expires in 15 minutes.</p>
        <div style="font-size:28px;font-weight:700;letter-spacing:6px;padding:14px 20px;background:#141417;border:1px solid rgba(204,160,56,0.4);border-radius:8px;text-align:center;color:#E8C97E;">${otp}</div>
      </div>`,
    });
  }
}
