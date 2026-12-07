import mongoose from 'mongoose';

const mealWindowSchema = new mongoose.Schema(
  {
    enabled: {
      type: Boolean,
      default: true,
    },
    startTime: {
      type: Date,
      required: true,
    },
    endTime: {
      type: Date,
      required: true,
    },
  },
  { _id: false }
);

const eventSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    date: {
      type: Date,
      required: true,
      index: true,
    },
    venue: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1500,
      default: '',
    },
    maxAttendees: {
      type: Number,
      required: true,
      min: 1,
      max: 500000,
    },
    registeredCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    lunch: {
      type: mealWindowSchema,
      required: true,
    },
    dinner: {
      type: mealWindowSchema,
      required: true,
    },
    distributionEnabled: {
      type: Boolean,
      default: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

eventSchema.index({ createdAt: -1 });

export const Event = mongoose.model('Event', eventSchema);
