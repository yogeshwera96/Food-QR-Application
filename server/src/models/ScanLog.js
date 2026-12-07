import mongoose from 'mongoose';
import { MEAL_TYPES, SCAN_RESULTS } from '@food-qr/shared';

const scanLogSchema = new mongoose.Schema(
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
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    mealType: {
      type: String,
      enum: Object.values(MEAL_TYPES),
      required: true,
      index: true,
    },
    result: {
      type: String,
      enum: Object.values(SCAN_RESULTS),
      required: true,
      index: true,
    },
    reason: {
      type: String,
      default: '',
      maxlength: 300,
    },
    scannedTokenHash: {
      type: String,
      default: '',
    },
    ipAddress: {
      type: String,
      default: '',
    },
    userAgent: {
      type: String,
      default: '',
    },
    scannedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: false,
  }
);

scanLogSchema.index({ eventId: 1, result: 1, scannedAt: -1 });

export const ScanLog = mongoose.model('ScanLog', scanLogSchema);
