import type { Pool } from 'pg';
import type { NotificationProvider } from './provider.js';

export type NotificationEventType =
  | 'OTP_OR_RESET'
  | 'UDID_SUBMITTED'
  | 'UDID_DECISION'
  | 'UDID_EXPIRY'
  | 'INQUIRY_NEW'
  | 'INQUIRY_REMINDER'
  | 'INQUIRY_ACCEPTED'
  | 'INQUIRY_DECLINED_OR_EXPIRED'
  | 'REPORT_STATUS'
  | 'SUSPENSION_OR_APPEAL'
  | 'ADMIN_OVERDUE';

export interface EventChannelSpec {
  inApp: boolean;
  email: boolean;
  sms: boolean;
  mandatory: boolean;
  smsOptOutAllowed?: boolean;
}

/**
 * SRS 5.3 Notification Matrix + IF-NOT-02.
 */
export const SRS_NOTIFICATION_MATRIX: Record<NotificationEventType, EventChannelSpec> = {
  OTP_OR_RESET: { inApp: false, email: true, sms: true, mandatory: true },
  UDID_SUBMITTED: { inApp: true, email: true, sms: false, mandatory: false },
  UDID_DECISION: { inApp: true, email: true, sms: true, mandatory: true },
  UDID_EXPIRY: { inApp: true, email: true, sms: true, mandatory: true },
  INQUIRY_NEW: { inApp: true, email: true, sms: true, mandatory: false, smsOptOutAllowed: true },
  INQUIRY_REMINDER: { inApp: true, email: true, sms: false, mandatory: false },
  INQUIRY_ACCEPTED: { inApp: true, email: true, sms: true, mandatory: false },
  INQUIRY_DECLINED_OR_EXPIRED: { inApp: true, email: true, sms: false, mandatory: false },
  REPORT_STATUS: { inApp: true, email: true, sms: false, mandatory: true },
  SUSPENSION_OR_APPEAL: { inApp: true, email: true, sms: true, mandatory: true },
  ADMIN_OVERDUE: { inApp: true, email: true, sms: false, mandatory: true },
};

/**
 * DLT-compliant SMS templates (IF-NOT-03): never include UDID numbers or revealed contact details.
 */
export const DLT_SMS_TEMPLATES: Record<string, (vars: Record<string, string>) => string> = {
  INQUIRY_NEW: (v) =>
    `Divyang Marketplace: New ${v.needType ?? 'buyer'} inquiry received for ${v.listingTitle ?? 'your profile'}. Log in to respond within 7 days.`,
  INQUIRY_ACCEPTED: (v) =>
    `Divyang Marketplace: Inquiry ${v.inquiryRef ?? ''} accepted. Log in to view shared details safely.`,
  SUSPENSION_OR_APPEAL: (v) =>
    `Divyang Marketplace notice: Your inquiry or account status was updated (${v.reason ?? 'policy review'}). Log in for details.`,
};

export function renderAccessibleEmail(subject: string, heading: string, bodyParagraphs: string[]) {
  const escapedHeading = heading.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const htmlParagraphs = bodyParagraphs
    .map((p) => `<p>${p.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
    .join('\n');
  const htmlBody = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>${escapedHeading}</title></head>
<body>
  <main role="main">
    <h1>${escapedHeading}</h1>
    ${htmlParagraphs}
    <hr />
    <p><small>Divyang Talent &amp; Enterprise Marketplace — Payments and delivery are agreed directly between buyer and seller.</small></p>
  </main>
</body>
</html>`;
  const textBody = `${heading}\n\n${bodyParagraphs.join('\n\n')}\n\n---\n${subject}`;
  return { htmlBody, textBody };
}

export interface RetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
}

export async function deliverWithRetry(
  fn: () => Promise<void>,
  opts: RetryOptions = {},
): Promise<{ ok: true; attempts: number } | { ok: false; attempts: number; error: string }> {
  const maxRetries = opts.maxRetries ?? 3;
  const baseDelayMs = opts.baseDelayMs ?? 10;

  let attempts = 0;
  let lastError = 'Unknown delivery failure';

  while (attempts < maxRetries) {
    attempts++;
    try {
      await fn();
      return { ok: true, attempts };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (attempts < maxRetries && baseDelayMs > 0) {
        const delay = baseDelayMs * 2 ** (attempts - 1);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
  return { ok: false, attempts, error: lastError };
}

export async function dispatchNotification(
  pool: Pool,
  provider: NotificationProvider,
  input: {
    userId: string;
    event: NotificationEventType;
    email?: string | null;
    mobile?: string | null;
    subject: string;
    heading: string;
    paragraphs: string[];
    smsVars?: Record<string, string>;
    payload?: Record<string, unknown>;
    retryOpts?: RetryOptions;
  },
): Promise<void> {
  const spec = SRS_NOTIFICATION_MATRIX[input.event];
  let emailOn = spec.email;
  let smsOn = spec.sms;
  let inAppOn = spec.inApp;

  if (!spec.mandatory) {
    const prefRes = await pool.query<{
      email_enabled: boolean;
      sms_enabled: boolean;
      in_app_enabled: boolean;
    }>(
      'SELECT email_enabled, sms_enabled, in_app_enabled FROM notification_preferences WHERE user_id = $1 AND event = $2',
      [input.userId, input.event],
    );
    const pref = prefRes.rows[0];
    if (pref) {
      emailOn = spec.email && pref.email_enabled;
      smsOn = spec.sms && pref.sms_enabled;
      inAppOn = spec.inApp && pref.in_app_enabled;
    }
  }

  let fallbackTriggered = false;

  if (emailOn && input.email) {
    const { htmlBody, textBody } = renderAccessibleEmail(input.subject, input.heading, input.paragraphs);
    const res = await deliverWithRetry(
      () => provider.sendEmail(input.email!, input.subject, textBody, htmlBody),
      input.retryOpts,
    );
    await pool.query(
      'INSERT INTO notifications (user_id, event, channel, status, payload) VALUES ($1, $2, $3, $4, $5::jsonb)',
      [
        input.userId,
        input.event,
        'EMAIL',
        res.ok ? 'SENT' : 'UNDELIVERABLE',
        JSON.stringify({ ...(input.payload ?? {}), attempts: res.attempts }),
      ],
    ).catch(() => {});
    if (!res.ok) fallbackTriggered = true;
  }

  if (smsOn && input.mobile) {
    const tmpl = DLT_SMS_TEMPLATES[input.event];
    const smsText = tmpl ? tmpl(input.smsVars ?? {}) : input.paragraphs[0] ?? input.subject;
    const res = await deliverWithRetry(() => provider.sendSms(input.mobile!, smsText), input.retryOpts);
    await pool.query(
      'INSERT INTO notifications (user_id, event, channel, status, payload) VALUES ($1, $2, $3, $4, $5::jsonb)',
      [
        input.userId,
        input.event,
        'SMS',
        res.ok ? 'SENT' : 'UNDELIVERABLE',
        JSON.stringify({ ...(input.payload ?? {}), attempts: res.attempts }),
      ],
    ).catch(() => {});
    if (!res.ok) fallbackTriggered = true;
  }

  if (inAppOn || fallbackTriggered) {
    await pool.query(
      'INSERT INTO notifications (user_id, event, channel, status, payload) VALUES ($1, $2, $3, $4, $5::jsonb)',
      [
        input.userId,
        input.event,
        'IN_APP',
        'SENT',
        JSON.stringify({ ...(input.payload ?? {}), fallback: fallbackTriggered }),
      ],
    ).catch(() => {});
  }
}
