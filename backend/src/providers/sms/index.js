/**
 * SmsProvider interface + ConsoleSmsProvider dev adapter (ADR-009, FR-AUTH-01).
 */
export function createConsoleSmsProvider({ logger = console, sink = null } = {}) {
  return {
    async sendOtp({ to, otp, purpose }) {
      const payload = { channel: 'sms', to, otp, purpose };
      if (sink) {
        sink.push(payload);
      } else {
        logger.info(`[DEV SMS] to=${to} purpose=${purpose} otp=${otp}`);
      }
      return { accepted: true };
    },

    async sendNotice({ to, template, data }) {
      const payload = { channel: 'sms', to, template, data };
      if (sink) {
        sink.push(payload);
      } else {
        logger.info(`[DEV SMS] to=${to} template=${template}`);
      }
      return { accepted: true };
    },
  };
}
