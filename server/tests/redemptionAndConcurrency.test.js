import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { QR_PAYLOAD_PREFIX } from '@food-qr/shared';
import { app, createAdminAndToken, createSampleEvent } from './setup.js';
import { getActiveQRMaterialForAttendee } from '../src/services/qrService.js';
import { FoodRedemption } from '../src/models/FoodRedemption.js';

describe('Meal Verification, Duplicate Prevention & Concurrency Control', () => {
  async function setupEventAndStaff() {
    const { token: adminToken } = await createAdminAndToken();
    const event = await createSampleEvent(adminToken);

    await request(app)
      .post('/api/v1/staff')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Staff Scanner',
        email: 'scanner@test.local',
        password: 'StaffPassword1!',
        assignedEvents: [event._id],
      });

    const staffLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'scanner@test.local', password: 'StaffPassword1!' });

    const attRes = await request(app)
      .post(`/api/v1/attendees/event/${event._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Marcus Chen',
        email: 'marcus@example.com',
        phone: '+15554445555',
      });

    const attendee = attRes.body.data.attendee;
    const qrMaterial = await getActiveQRMaterialForAttendee(attendee._id);

    return {
      adminToken,
      staffToken: staffLogin.body.data.token,
      event,
      attendee,
      qrPayload: `${QR_PAYLOAD_PREFIX}${qrMaterial.rawToken}`,
    };
  }

  it('allows independent Lunch and Dinner redemptions once each, and rejects duplicates with collector details', async () => {
    const { staffToken, event, qrPayload } = await setupEventAndStaff();

    // 1. First Lunch scan -> SUCCESS
    const lunch1 = await request(app)
      .post('/api/v1/scans/verify')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ qrPayload, eventId: event._id, mealType: 'lunch' });
    expect(lunch1.status).toBe(200);
    expect(lunch1.body.headline).toBe('SUCCESS');

    // 2. Second Lunch scan -> FOOD ALREADY COLLECTED
    const lunch2 = await request(app)
      .post('/api/v1/scans/verify')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ qrPayload, eventId: event._id, mealType: 'lunch' });
    expect(lunch2.status).toBe(409);
    expect(lunch2.body.headline).toBe('FOOD ALREADY COLLECTED');
    expect(lunch2.body.previousRedemption.verifiedBy.name).toBe('Staff Scanner');

    // 3. Dinner scan with same QR -> SUCCESS
    const dinner1 = await request(app)
      .post('/api/v1/scans/verify')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ qrPayload, eventId: event._id, mealType: 'dinner' });
    expect(dinner1.status).toBe(200);
    expect(dinner1.body.headline).toBe('SUCCESS');

    // 4. Second Dinner scan -> FOOD ALREADY COLLECTED
    const dinner2 = await request(app)
      .post('/api/v1/scans/verify')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ qrPayload, eventId: event._id, mealType: 'dinner' });
    expect(dinner2.status).toBe(409);
    expect(dinner2.body.headline).toBe('FOOD ALREADY COLLECTED');
  });

  it('prevents simultaneous concurrent scans from redeeming the same meal more than once', async () => {
    const { staffToken, event, attendee, qrPayload } = await setupEventAndStaff();

    // Fire 10 simultaneous Lunch verification requests at once
    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post('/api/v1/scans/verify')
          .set('Authorization', `Bearer ${staffToken}`)
          .send({ qrPayload, eventId: event._id, mealType: 'lunch' })
      )
    );

    const successes = responses.filter((r) => r.status === 200);
    const duplicates = responses.filter((r) => r.status === 409);

    expect(successes.length).toBe(1);
    expect(duplicates.length).toBe(9);

    const countInDb = await FoodRedemption.countDocuments({
      eventId: event._id,
      attendeeId: attendee._id,
      mealType: 'lunch',
    });
    expect(countInDb).toBe(1);
  });

  it('rejects forged QR codes, unassigned staff, outside time window, and deactivated attendees', async () => {
    const { adminToken, staffToken, event, attendee, qrPayload } = await setupEventAndStaff();

    // Forged QR
    const forged = await request(app)
      .post('/api/v1/scans/verify')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ qrPayload: 'FQR1.forged-fake-token', eventId: event._id, mealType: 'lunch' });
    expect(forged.status).toBe(400);
    expect(forged.body.headline).toBe('INVALID QR CODE - ACCESS DENIED');

    // Unassigned event for staff
    const otherEvent = await createSampleEvent(adminToken, { name: 'Private VIP Event' });
    const unauth = await request(app)
      .post('/api/v1/scans/verify')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ qrPayload, eventId: otherEvent._id, mealType: 'lunch' });
    expect(unauth.status).toBe(403);
    expect(unauth.body.result).toBe('UNAUTHORIZED');

    // Outside meal window
    const past = Date.now() - 5 * 60 * 60 * 1000;
    await request(app)
      .patch(`/api/v1/events/${event._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        lunch: {
          enabled: true,
          startTime: new Date(past - 3600000).toISOString(),
          endTime: new Date(past).toISOString(),
        },
      });
    const outWindow = await request(app)
      .post('/api/v1/scans/verify')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ qrPayload, eventId: event._id, mealType: 'lunch' });
    expect(outWindow.status).toBe(400);
    expect(outWindow.body.result).toBe('OUTSIDE_WINDOW');

    // Deactivated attendee
    await request(app)
      .patch(`/api/v1/attendees/${attendee._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    const inactiveAtt = await request(app)
      .post('/api/v1/scans/verify')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ qrPayload, eventId: event._id, mealType: 'dinner' });
    expect(inactiveAtt.status).toBe(400);
    expect(inactiveAtt.body.result).toBe('ATTENDEE_INACTIVE');
  });
});
