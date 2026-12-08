import mongoose from 'mongoose';
import { NOTIFICATION_CHANNELS, NOTIFICATION_STATUS } from '@food-qr/shared';

const notificationSchema = new mongoose.Schema(
  {
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      default: null,
      index: true,
    },
    attendeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Attendee',
      default: null,
      index: true,
    },
    qrTokenId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'QRCodeToken',
      default: null,
    },
    channel: {
      type: String,
      enum: Object.values(NOTIFICATION_CHANNELS),
      required: true,
      index: true,
    },
    recipient: {
      type: String,
      required: true,
      trim: true,
    },
    recipientNumber: {
      type: String,
      trim: true,
      default: '',
    },
    messageType: {
      type: String,
      enum: ['qr_invitation', 'qr_resend', 'test'],
      default: 'qr_invitation',
    },
    templateName: {
      type: String,
      trim: true,
      default: '',
    },
    templateLanguage: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: Object.values(NOTIFICATION_STATUS),
      default: NOTIFICATION_STATUS.PENDING,
      index: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    maxAttempts: {
      type: Number,
      default: 4,
    },
    nextRetryAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    lockedAt: {
      type: Date,
      default: null,
    },
    lastError: {
      type: String,
      default: '',
    },
    errorMessage: {
      type: String,
      default: '',
    },
    providerMessageId: {
      type: String,
      default: '',
      index: true,
    },
    idempotencyKey: {
      type: String,
      trim: true,
      default: undefined,
    },
    sentAt: {
      type: Date,
      default: null,
    },
    deliveredAt: {
      type: Date,
      default: null,
    },
    readAt: {
      type: Date,
      default: null,
    },
    webhookEvents: {
      type: [
        {
          eventKey: String,
          status: String,
          timestamp: Date,
          errorCode: String,
          errorMessage: String,
          receivedAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

notificationSchema.index({ status: 1, nextRetryAt: 1 });
notificationSchema.index({ eventId: 1, channel: 1, status: 1 });
notificationSchema.index({ attendeeId: 1, qrTokenId: 1, channel: 1, status: 1 });
notificationSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });

export const Notification = mongoose.model('Notification', notificationSchema);
