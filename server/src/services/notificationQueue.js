import { NOTIFICATION_STATUS } from '@food-qr/shared';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Notification } from '../models/Notification.js';
import { processSingleNotification } from './notificationService.js';

let timer = null;
let isDraining = false;

async function claimNextJob() {
  const now = new Date();
  const staleLockCutoff = new Date(now.getTime() - 2 * 60 * 1000);

  return Notification.findOneAndUpdate(
    {
      $or: [
        {
          status: NOTIFICATION_STATUS.PENDING,
          nextRetryAt: { $lte: now },
        },
        {
          status: NOTIFICATION_STATUS.PROCESSING,
          lockedAt: { $lte: staleLockCutoff },
        },
      ],
    },
    {
      $set: {
        status: NOTIFICATION_STATUS.PROCESSING,
        lockedAt: now,
      },
      $inc: { attempts: 1 },
    },
    {
      sort: { nextRetryAt: 1, createdAt: 1 },
      new: true,
    }
  );
}

export async function drainNotificationQueue(maxBatch = 25) {
  if (isDraining) return 0;
  isDraining = true;
  let processed = 0;

  try {
    while (processed < maxBatch) {
      const job = await claimNextJob();
      if (!job) break;

      processed += 1;
      try {
        const providerMessageId = await processSingleNotification(job);
        await Notification.updateOne(
          { _id: job._id },
          {
            $set: {
              status: NOTIFICATION_STATUS.SENT,
              providerMessageId: String(providerMessageId || ''),
              sentAt: new Date(),
              lockedAt: null,
              lastError: '',
            },
          }
        );
      } catch (err) {
        const shouldRetry = job.attempts < job.maxAttempts;
        const backoffMs = Math.min(5 * 60 * 1000, Math.pow(2, job.attempts) * 5000);
        await Notification.updateOne(
          { _id: job._id },
          {
            $set: {
              status: shouldRetry ? NOTIFICATION_STATUS.PENDING : NOTIFICATION_STATUS.FAILED,
              nextRetryAt: shouldRetry ? new Date(Date.now() + backoffMs) : job.nextRetryAt,
              lockedAt: null,
              lastError: err.message || 'Delivery failed',
            },
          }
        );
        logger.warn(
          { notificationId: job._id, channel: job.channel, attempt: job.attempts, err: err.message },
          'Notification delivery attempt failed'
        );
      }
    }
  } finally {
    isDraining = false;
  }

  return processed;
}

export function triggerQueueDrain() {
  if (env.isTest) return;
  setImmediate(() => {
    drainNotificationQueue().catch((err) => {
      logger.error({ err }, 'Error draining notification queue');
    });
  });
}

export function startNotificationWorker() {
  if (timer || env.isTest) return;
  timer = setInterval(() => {
    drainNotificationQueue().catch((err) => {
      logger.error({ err }, 'Notification worker tick failed');
    });
  }, env.QUEUE_POLL_INTERVAL_MS);
  logger.info({ intervalMs: env.QUEUE_POLL_INTERVAL_MS }, 'Notification background worker started');
}

export function stopNotificationWorker() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
