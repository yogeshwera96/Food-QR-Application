import mongoose from 'mongoose';

const attendeeSchema = new mongoose.Schema(
  {
    eventId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Event',
      required: true,
      index: true,
    },
    attendeeCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
    },
    photoUrl: {
      type: String,
      trim: true,
      default: '',
    },
    lunchEligible: {
      type: Boolean,
      default: true,
    },
    dinnerEligible: {
      type: Boolean,
      default: true,
    },
    whatsappOptIn: {
      type: Boolean,
      default: false,
      index: true,
    },
    whatsappOptInAt: {
      type: Date,
      default: null,
    },
    lunchCollectedAt: {
      type: Date,
      default: null,
    },
    dinnerCollectedAt: {
      type: Date,
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

attendeeSchema.index({ eventId: 1, email: 1 }, { unique: true });
attendeeSchema.index({ eventId: 1, phone: 1 }, { unique: true });
attendeeSchema.index({ eventId: 1, attendeeCode: 1 }, { unique: true });
attendeeSchema.index({ eventId: 1, name: 1 });

export const Attendee = mongoose.model('Attendee', attendeeSchema);
