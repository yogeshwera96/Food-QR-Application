import mongoose from 'mongoose';
import { ROLES, normalizeEmail } from '@food-qr/shared';
import { env } from '../src/config/env.js';
import { connectDB } from '../src/config/db.js';
import { logger } from '../src/config/logger.js';
import { User } from '../src/models/User.js';
import { createApp } from '../src/app.js';

const app = createApp();
let dbInitPromise = null;
let adminBootstrapped = false;

async function ensureBootstrapAdmin() {
  if (adminBootstrapped) return;
  const adminCount = await User.countDocuments({ role: ROLES.ADMIN });
  if (adminCount === 0 && env.SEED_ADMIN_EMAIL && env.SEED_ADMIN_PASSWORD) {
    const passwordHash = await User.hashPassword(env.SEED_ADMIN_PASSWORD);
    await User.create({
      name: env.SEED_ADMIN_NAME,
      email: normalizeEmail(env.SEED_ADMIN_EMAIL),
      passwordHash,
      role: ROLES.ADMIN,
      isActive: true,
    });
    logger.info({ email: env.SEED_ADMIN_EMAIL }, 'Bootstrapped initial admin account');
  }
  adminBootstrapped = true;
}

async function ensureDatabaseReady() {
  if (mongoose.connection.readyState === 1) {
    await ensureBootstrapAdmin();
    return;
  }
  if (!dbInitPromise) {
    dbInitPromise = connectDB()
      .then(() => ensureBootstrapAdmin())
      .catch((err) => {
        dbInitPromise = null;
        throw err;
      });
  }
  await dbInitPromise;
}

export default async function handler(req, res) {
  try {
    await ensureDatabaseReady();
  } catch (err) {
    logger.error({ err: err.message }, 'MongoDB connection failed in Vercel function');
  }
  return app(req, res);
}
