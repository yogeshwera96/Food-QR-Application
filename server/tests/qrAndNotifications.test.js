import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { QR_PAYLOAD_PREFIX } from '@food-qr/shared';
import { app, createAdminAndToken, createSampleEvent } from './setup.js';
import { getActiveQRMaterialForAttendee } from '../src/services/qrService.js';
import { drainNotificationQueue } from '../src/services/notificationQueue.js';
import { Notification } from '../src/models/Notification.js';

describe('Cryptographic QR Lifecycle & Background Notifications', () => {
  it('issues opaque zero-PII QR tokens, drains notifications, and invalidates old tokens on regeneration', async () => {
    const { token } = await createAdminAndToken();
    const event = await createSampleEvent(token);

    const regRes = await request(app)
      .post(`/api/v1/attendees/event/${event._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Elena Vance',
        email: 'elena@example.com',
        phone: '+15552223333',
      });
    expect(regRes.status).toBe(201);
    const attendee = regRes.body.data.attendee;

    const firstMaterial = await getActiveQRMaterialForAttendee(attendee._id);
    expect(firstMaterial.rawToken).not.toContain('elena');
    expect(firstMaterial.rawToken).not.toContain(attendee.attendeeCode);

    // Public pass route returns QR image and safe details
    const passRes = await request(app).get(`/api/v1/pass/${firstMaterial.rawPassToken}`);
    expect(passRes.status).toBe(200);
    expect(passRes.body.data.qr.qrDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(passRes.body.data.attendee.email).toBeUndefined();

    // Drain background email & SMS queue
    const processed = await drainNotificationQueue();
    expect(processed).toBe(2);
    const notifs = await Notification.find({ attendeeId: attendee._id }).lean();
    expect(notifs.every((n) => n.status === 'sent')).toBe(true);

    // Regenerate QR code -> old pass link & old scan token immediately become invalid
    const regenRes = await request(app)
      .post(`/api/v1/qr/attendee/${attendee._id}/regenerate`)
      .set('Authorization', `Bearer ${token}`);
    expect(regenRes.status).toBe(200);
    expect(regenRes.body.data.qrToken.version).toBe(2);

    const oldPassRes = await request(app).get(`/api/v1/pass/${firstMaterial.rawPassToken}`);
    expect(oldPassRes.status).toBe(410);
    expect(oldPassRes.body.code).toBe('PASS_REVOKED');

    // Old raw token fails scan verification
    const oldScanRes = await request(app)
      .post('/api/v1/scans/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({
        qrPayload: `${QR_PAYLOAD_PREFIX}${firstMaterial.rawToken}`,
        eventId: event._id,
        mealType: 'lunch',
      });
    expect(oldScanRes.status).toBe(400);
    expect(oldScanRes.body.result).toBe('REVOKED_QR');

    // New raw token succeeds
    const secondMaterial = await getActiveQRMaterialForAttendee(attendee._id);
    const newScanRes = await request(app)
      .post('/api/v1/scans/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({
        qrPayload: `${QR_PAYLOAD_PREFIX}${secondMaterial.rawToken}`,
        eventId: event._id,
        mealType: 'lunch',
      });
    expect(newScanRes.status).toBe(200);
    expect(newScanRes.body.headline).toBe('SUCCESS');

    // Bulk resend for selected attendees and all active attendees
    const bulkRes = await request(app)
      .post('/api/v1/notifications/bulk-resend')
      .set('Authorization', `Bearer ${token}`)
      .send({
        attendeeIds: [attendee._id],
        channels: ['email', 'sms'],
      });
    expect(bulkRes.status).toBe(200);
    expect(bulkRes.body.data.attendeeCount).toBe(1);
    expect(bulkRes.body.data.queuedCount).toBe(2);

    const bulkAllRes = await request(app)
      .post('/api/v1/notifications/bulk-resend')
      .set('Authorization', `Bearer ${token}`)
      .send({
        eventId: event._id,
        sendToAll: true,
        channels: ['email'],
      });
    expect(bulkAllRes.status).toBe(200);
    expect(bulkAllRes.body.data.attendeeCount).toBe(1);
    expect(bulkAllRes.body.data.queuedCount).toBe(1);

    // Delete notification and QR token
    const notifList = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${token}`);
    const firstNotifId = notifList.body.data.items[0]._id;
    const delNotif = await request(app)
      .delete(`/api/v1/notifications/${firstNotifId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delNotif.status).toBe(200);

    const delQr = await request(app)
      .delete(`/api/v1/qr/${secondMaterial.qrToken._id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delQr.status).toBe(200);
  });
});
