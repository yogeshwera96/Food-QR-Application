import crypto from 'node:crypto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { NOTIFICATION_CHANNELS, NOTIFICATION_STATUS, QR_PAYLOAD_PREFIX } from '@food-qr/shared';
import { app, createAdminAndToken, createSampleEvent } from './setup.js';
import { env } from '../src/config/env.js';
import { Notification } from '../src/models/Notification.js';
import { WhatsAppWebhookEvent } from '../src/models/WhatsAppWebhookEvent.js';
import { drainNotificationQueue } from '../src/services/notificationQueue.js';
import { getActiveQRMaterialForAttendee } from '../src/services/qrService.js';

function signMetaPayload(bodyObject, secret) {
  const raw = JSON.stringify(bodyObject);
  const sig = crypto.createHmac('sha256', secret).update(Buffer.from(raw, 'utf8')).digest('hex');
  return { raw, signature: `sha256=${sig}` };
}

describe('Meta WhatsApp Cloud API Integration & Delivery Webhooks', () => {
  const originalEnvValues = {
    WHATSAPP_PROVIDER: env.WHATSAPP_PROVIDER,
    WHATSAPP_ACCESS_TOKEN: env.WHATSAPP_ACCESS_TOKEN,
    WHATSAPP_PHONE_NUMBER_ID: env.WHATSAPP_PHONE_NUMBER_ID,
    WHATSAPP_BUSINESS_ACCOUNT_ID: env.WHATSAPP_BUSINESS_ACCOUNT_ID,
    WHATSAPP_API_VERSION: env.WHATSAPP_API_VERSION,
    WHATSAPP_WEBHOOK_VERIFY_TOKEN: env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
    WHATSAPP_APP_SECRET: env.WHATSAPP_APP_SECRET,
    WHATSAPP_TEMPLATE_NAME: env.WHATSAPP_TEMPLATE_NAME,
    WHATSAPP_TEMPLATE_LANGUAGE: env.WHATSAPP_TEMPLATE_LANGUAGE,
    DEFAULT_PHONE_COUNTRY_CODE: env.DEFAULT_PHONE_COUNTRY_CODE,
  };

  beforeEach(() => {
    env.WHATSAPP_PROVIDER = 'meta';
    env.WHATSAPP_ACCESS_TOKEN = 'EAAG_TEST_TOKEN_DO_NOT_LOG';
    env.WHATSAPP_PHONE_NUMBER_ID = '109876543210';
    env.WHATSAPP_BUSINESS_ACCOUNT_ID = '209876543210';
    env.WHATSAPP_API_VERSION = 'v22.0';
    env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = 'verify-token-secret-123';
    env.WHATSAPP_APP_SECRET = 'meta-app-secret-456';
    env.WHATSAPP_TEMPLATE_NAME = 'food_qr_invitation';
    env.WHATSAPP_TEMPLATE_LANGUAGE = 'en';
    env.DEFAULT_PHONE_COUNTRY_CODE = '91';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.assign(env, originalEnvValues);
  });

  it('1. sends test hello_world message and enforces Staff RBAC', async () => {
    const { token } = await createAdminAndToken();

    // Staff must NOT access WhatsApp config or send bulk/test messages
    const staffCreate = await request(app)
      .post('/api/v1/staff')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Gate Staff',
        email: 'staff.wa@test.local',
        password: 'Password123!',
      });
    expect(staffCreate.status).toBe(201);
    const staffLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'staff.wa@test.local', password: 'Password123!' });
    const staffToken = staffLogin.body.data.token;

    const staffCfg = await request(app)
      .get('/api/v1/notifications/whatsapp/config')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(staffCfg.status).toBe(403);

    const adminCfg = await request(app)
      .get('/api/v1/notifications/whatsapp/config')
      .set('Authorization', `Bearer ${token}`);
    expect(adminCfg.status).toBe(200);
    // Access token & app secret must never leak to frontend API
    expect(JSON.stringify(adminCfg.body)).not.toContain('EAAG_TEST_TOKEN_DO_NOT_LOG');
    expect(JSON.stringify(adminCfg.body)).not.toContain('meta-app-secret-456');

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        messaging_product: 'whatsapp',
        contacts: [{ wa_id: '919876543210' }],
        messages: [{ id: 'wamid.test.hello.001' }],
      }),
    });

    const testRes = await request(app)
      .post('/api/v1/notifications/whatsapp/test')
      .set('Authorization', `Bearer ${token}`)
      .send({ to: '9876543210' });

    expect(testRes.status).toBe(200);
    expect(testRes.body.data.notification.providerMessageId).toBe('wamid.test.hello.001');
    expect(testRes.body.data.notification.recipientNumber).toBe('919876543210');
    expect(testRes.body.data.notification.templateName).toBe('hello_world');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, reqInit] = fetchMock.mock.calls[0];
    expect(url).toBe('https://graph.facebook.com/v22.0/109876543210/messages');
    const sentBody = JSON.parse(reqInit.body);
    expect(sentBody.to).toBe('919876543210');
    expect(sentBody.template.name).toBe('hello_world');
    expect(sentBody.template.language.code).toBe('en_US');
  });

  it('2-5 & 7 & 9. sends personalized QR invitation without exposing raw QR token, verifies public pass, handles resend without changing token, and processes signed webhooks', async () => {
    const { token } = await createAdminAndToken();
    const event = await createSampleEvent(token, {
      name: 'National AI Conference',
      venue: 'Convention Center Hall B',
    });

    // Opted-in Indian attendee
    const regRes = await request(app)
      .post(`/api/v1/attendees/event/${event._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Aarav Sharma',
        email: 'aarav@conference.in',
        phone: '9876501234',
        whatsappOptIn: true,
      });
    expect(regRes.status).toBe(201);
    const attendee = regRes.body.data.attendee;
    const qrBefore = await getActiveQRMaterialForAttendee(attendee._id);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        messaging_product: 'whatsapp',
        contacts: [{ wa_id: '919876501234' }],
        messages: [{ id: 'wamid.invite.101' }],
      }),
    });

    // Drain email, sms, whatsapp
    const processed = await drainNotificationQueue();
    expect(processed).toBe(3);

    // Inspect Meta Graph API payload for WhatsApp invitation
    const waCall = fetchMock.mock.calls.find(([u]) => String(u).includes('graph.facebook.com'));
    expect(waCall).toBeDefined();
    const waBody = JSON.parse(waCall[1].body);
    expect(waBody.to).toBe('919876501234');
    expect(waBody.template.name).toBe('food_qr_invitation');
    expect(waBody.template.language.code).toBe('en');

    const bodyParams = waBody.template.components.find((c) => c.type === 'body').parameters;
    expect(bodyParams[0].text).toBe('Aarav Sharma');
    expect(bodyParams[1].text).toBe('National AI Conference');
    expect(bodyParams[3].text).toBe('Convention Center Hall B');

    const btnComponent = waBody.template.components.find((c) => c.type === 'button');
    expect(btnComponent.sub_type).toBe('url');
    expect(btnComponent.parameters[0].text).toBe(qrBefore.rawPassToken);
    // Raw scan token & email must never be leaked into WhatsApp payload
    expect(JSON.stringify(waBody)).not.toContain(qrBefore.rawToken);
    expect(JSON.stringify(waBody)).not.toContain('aarav@conference.in');

    // Public pass link using opaque token still works
    const passRes = await request(app).get(`/api/v1/pass/${qrBefore.rawPassToken}`);
    expect(passRes.status).toBe(200);
    expect(passRes.body.data.qr.qrDataUrl).toMatch(/^data:image\/png;base64,/);

    // Notification record initially SENT (not delivered yet)
    const waNotif = await Notification.findOne({
      attendeeId: attendee._id,
      channel: NOTIFICATION_CHANNELS.WHATSAPP,
    });
    expect(waNotif.status).toBe(NOTIFICATION_STATUS.SENT);
    expect(waNotif.providerMessageId).toBe('wamid.invite.101');
    expect(waNotif.deliveredAt).toBeNull();

    // Webhook GET verification
    const badVerify = await request(app)
      .get('/api/v1/webhooks/whatsapp')
      .query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': '9999' });
    expect(badVerify.status).toBe(403);

    const goodVerify = await request(app)
      .get('/api/v1/webhooks/whatsapp')
      .query({
        'hub.mode': 'subscribe',
        'hub.verify_token': 'verify-token-secret-123',
        'hub.challenge': '123456789',
      });
    expect(goodVerify.status).toBe(200);
    expect(goodVerify.text).toBe('123456789');

    // Invalid webhook POST signature must be rejected
    const deliveredPayload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: '209876543210',
          changes: [
            {
              field: 'messages',
              value: {
                statuses: [
                  {
                    id: 'wamid.invite.101',
                    status: 'delivered',
                    timestamp: '1760000100',
                    recipient_id: '919876501234',
                  },
                  {
                    id: 'wamid.invite.101',
                    status: 'read',
                    timestamp: '1760000200',
                    recipient_id: '919876501234',
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const badSigRes = await request(app)
      .post('/api/v1/webhooks/whatsapp')
      .set('X-Hub-Signature-256', 'sha256=deadbeef')
      .send(deliveredPayload);
    expect(badSigRes.status).toBe(401);

    // Valid signed webhook advances DELIVERED -> READ
    const { raw, signature } = signMetaPayload(deliveredPayload, env.WHATSAPP_APP_SECRET);
    const goodHook = await request(app)
      .post('/api/v1/webhooks/whatsapp')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', signature)
      .send(raw);
    expect(goodHook.status).toBe(200);
    expect(goodHook.body.processed).toBe(2);

    // Replay duplicate webhook event -> safely ignored (idempotent)
    const dupHook = await request(app)
      .post('/api/v1/webhooks/whatsapp')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', signature)
      .send(raw);
    expect(dupHook.status).toBe(200);
    expect(dupHook.body.processed).toBe(0);
    expect(dupHook.body.duplicatesIgnored).toBe(2);

    const updatedNotif = await Notification.findById(waNotif._id);
    expect(updatedNotif.status).toBe(NOTIFICATION_STATUS.READ);
    expect(updatedNotif.deliveredAt).toBeTruthy();
    expect(updatedNotif.readAt).toBeTruthy();
    expect(await WhatsAppWebhookEvent.countDocuments({ providerMessageId: 'wamid.invite.101' })).toBe(2);

    // Resend invitation must NOT regenerate QR token
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        messaging_product: 'whatsapp',
        contacts: [{ wa_id: '919876501234' }],
        messages: [{ id: 'wamid.invite.resend.102' }],
      }),
    });

    const resendRes = await request(app)
      .post(`/api/v1/notifications/attendee/${attendee._id}/resend`)
      .set('Authorization', `Bearer ${token}`)
      .send({ channels: ['whatsapp'], isResend: true });
    expect(resendRes.status).toBe(200);
    expect(resendRes.body.data.queuedCount).toBe(1);
    await drainNotificationQueue();

    const qrAfter = await getActiveQRMaterialForAttendee(attendee._id);
    expect(qrAfter.qrToken._id.toString()).toBe(qrBefore.qrToken._id.toString());
    expect(qrAfter.rawToken).toBe(qrBefore.rawToken);

    // Existing lunch & dinner redemptions continue working with same QR
    const lunchScan = await request(app)
      .post('/api/v1/scans/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({
        qrPayload: `${QR_PAYLOAD_PREFIX}${qrAfter.rawToken}`,
        eventId: event._id,
        mealType: 'lunch',
      });
    expect(lunchScan.status).toBe(200);

    const dinnerScan = await request(app)
      .post('/api/v1/scans/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({
        qrPayload: `${QR_PAYLOAD_PREFIX}${qrAfter.rawToken}`,
        eventId: event._id,
        mealType: 'dinner',
      });
    expect(dinnerScan.status).toBe(200);
  });

  it('6 & 8. handles bulk sending, consent enforcement, duplicate prevention, invalid numbers, and permanent vs temporary error retries', async () => {
    const { token } = await createAdminAndToken();
    const event = await createSampleEvent(token);

    // Attendee 1: opted-in valid Indian number
    const a1 = await request(app)
      .post(`/api/v1/attendees/event/${event._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Opted In User',
        email: 'optin@conference.in',
        phone: '9811122233',
        whatsappOptIn: true,
      });

    // Attendee 2: NOT opted in
    const a2 = await request(app)
      .post(`/api/v1/attendees/event/${event._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'No Consent User',
        email: 'noconsent@conference.in',
        phone: '9811122244',
        whatsappOptIn: false,
      });

    // Attendee 3: opted-in but bad Indian number (starts with 1 instead of 6-9)
    const a3 = await request(app)
      .post(`/api/v1/attendees/event/${event._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Bad Indian Number',
        email: 'badnum@conference.in',
        phone: '911234567890',
        whatsappOptIn: true,
      });

    expect(a1.status).toBe(201);
    expect(a2.status).toBe(201);
    expect(a3.status).toBe(201);

    // Bulk send WhatsApp with duplicate prevention -> a1 skipped because already pending initial WhatsApp,
    // a2 skipped (no opt-in), a3 skipped (invalid Indian 91[6-9] format)
    const dupBulk = await request(app)
      .post('/api/v1/notifications/bulk-resend')
      .set('Authorization', `Bearer ${token}`)
      .send({
        eventId: event._id,
        sendToAll: true,
        channels: ['whatsapp'],
        preventDuplicates: true,
      });
    expect(dupBulk.status).toBe(200);
    expect(dupBulk.body.data.queuedCount).toBe(0);
    expect(dupBulk.body.data.skipped.length).toBe(3);

    // Simulate permanent Meta rejection (e.g. unapproved template #132001) -> fails on attempt 1 WITHOUT retrying
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({
        error: {
          message: 'Template name does not exist in the translation',
          code: 132001,
        },
      }),
    });

    // Drain only a1's WhatsApp notification first by marking non-WhatsApp sent
    await Notification.updateMany(
      { channel: { $ne: NOTIFICATION_CHANNELS.WHATSAPP } },
      { $set: { status: NOTIFICATION_STATUS.SENT } }
    );

    await drainNotificationQueue();

    const failedDoc = await Notification.findOne({
      attendeeId: a1.body.data.attendee._id,
      channel: NOTIFICATION_CHANNELS.WHATSAPP,
    });
    expect(failedDoc.status).toBe(NOTIFICATION_STATUS.FAILED);
    expect(failedDoc.attempts).toBe(1);
    expect(failedDoc.errorMessage).toContain('food_qr_invitation');
    expect(failedDoc.errorMessage).toContain('132001');

    // Temporary Meta 429 rate limit on retry -> stays PENDING for retry!
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 429,
      json: async () => ({
        error: { message: 'Rate limit hit', code: 130429 },
      }),
    });

    await request(app)
      .post('/api/v1/notifications/whatsapp/resend-failed')
      .set('Authorization', `Bearer ${token}`)
      .send({ eventId: event._id });

    await drainNotificationQueue();

    const retriedDoc = await Notification.findById(failedDoc._id);
    expect(retriedDoc.status).toBe(NOTIFICATION_STATUS.PENDING);
    expect(retriedDoc.attempts).toBe(1);
    expect(retriedDoc.nextRetryAt.getTime()).toBeGreaterThan(Date.now() - 1000);
  });
});
