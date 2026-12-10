import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';

interface OutboxMsg {
  id: string;
  channel: 'SMS' | 'EMAIL';
  to: string;
  subject?: string;
  body: string;
  textBody?: string;
  htmlBody?: string;
  createdAt: string;
}

export default function DevOutboxPage() {
  const { t } = useTranslation();
  const [messages, setMessages] = useState<OutboxMsg[]>([]);

  useEffect(() => {
    void apiFetch<{ messages: OutboxMsg[] }>('/dev/outbox')
      .then((res) => setMessages(res.messages))
      .catch(() => {});
  }, []);

  return (
    <section aria-labelledby="outbox-heading">
      <h1 id="outbox-heading">{t('outbox.heading')}</h1>
      {messages.length === 0 ? (
        <p>{t('outbox.empty')}</p>
      ) : (
        <div className="card-grid">
          {messages.map((m) => (
            <article key={m.id} className="card">
              <h2>{m.channel}</h2>
              <p>{m.to}</p>
              {m.subject && <p>{m.subject}</p>}
              <p>{m.textBody ?? m.body}</p>
              {m.htmlBody && <p><small>Accessible HTML + plain-text part included</small></p>}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
