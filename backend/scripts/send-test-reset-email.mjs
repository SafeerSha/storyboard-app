import { MailService } from '../dist/common/services/mail.service.js';

const to = process.argv[2]?.trim();
const otp = process.argv[3]?.trim() || String(Math.floor(100000 + Math.random() * 900000));

if (!to || !to.includes('@')) {
  console.error('Usage: node --env-file=.env scripts/send-test-reset-email.mjs <recipient@example.com> [6-digit-code]');
  process.exit(1);
}

const mail = new MailService({});
if (!mail.isConfigured()) {
  console.error('SMTP is not configured. Set SMTP_USER and SMTP_PASS (or SMTP_KEY) in backend/.env.');
  process.exit(1);
}

const msg = mail.buildOtpEmailMessage('reset', otp);
const result = await mail.sendMailWithInfo({ to, ...msg });
mail.onModuleDestroy();

const smtpHost = process.env.SMTP_HOST?.trim() || 'smtp-relay.brevo.com';
console.log(`Sent test password reset email via ${smtpHost}:`, result);
