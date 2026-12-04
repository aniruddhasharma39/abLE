/**
 * EmailProvider interface + ConsoleEmailProvider dev adapter (ADR-009, no mail catcher).
 */
export function createConsoleEmailProvider({ logger = console, sink = null } = {}) {
  return {
    async sendOtp({ to, otp, purpose }) {
      const payload = { channel: 'email', to, otp, purpose };
      if (sink) {
        sink.push(payload);
      } else {
        logger.info(`[DEV EMAIL] to=${to} purpose=${purpose} otp=${otp}`);
      }
      return { accepted: true };
    },

    async sendNotice({ to, subject, text }) {
      const payload = { channel: 'email', to, subject, text };
      if (sink) {
        sink.push(payload);
      } else {
        logger.info(`[DEV EMAIL] to=${to} subject="${subject}" body="${text}"`);
      }
      return { accepted: true };
    },
  };
}
