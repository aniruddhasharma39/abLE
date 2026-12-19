import nodemailer from 'nodemailer';

export interface OutboxMessage {
  id: string;
  channel: 'SMS' | 'EMAIL';
  to: string;
  subject?: string;
  body: string;
  htmlBody?: string;
  textBody?: string;
  createdAt: string;
}

export interface NotificationProvider {
  sendSms(to: string, body: string): Promise<void>;
  sendEmail(to: string, subject: string, body: string, htmlBody?: string): Promise<void>;
  listOutbox(): OutboxMessage[];
}

export interface BrevoProviderConfig {
  apiKey?: string;
  senderEmail: string;
  senderName?: string;
  apiBaseUrl?: string;
  smtpKey?: string;
  smtpLogin?: string;
  smtpHost?: string;
  smtpPort?: number;
}

function createOutboxRecorder() {
  const outbox: OutboxMessage[] = [];
  return {
    push(entry: Omit<OutboxMessage, 'id' | 'createdAt'>): void {
      outbox.unshift({
        id: crypto.randomUUID(),
        ...entry,
        createdAt: new Date().toISOString(),
      });
    },
    list(): OutboxMessage[] {
      return outbox.slice(0, 100);
    },
  };
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function wrapPlainTextAsHtml(subject: string, body: string): string {
  const paragraphs = body
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block.trim()).replace(/\n/g, '<br />')}</p>`)
    .join('\n');
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>${escapeHtml(subject)}</title></head>
<body><main role="main">${paragraphs}</main></body>
</html>`;
}

export function createDevNotificationProvider(): NotificationProvider {
  const outbox = createOutboxRecorder();

  return {
    async sendSms(to: string, body: string): Promise<void> {
      outbox.push({ channel: 'SMS', to, body });
      console.log(`[DEV SMS] to=${to} body=${body}`);
    },
    async sendEmail(to: string, subject: string, body: string, htmlBody?: string): Promise<void> {
      outbox.push({ channel: 'EMAIL', to, subject, body, textBody: body, htmlBody });
      console.log(`[DEV EMAIL] to=${to} subject=${subject} body=${body}`);
    },
    listOutbox(): OutboxMessage[] {
      return outbox.list();
    },
  };
}

export function createBrevoNotificationProvider(
  config: BrevoProviderConfig,
  fetchImpl: typeof fetch = fetch,
): NotificationProvider {
  const outbox = createOutboxRecorder();
  const baseUrl = (config.apiBaseUrl ?? 'https://api.brevo.com').replace(/\/$/, '');
  const senderName = config.senderName?.trim() || 'PRISM';
  const senderEmail = config.senderEmail.trim();
  const hasSmtp = Boolean(config.smtpLogin?.trim() && config.smtpKey?.trim());
  const smtpTransporter = hasSmtp
    ? nodemailer.createTransport({
        host: config.smtpHost ?? 'smtp-relay.brevo.com',
        port: config.smtpPort ?? 587,
        secure: (config.smtpPort ?? 587) === 465,
        auth: {
          user: config.smtpLogin!.trim(),
          pass: config.smtpKey!.trim(),
        },
      })
    : null;

  const sendViaSmtp = async (to: string, subject: string, body: string, resolvedHtml: string): Promise<string> => {
    if (!smtpTransporter) {
      throw new Error('Brevo SMTP credentials (BREVO_SMTP_LOGIN + BREVO_SMTP_KEY) are not configured.');
    }
    const info = await smtpTransporter.sendMail({
      from: `"${senderName}" <${senderEmail}>`,
      to: to.trim(),
      subject,
      text: body,
      html: resolvedHtml,
    });
    return String(info.messageId ?? 'smtp-ok');
  };

  return {
    async sendSms(to: string, body: string): Promise<void> {
      outbox.push({ channel: 'SMS', to, body });
      console.log(`[DEV SMS] to=${to} body=${body}`);
    },
    async sendEmail(to: string, subject: string, body: string, htmlBody?: string): Promise<void> {
      const resolvedHtml = htmlBody ?? wrapPlainTextAsHtml(subject, body);

      if (!config.apiKey?.trim()) {
        const messageId = await sendViaSmtp(to, subject, body, resolvedHtml);
        outbox.push({ channel: 'EMAIL', to, subject, body, textBody: body, htmlBody: resolvedHtml });
        console.log(`[BREVO SMTP] to=${to} subject=${subject} messageId=${messageId}`);
        return;
      }

      const response = await fetchImpl(`${baseUrl}/v3/smtp/email`, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'api-key': config.apiKey,
        },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          to: [{ email: to.trim() }],
          subject,
          textContent: body,
          htmlContent: resolvedHtml,
        }),
        signal: AbortSignal.timeout(10_000),
      });

      if (!response.ok) {
        let detail = response.statusText || 'Unknown Brevo API error';
        try {
          const payload = (await response.json()) as { message?: string; code?: string };
          if (payload.message) detail = payload.message;
          else if (payload.code) detail = payload.code;
        } catch {
          const rawText = await response.text().catch(() => '');
          if (rawText) detail = rawText;
        }

        if (smtpTransporter && response.status === 401 && /ip|unauthori[sz]ed|unrecogni[sz]ed/i.test(detail)) {
          const messageId = await sendViaSmtp(to, subject, body, resolvedHtml);
          outbox.push({ channel: 'EMAIL', to, subject, body, textBody: body, htmlBody: resolvedHtml });
          console.log(`[BREVO SMTP FALLBACK] to=${to} subject=${subject} messageId=${messageId}`);
          return;
        }

        if (response.status === 401 && /ip|unauthori[sz]ed|unrecogni[sz]ed/i.test(detail)) {
          throw new Error(
            `Brevo rejected this server IP (${detail}). Authorize this machine's public IP or deactivate IP blocking for API keys in Brevo Security settings.`,
          );
        }
        if (response.status === 403) {
          throw new Error(
            `Brevo API key permission error (${detail}). Ensure the PRISM API key has Transactional Email / SMTP scope enabled.`,
          );
        }
        throw new Error(`Brevo email delivery failed (${response.status}): ${detail}`);
      }

      let messageId = 'ok';
      try {
        const okJson = (await response.json()) as { messageId?: string };
        if (okJson.messageId) messageId = okJson.messageId;
      } catch {
        // Ignore empty response body when HTTP status is 2xx
      }

      outbox.push({ channel: 'EMAIL', to, subject, body, textBody: body, htmlBody: resolvedHtml });
      console.log(`[BREVO EMAIL] to=${to} subject=${subject} messageId=${messageId}`);
    },
    listOutbox(): OutboxMessage[] {
      return outbox.list();
    },
  };
}
