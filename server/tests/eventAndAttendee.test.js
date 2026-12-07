import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app, createAdminAndToken, createSampleEvent } from './setup.js';

describe('Event Capacity & Attendee Management', () => {
  it('enforces max attendee capacity and prevents duplicate email/phone in same event', async () => {
    const { token } = await createAdminAndToken();
    const event = await createSampleEvent(token, { maxAttendees: 2 });

    const r1 = await request(app)
      .post(`/api/v1/attendees/event/${event._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Alice Johnson',
        email: 'alice@example.com',
        phone: '+15551112222',
      });
    expect(r1.status).toBe(201);

    // Duplicate email within same event -> 409
    const dupEmail = await request(app)
      .post(`/api/v1/attendees/event/${event._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Alice Clone',
        email: 'ALICE@example.com',
        phone: '+15559998888',
      });
    expect(dupEmail.status).toBe(409);

    // Duplicate phone within same event -> 409
    const dupPhone = await request(app)
      .post(`/api/v1/attendees/event/${event._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Bob Phone',
        email: 'bob@example.com',
        phone: '+15551112222',
      });
    expect(dupPhone.status).toBe(409);

    // Second valid attendee succeeds (capacity now 2/2)
    const r2 = await request(app)
      .post(`/api/v1/attendees/event/${event._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Bob Smith',
        email: 'bob@example.com',
        phone: '+15553334444',
      });
    expect(r2.status).toBe(201);

    // Third attendee exceeds capacity -> 400 CAPACITY_EXCEEDED
    const overCap = await request(app)
      .post(`/api/v1/attendees/event/${event._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Charlie Over',
        email: 'charlie@example.com',
        phone: '+15555556666',
      });
    expect(overCap.status).toBe(400);
    expect(overCap.body.code).toBe('CAPACITY_EXCEEDED');
  });

  it('validates and imports CSV bulk attendees while flagging duplicates and invalid rows', async () => {
    const { token } = await createAdminAndToken();
    const event = await createSampleEvent(token, { maxAttendees: 10 });

    // Pre-register one attendee
    await request(app)
      .post(`/api/v1/attendees/event/${event._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Existing User',
        email: 'existing@example.com',
        phone: '+15550001000',
      });

    const csvContent = [
      'name,email,phone,lunchEligible,dinnerEligible',
      'Valid One,valid1@example.com,+15550001001,true,true',
      'Valid Two,valid2@example.com,+15550001002,true,false',
      'Existing Dup,existing@example.com,+15550001003,true,true',
      'Infile Dup,valid1@example.com,+15550001004,true,true',
      'Bad Email,not-an-email,+15550001005,true,true',
    ].join('\n');

    const validateRes = await request(app)
      .post(`/api/v1/attendees/event/${event._id}/validate-upload`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', Buffer.from(csvContent), 'attendees.csv');

    expect(validateRes.status).toBe(200);
    expect(validateRes.body.data.validCount).toBe(2);
    expect(validateRes.body.data.duplicateCount).toBe(2);
    expect(validateRes.body.data.invalidCount).toBe(1);

    const importRes = await request(app)
      .post(`/api/v1/attendees/event/${event._id}/bulk-import`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', Buffer.from(csvContent), 'attendees.csv');

    expect(importRes.status).toBe(201);
    expect(importRes.body.data.importedCount).toBe(2);
  });
});
