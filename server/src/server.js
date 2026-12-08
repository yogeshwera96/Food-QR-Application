import { ROLES, normalizeEmail } from '@food-qr/shared';
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { logger } from './config/logger.js';
import { User } from './models/User.js';
import { createApp } from './app.js';
import { startNotificationWorker, stopNotificationWorker } from './services/notificationQueue.js';

async function ensureBootstrapAdmin() {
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
}

async function initDatabaseWithRetry() {
  try {
    await connectDB();
    await ensureBootstrapAdmin();
    startNotificationWorker();
  } catch (err) {
    logger.error(
      { err: err.message },
      'MongoDB connection failed (check Atlas IP Access List / MONGODB_URI). Retrying in 15s...'
    );
    setTimeout(initDatabaseWithRetry, 15000).unref();
  }
}

async function startServer() {
  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'Smart Food QR API server listening');
  });

  await initDatabaseWithRetry();

  const shutdown = async (signal) => {
    logger.info({ signal }, 'Graceful shutdown initiated');
    stopNotificationWorker();
    server.closeAllConnections?.();
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  logger.fatal({ err }, 'Failed to start server');
  process.exit(1);
});
