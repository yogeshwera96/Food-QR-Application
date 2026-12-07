import mongoose from 'mongoose';
import { QR_STATUS } from '@food-qr/shared';

const qrCodeTokenSchema = new mongoose.Schema(
  {
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
      index: true,
    },
    attendeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Attendee',
      required: true,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    passTokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    encryptedToken: {
      type: String,
      required: true,
      select: false,
    },
    encryptedPassToken: {
      type: String,
      required: true,
      select: false,
    },
    version: {
      type: Number,
      default: 1,
      min: 1,
    },
    status: {
      type: String,
      enum: Object.values(QR_STATUS),
      default: QR_STATUS.ACTIVE,
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

qrCodeTokenSchema.index({ eventId: 1, attendeeId: 1, status: 1 });

export const QRCodeToken = mongoose.model('QRCodeToken', qrCodeTokenSchema);
