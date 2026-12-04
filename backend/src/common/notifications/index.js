import { newId } from '../uuid.js';

/**
 * Notification dispatcher (SA-04, IF-NOT-01, NFR-REL-04).
 * Persists in-app notifications inside the active DB transaction and fans out to Email/SMS adapters.
 */
export function createNotificationService({ emailProvider, smsProvider } = {}) {
  return {
    async notify(
      trx,
      {
        userId,
        event,
        title,
        body,
        metadata = {},
        email = null,
        mobile = null,
        channels = ['IN_APP'],
      },
    ) {
      const created = [];
      const now = new Date();

      if (channels.includes('IN_APP')) {
        const [row] = await trx('notifications')
          .insert({
            notification_id: newId(),
            user_id: userId,
            event,
            channel: 'IN_APP',
            title,
            body,
            metadata,
            status: 'SENT',
            sent_at: now,
          })
          .returning('*');
        created.push(row);
      }

      if (channels.includes('EMAIL') && email && emailProvider) {
        let emailStatus = 'SENT';
        try {
          await emailProvider.sendNotice({ to: email, subject: title, text: body });
        } catch {
          emailStatus = 'FAILED';
        }
        const [row] = await trx('notifications')
          .insert({
            notification_id: newId(),
            user_id: userId,
            event,
            channel: 'EMAIL',
            title,
            body,
            metadata,
            status: emailStatus,
            sent_at: emailStatus === 'SENT' ? now : null,
          })
          .returning('*');
        created.push(row);
      }

      if (channels.includes('SMS') && mobile && smsProvider) {
        let smsStatus = 'SENT';
        try {
          // IF-NOT-03: Never include UDID or revealed contact details in SMS payloads.
          await smsProvider.sendNotice({ to: mobile, template: event, data: { title } });
        } catch {
          smsStatus = 'FAILED';
        }
        const [row] = await trx('notifications')
          .insert({
            notification_id: newId(),
            user_id: userId,
            event,
            channel: 'SMS',
            title,
            body: title,
            metadata: {},
            status: smsStatus,
            sent_at: smsStatus === 'SENT' ? now : null,
          })
          .returning('*');
        created.push(row);
      }

      return created;
    },

    async listInAppForUser(db, userId) {
      return db('notifications')
        .where({ user_id: userId, channel: 'IN_APP' })
        .orderBy('created_at', 'desc')
        .limit(50)
        .select('*');
    },
  };
}
