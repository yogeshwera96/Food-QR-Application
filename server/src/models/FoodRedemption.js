import mongoose from 'mongoose';
import { MEAL_TYPES } from '@food-qr/shared';

const foodRedemptionSchema = new mongoose.Schema(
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
    qrTokenId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'QRCodeToken',
      required: true,
    },
    mealType: {
      type: String,
      enum: Object.values(MEAL_TYPES),
      required: true,
      index: true,
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    collectedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

// Atomic storage-level guarantee: one attendee can redeem each meal at most once per event
foodRedemptionSchema.index({ eventId: 1, attendeeId: 1, mealType: 1 }, { unique: true });

export const FoodRedemption = mongoose.model('FoodRedemption', foodRedemptionSchema);
