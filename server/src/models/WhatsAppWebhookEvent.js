import mongoose from 'mongoose';

const whatsappWebhookEventSchema = new mongoose.Schema(
  {
    eventKey: {
      type: String,
      required: true,
      unique: true,
    },
    providerMessageId: {
      type: String,
      required: true,
      index: true,
    },
    notificationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Notification',
      default: null,
      index: true,
    },
    recipientNumber: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      required: true,
    },
    eventTimestamp: {
      type: Date,
      default: Date.now,
    },
    errorCode: {
      type: String,
      default: '',
    },
    errorMessage: {
      type: String,
      default: '',
    },
    rawStatus: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

export const WhatsAppWebhookEvent = mongoose.model(
  'WhatsAppWebhookEvent',
  whatsappWebhookEventSchema
);
