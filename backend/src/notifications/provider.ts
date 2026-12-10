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

export function createDevNotificationProvider(): NotificationProvider {
  const outbox: OutboxMessage[] = [];

  return {
    async sendSms(to: string, body: string): Promise<void> {
      const msg: OutboxMessage = {
        id: crypto.randomUUID(),
        channel: 'SMS',
        to,
        body,
        createdAt: new Date().toISOString(),
      };
      outbox.unshift(msg);
      console.log(`[DEV SMS] to=${to} body=${body}`);
    },
    async sendEmail(to: string, subject: string, body: string, htmlBody?: string): Promise<void> {
      const msg: OutboxMessage = {
        id: crypto.randomUUID(),
        channel: 'EMAIL',
        to,
        subject,
        body,
        textBody: body,
        htmlBody,
        createdAt: new Date().toISOString(),
      };
      outbox.unshift(msg);
      console.log(`[DEV EMAIL] to=${to} subject=${subject} body=${body}`);
    },
    listOutbox(): OutboxMessage[] {
      return outbox.slice(0, 100);
    },
  };
}
