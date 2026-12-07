import { beforeAll, afterAll, afterEach } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { ROLES } from '@food-qr/shared';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-1234567890';
process.env.QR_ENCRYPTION_KEY = 'test-qr-encryption-key-123456';
process.env.SMS_PROVIDER = 'mock';

const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { User } = await import('../src/models/User.js');
const { createApp } = await import('../src/app.js');

let mongoServer;
export const app = createApp();

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await connectDB(mongoServer.getUri());
});

afterEach(async () => {
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
});

afterAll(async () => {
  await disconnectDB();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

export async function createAdminAndToken(email = 'admin@test.local', password = 'Password123!') {
  const passwordHash = await User.hashPassword(password);
  const admin = await User.create({
    name: 'Test Admin',
    email,
    passwordHash,
    role: ROLES.ADMIN,
    isActive: true,
  });
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  return { admin, token: res.body.data.token };
}

export async function createSampleEvent(adminToken, overrides = {}) {
  const now = Date.now();
  const payload = {
    name: 'Annual Tech Conference 2026',
    date: new Date(now).toISOString(),
    venue: 'Main Auditorium',
    description: 'Annual conference meals',
    maxAttendees: 100,
    lunch: {
      enabled: true,
      startTime: new Date(now - 60 * 60 * 1000).toISOString(),
      endTime: new Date(now + 2 * 60 * 60 * 1000).toISOString(),
    },
    dinner: {
      enabled: true,
      startTime: new Date(now - 60 * 60 * 1000).toISOString(),
      endTime: new Date(now + 4 * 60 * 60 * 1000).toISOString(),
    },
    distributionEnabled: true,
    isActive: true,
    ...overrides,
  };
  const res = await request(app)
    .post('/api/v1/events')
    .set('Authorization', `Bearer ${adminToken}`)
    .send(payload);
  return res.body.data.event;
}
