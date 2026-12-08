import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app, createAdminAndToken, createSampleEvent } from './setup.js';

describe('Authentication, Health Check, and RBAC', () => {
  it('returns healthy status from /api/health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.database).toBe('connected');
  });

  it('logs in admin with valid credentials and rejects bad password', async () => {
    const { token } = await createAdminAndToken();
    expect(token).toBeTruthy();

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.role).toBe('admin');

    const badRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@test.local', password: 'WrongPassword!' });
    expect(badRes.status).toBe(401);
  });

  it('prevents staff from accessing admin-only endpoints', async () => {
    const { token: adminToken } = await createAdminAndToken();
    const event = await createSampleEvent(adminToken);

    const staffRes = await request(app)
      .post('/api/v1/staff')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Counter Staff',
        email: 'staff@test.local',
        password: 'StaffPassword1!',
        assignedEvents: [event._id],
      });
    expect(staffRes.status).toBe(201);

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'staff@test.local', password: 'StaffPassword1!' });
    expect(loginRes.status).toBe(200);
    const staffToken = loginRes.body.data.token;

    // Staff cannot create events, register attendees, view reports, or regenerate QR
    const [evCreate, attCreate, reportRes, qrList] = await Promise.all([
      request(app)
        .post('/api/v1/events')
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ name: 'Unauthorized Event' }),
      request(app)
        .post(`/api/v1/attendees/event/${event._id}`)
        .set('Authorization', `Bearer ${staffToken}`)
        .send({ name: 'Bob', email: 'bob@test.local', phone: '+15550001111' }),
      request(app)
        .get('/api/v1/reports/dashboard')
        .set('Authorization', `Bearer ${staffToken}`),
      request(app)
        .get('/api/v1/qr')
        .set('Authorization', `Bearer ${staffToken}`),
    ]);

    expect(evCreate.status).toBe(403);
    expect(attCreate.status).toBe(403);
    expect(reportRes.status).toBe(403);
    expect(qrList.status).toBe(403);

    // Admin can delete staff account
    const staffId = staffRes.body.data.staff.id;
    const delStaffRes = await request(app)
      .delete(`/api/v1/staff/${staffId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delStaffRes.status).toBe(200);
  });
});
