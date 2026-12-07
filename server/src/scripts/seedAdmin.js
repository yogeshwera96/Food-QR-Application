import { ROLES, normalizeEmail } from '@food-qr/shared';
import { env } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { User } from '../models/User.js';

async function seedAdmin() {
  await connectDB();
  const email = normalizeEmail(env.SEED_ADMIN_EMAIL);
  const existing = await User.findOne({ email });
  if (existing) {
    console.log(`Admin user already exists: ${email}`);
  } else {
    const passwordHash = await User.hashPassword(env.SEED_ADMIN_PASSWORD);
    await User.create({
      name: env.SEED_ADMIN_NAME,
      email,
      passwordHash,
      role: ROLES.ADMIN,
      isActive: true,
    });
    console.log(`Created admin user: ${email}`);
  }
  await disconnectDB();
}

seedAdmin().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
