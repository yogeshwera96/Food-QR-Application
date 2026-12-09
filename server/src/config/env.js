import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const isTest = process.env.NODE_ENV === 'test';
const isProd = process.env.NODE_ENV === 'production';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().default('mongodb://127.0.0.1:27017/smart_food_qr'),
  JWT_SECRET: z
    .string()
    .min(16)
    .default(isTest ? 'test-jwt-secret-key-1234567890' : 'dev-jwt-secret-key-change-me-in-prod'),
  JWT_EXPIRES_IN: z.string().default('12h'),
  QR_ENCRYPTION_KEY: z
    .string()
    .min(16)
    .default(isTest ? 'test-qr-encryption-key-123456' : 'dev-qr-encryption-key-change-me'),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  PUBLIC_PASS_BASE_URL: z.string().default('http://localhost:5173/pass'),
  SEED_ADMIN_NAME: z.string().default('Conference Admin'),
  SEED_ADMIN_EMAIL: z.string().email().default('admin@conference.local'),
  SEED_ADMIN_PASSWORD: z.string().default('Admin@12345'),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().default('Smart Food QR <no-reply@conference.local>'),
  BREVO_API_KEY: z.string().optional().default(''),
  BREVO_SMS_SENDER: z.string().optional().default('FoodQR'),
  DEFAULT_PHONE_COUNTRY_CODE: z.string().optional().default(''),
  SMS_PROVIDER: z.enum(['mock', 'twilio', 'webhook', 'brevo']).default('mock'),
  TWILIO_ACCOUNT_SID: z.string().optional().default(''),
  TWILIO_AUTH_TOKEN: z.string().optional().default(''),
  TWILIO_FROM_NUMBER: z.string().optional().default(''),
  SMS_WEBHOOK_URL: z.string().optional().default(''),
  SMS_WEBHOOK_TOKEN: z.string().optional().default(''),
  WHATSAPP_PROVIDER: z.enum(['meta', 'disabled']).default('meta'),
  WHATSAPP_ACCESS_TOKEN: z.string().optional().default(''),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional().default(''),
  WHATSAPP_BUSINESS_ACCOUNT_ID: z.string().optional().default(''),
  WHATSAPP_API_VERSION: z.string().optional().default('v22.0'),
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: z.string().optional().default(''),
  WHATSAPP_APP_SECRET: z.string().optional().default(''),
  WHATSAPP_TEMPLATE_NAME: z.string().optional().default(''),
  WHATSAPP_TEMPLATE_LANGUAGE: z.string().optional().default('en'),
  WHATSAPP_TEMPLATE_URL_PARAM_MODE: z.enum(['token', 'url', 'none']).default('token'),
  WHATSAPP_TEST_TEMPLATE_NAME: z.string().optional().default('hello_world'),
  WHATSAPP_TEST_TEMPLATE_LANGUAGE: z.string().optional().default('en_US'),
  WHATSAPP_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(10000),
  WHATSAPP_BULK_DELAY_MS: z.coerce.number().int().min(0).max(5000).default(150),
  QUEUE_POLL_INTERVAL_MS: z.coerce.number().int().min(500).default(5000),
  QUEUE_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(4),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(120),
  SCAN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const config = parsed.data;

if (isProd) {
  const requiredInProd = ['MONGODB_URI', 'JWT_SECRET', 'QR_ENCRYPTION_KEY', 'CLIENT_URL'];
  const missing = requiredInProd.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    console.error(`Missing required production environment variables: ${missing.join(', ')}`);
    process.exit(1);
  }
}

export const env = {
  ...config,
  isProd,
  isDev: config.NODE_ENV === 'development',
  isTest,
  allowedOrigins: Array.from(
    new Set([
      ...config.CLIENT_URL.split(',')
        .map((o) => o.trim().replace(/\/+$/, ''))
        .filter(Boolean),
      'https://food-qr-application-l9fb.vercel.app',
    ])
  ),
};
