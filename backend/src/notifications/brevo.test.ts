import { describe, expect, it, vi } from 'vitest';
import { createBrevoNotificationProvider } from './provider.js';

describe('Brevo Transactional Email Provider', () => {
  it('posts sender PRISM, recipient, subject, textContent, and htmlContent to Brevo v3 API', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ messageId: '<prism-msg-1@brevo.com>' }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      }),
    ) as unknown as typeof fetch;

    const provider = createBrevoNotificationProvider(
      {
        apiKey: 'xkeysib-test-key',
        senderName: 'PRISM',
        senderEmail: 'support.urbancloud@gmail.com',
      },
      fetchMock,
    );

    await provider.sendEmail('user@example.com', 'Your PRISM Verification Code', 'Your OTP is 482910');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = (fetchMock as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['api-key']).toBe('xkeysib-test-key');

    const payload = JSON.parse(String(init.body)) as {
      sender: { name: string; email: string };
      to: Array<{ email: string }>;
      subject: string;
      textContent: string;
      htmlContent: string;
    };
    expect(payload.sender).toEqual({ name: 'PRISM', email: 'support.urbancloud@gmail.com' });
    expect(payload.to).toEqual([{ email: 'user@example.com' }]);
    expect(payload.subject).toBe('Your PRISM Verification Code');
    expect(payload.textContent).toBe('Your OTP is 482910');
    expect(payload.htmlContent).toContain('Your OTP is 482910');
    expect(provider.listOutbox()[0]?.channel).toBe('EMAIL');
  });

  it('surfaces an actionable error when Brevo rejects an unauthorized IP', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ code: 'unauthorized', message: 'We have detected an unrecognised IP address' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      }),
    ) as unknown as typeof fetch;

    const provider = createBrevoNotificationProvider(
      {
        apiKey: 'xkeysib-test-key',
        senderEmail: 'support.urbancloud@gmail.com',
      },
      fetchMock,
    );

    await expect(provider.sendEmail('user@example.com', 'OTP', 'Code 123456')).rejects.toThrow(
      /Brevo rejected this server IP/i,
    );
  });

  it('surfaces a clear error on 403 missing scope errors', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ code: 'permission_denied', message: 'Missing transactional scope' }), {
        status: 403,
        headers: { 'content-type': 'application/json' },
      }),
    ) as unknown as typeof fetch;

    const provider = createBrevoNotificationProvider(
      {
        apiKey: 'xkeysib-test-key',
        senderEmail: 'support.urbancloud@gmail.com',
      },
      fetchMock,
    );

    await expect(provider.sendEmail('user@example.com', 'OTP', 'Code 123456')).rejects.toThrow(
      /Brevo API key permission error/i,
    );
  });
});
