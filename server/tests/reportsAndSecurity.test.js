import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { QR_PAYLOAD_PREFIX } from '@food-qr/shared';
import { app, createAdminAndToken, createSampleEvent } from './setup.js';
import { getActiveQRMaterialForAttendee } from '../src/services/qrService.js';

describe('Dashboard Analytics, Report Exports, and Security Sanitization', () => {
  it('computes accurate KPIs and exports CSV, Excel, and PDF reports', async () => {
    const { token } = await createAdminAndToken();
    const event = await createSampleEvent(token);

    const a1 = await request(app)
      .post(`/api/v1/attendees/event/${event._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Attendee One', email: 'one@example.com', phone: '+15551000001' });
    const a2 = await request(app)
      .post(`/api/v1/attendees/event/${event._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Attendee Two', email: 'two@example.com', phone: '+15551000002' });

    const qr1 = await getActiveQRMaterialForAttendee(a1.body.data.attendee._id);

    // Redeem lunch once + trigger 1 duplicate + 1 invalid
    await request(app)
      .post('/api/v1/scans/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({ qrPayload: `${QR_PAYLOAD_PREFIX}${qr1.rawToken}`, eventId: event._id, mealType: 'lunch' });

    await request(app)
      .post('/api/v1/scans/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({ qrPayload: `${QR_PAYLOAD_PREFIX}${qr1.rawToken}`, eventId: event._id, mealType: 'lunch' });

    await request(app)
      .post('/api/v1/scans/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({ qrPayload: 'FQR1.badtoken', eventId: event._id, mealType: 'lunch' });

    const dash = await request(app)
      .get('/api/v1/reports/dashboard')
      .query({ eventId: event._id })
      .set('Authorization', `Bearer ${token}`);

    expect(dash.status).toBe(200);
    expect(dash.body.data.kpis.totalRegisteredAttendees).toBe(2);
    expect(dash.body.data.kpis.lunchDistributed).toBe(1);
    expect(dash.body.data.kpis.remainingLunch).toBe(1);
    expect(dash.body.data.kpis.duplicateScanAttempts).toBe(1);
    expect(dash.body.data.kpis.unauthorizedScanAttempts).toBe(1);

    // Filter report: only_lunch -> 1 record (Attendee One)
    const onlyLunch = await request(app)
      .get('/api/v1/reports')
      .query({ eventId: event._id, reportType: 'only_lunch' })
      .set('Authorization', `Bearer ${token}`);
    expect(onlyLunch.status).toBe(200);
    expect(onlyLunch.body.data.items.length).toBe(1);
    expect(onlyLunch.body.data.items[0].name).toBe('Attendee One');

    // Filter report: no_food -> 1 record (Attendee Two)
    const noFood = await request(app)
      .get('/api/v1/reports')
      .query({ eventId: event._id, reportType: 'no_food' })
      .set('Authorization', `Bearer ${token}`);
    expect(noFood.body.data.items.length).toBe(1);
    expect(noFood.body.data.items[0].name).toBe('Attendee Two');

    // Exports: CSV, XLSX, PDF
    const [csvRes, xlsxRes, pdfRes] = await Promise.all([
      request(app)
        .get('/api/v1/reports/export')
        .query({ format: 'csv', eventId: event._id, reportType: 'all_attendees' })
        .set('Authorization', `Bearer ${token}`),
      request(app)
        .get('/api/v1/reports/export')
        .query({ format: 'xlsx', eventId: event._id, reportType: 'all_attendees' })
        .set('Authorization', `Bearer ${token}`),
      request(app)
        .get('/api/v1/reports/export')
        .query({ format: 'pdf', eventId: event._id, reportType: 'all_attendees' })
        .set('Authorization', `Bearer ${token}`),
    ]);

    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain(a2.body.data.attendee.attendeeCode);
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers['content-type']).toContain('spreadsheetml.sheet');
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
  });

  it('strips MongoDB operator injection keys from request payloads', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: { $ne: '' }, password: { $ne: '' } });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});
