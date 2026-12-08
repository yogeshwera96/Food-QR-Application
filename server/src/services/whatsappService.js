import { formatWhatsAppNumber } from '@food-qr/shared';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

const PERMANENT_META_ERROR_CODES = new Set([
  10, // Permission denied
  100, // Invalid parameter
  190, // Invalid OAuth access token
  200, // Permissions error
  131000, // Something went wrong (sometimes config)
  131008, // Required parameter missing
  131009, // Parameter value not valid
  131021, // Recipient cannot be sender
  131026, // Message undeliverable / invalid WhatsApp user
  131030, // Recipient phone number not in allowed list (Sandbox / test number restriction)
  131042, // Business eligibility payment issue
  131047, // Re-engagement message outside 24h window
  131051, // Unsupported message type
  132000, // Number of parameters does not match expected
  132001, // Template does not exist or not approved for language
  132005, // Template hydrated text too long
  132007, // Template format character policy violated
  132012, // Template parameter format mismatch
  132015, // Template paused
  132016, // Template disabled
  135000, // Generic user error
]);

const RETRYABLE_META_ERROR_CODES = new Set([
  1, // API Unknown (transient)
  2, // API Service (transient)
  4, // Application request limit reached
  17, // User request limit reached
  130429, // Rate limit hit
  131016, // Service temporarily unavailable
  131048, // Spam rate limit hit
  131056, // Pair rate limit hit
]);

export function createWhatsAppError(message, { code = 'WHATSAPP_API_ERROR', statusCode = 502, isPermanent = false, metaCode = null } = {}) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  err.isPermanent = isPermanent;
  err.metaCode = metaCode;
  return err;
}

export function getWhatsAppConfigSummary() {
  const configured =
    env.WHATSAPP_PROVIDER === 'meta' &&
    Boolean(env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID);

  return {
    provider: env.WHATSAPP_PROVIDER,
    configured,
    apiVersion: env.WHATSAPP_API_VERSION,
    phoneNumberIdConfigured: Boolean(env.WHATSAPP_PHONE_NUMBER_ID),
    businessAccountIdConfigured: Boolean(env.WHATSAPP_BUSINESS_ACCOUNT_ID),
    webhookVerifyTokenConfigured: Boolean(env.WHATSAPP_WEBHOOK_VERIFY_TOKEN),
    appSecretConfigured: Boolean(env.WHATSAPP_APP_SECRET),
    templateName: env.WHATSAPP_TEMPLATE_NAME,
    templateLanguage: env.WHATSAPP_TEMPLATE_LANGUAGE,
    templateConfigured: Boolean(env.WHATSAPP_TEMPLATE_NAME),
    urlParamMode: env.WHATSAPP_TEMPLATE_URL_PARAM_MODE,
    testTemplateName: env.WHATSAPP_TEST_TEMPLATE_NAME,
    testTemplateLanguage: env.WHATSAPP_TEST_TEMPLATE_LANGUAGE,
  };
}

export function classifyMetaError(httpStatus, metaError = {}) {
  const metaCode = Number(metaError?.code) || null;

  if (RETRYABLE_META_ERROR_CODES.has(metaCode)) {
    return { isPermanent: false, metaCode };
  }
  if (httpStatus === 429 || httpStatus === 408 || httpStatus >= 500) {
    return { isPermanent: false, metaCode };
  }
  if (PERMANENT_META_ERROR_CODES.has(metaCode)) {
    return { isPermanent: true, metaCode };
  }
  if (httpStatus >= 400 && httpStatus < 500) {
    return { isPermanent: true, metaCode };
  }
  return { isPermanent: false, metaCode };
}

export function formatMetaErrorMessage(httpStatus, data, templateName = '') {
  const errObj = data?.error || {};
  const metaCode = errObj.code;
  const details = errObj.error_data?.details || errObj.message || `Meta Graph API error (HTTP ${httpStatus})`;

  if (metaCode === 132001 || metaCode === 132015 || metaCode === 132016) {
    return `WhatsApp template "${templateName}" is missing, unapproved, paused, or language mismatch (Meta #${metaCode}): ${details}`;
  }
  if (metaCode === 132000 || metaCode === 132012) {
    return `WhatsApp template "${templateName}" parameter count/format mismatch (Meta #${metaCode}): ${details}`;
  }
  if (metaCode === 131030) {
    return `Recipient number is not in the Meta test allowed recipient list (Meta #131030): ${details}`;
  }
  if (metaCode === 131026) {
    return `Recipient number is not registered on WhatsApp or undeliverable (Meta #131026): ${details}`;
  }
  if (metaCode === 190) {
    return `Meta WhatsApp access token is invalid or expired (Meta #190). Please update WHATSAPP_ACCESS_TOKEN on the server.`;
  }

  return metaCode ? `Meta WhatsApp Error #${metaCode}: ${details}` : details;
}

export function buildQrInvitationTemplateComponents({ event, attendee, qrData }) {
  const formattedDate = new Date(event.date).toLocaleDateString('en-IN', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const components = [
    {
      type: 'body',
      parameters: [
        { type: 'text', text: String(attendee.name || 'Attendee').slice(0, 120) },
        { type: 'text', text: String(event.name || 'Conference Event').slice(0, 120) },
        { type: 'text', text: formattedDate },
        { type: 'text', text: String(event.venue || 'Main Venue').slice(0, 120) },
      ],
    },
  ];

  if (env.WHATSAPP_TEMPLATE_URL_PARAM_MODE !== 'none') {
    const urlParamValue =
      env.WHATSAPP_TEMPLATE_URL_PARAM_MODE === 'url' ? qrData.passUrl : qrData.rawPassToken;
    components.push({
      type: 'button',
      sub_type: 'url',
      index: '0',
      parameters: [{ type: 'text', text: String(urlParamValue) }],
    });
  }

  return components;
}

export async function sendWhatsAppTemplateMessage({
  to,
  templateName,
  languageCode = 'en',
  components = [],
  timeoutMs = env.WHATSAPP_TIMEOUT_MS,
}) {
  if (env.WHATSAPP_PROVIDER !== 'meta') {
    throw createWhatsAppError('WhatsApp delivery is disabled (WHATSAPP_PROVIDER=disabled)', {
      code: 'WHATSAPP_DISABLED',
      statusCode: 400,
      isPermanent: true,
    });
  }

  if (!env.WHATSAPP_ACCESS_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID) {
    throw createWhatsAppError(
      'Meta WhatsApp Cloud API credentials are not configured (set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID)',
      {
        code: 'WHATSAPP_NOT_CONFIGURED',
        statusCode: 400,
        isPermanent: true,
      }
    );
  }

  const resolvedTemplateName = String(templateName || '').trim();
  if (!resolvedTemplateName) {
    throw createWhatsAppError(
      'No approved WhatsApp template configured (set WHATSAPP_TEMPLATE_NAME in server environment)',
      {
        code: 'WHATSAPP_TEMPLATE_NOT_CONFIGURED',
        statusCode: 400,
        isPermanent: true,
      }
    );
  }

  const recipientNumber = formatWhatsAppNumber(to, env.DEFAULT_PHONE_COUNTRY_CODE || '91');
  if (!recipientNumber) {
    throw createWhatsAppError(
      'Invalid mobile number for WhatsApp. Use an Indian 10-digit mobile or E.164 country code (e.g. 919876543210).',
      {
        code: 'INVALID_WHATSAPP_NUMBER',
        statusCode: 400,
        isPermanent: true,
      }
    );
  }

  const endpoint = `https://graph.facebook.com/${env.WHATSAPP_API_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`;

  const templatePayload = {
    name: resolvedTemplateName,
    language: { code: String(languageCode || 'en').trim() },
  };
  if (Array.isArray(components) && components.length > 0) {
    templatePayload.components = components;
  }

  const payload = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: recipientNumber,
    type: 'template',
    template: templatePayload,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      const { isPermanent, metaCode } = classifyMetaError(res.status, data?.error);
      const formattedMessage = formatMetaErrorMessage(res.status, data, resolvedTemplateName);
      logger.warn(
        {
          httpStatus: res.status,
          metaCode,
          isPermanent,
          templateName: resolvedTemplateName,
        },
        'Meta WhatsApp API rejected request'
      );
      throw createWhatsAppError(formattedMessage, {
        code: isPermanent ? 'WHATSAPP_PERMANENT_ERROR' : 'WHATSAPP_TEMPORARY_ERROR',
        statusCode: res.status >= 400 && res.status < 500 ? 400 : 502,
        isPermanent,
        metaCode,
      });
    }

    const providerMessageId = data?.messages?.[0]?.id || '';
    if (!providerMessageId) {
      throw createWhatsAppError('Meta WhatsApp API did not return a message ID', {
        code: 'WHATSAPP_INVALID_RESPONSE',
        statusCode: 502,
        isPermanent: false,
      });
    }

    return {
      providerMessageId,
      recipientNumber,
      templateName: resolvedTemplateName,
      templateLanguage: templatePayload.language.code,
      contactWaId: data?.contacts?.[0]?.wa_id || recipientNumber,
    };
  } catch (err) {
    if (err.name === 'AbortError') {
      throw createWhatsAppError(
        `Meta WhatsApp API request timed out after ${timeoutMs}ms`,
        {
          code: 'WHATSAPP_TIMEOUT',
          statusCode: 504,
          isPermanent: false,
        }
      );
    }
    if (err.code && err.isPermanent !== undefined) {
      throw err;
    }
    throw createWhatsAppError(`Meta WhatsApp network error: ${err.message}`, {
      code: 'WHATSAPP_NETWORK_ERROR',
      statusCode: 502,
      isPermanent: false,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function sendWhatsAppQrInvitation({ event, attendee, qrData }) {
  if (!attendee?.whatsappOptIn) {
    throw createWhatsAppError(
      'Attendee has not opted in to WhatsApp notifications',
      {
        code: 'WHATSAPP_OPT_IN_REQUIRED',
        statusCode: 400,
        isPermanent: true,
      }
    );
  }

  const templateName = env.WHATSAPP_TEMPLATE_NAME;
  const languageCode = env.WHATSAPP_TEMPLATE_LANGUAGE || 'en';
  const components = buildQrInvitationTemplateComponents({ event, attendee, qrData });

  return sendWhatsAppTemplateMessage({
    to: attendee.phone,
    templateName,
    languageCode,
    components,
  });
}

export async function sendTestWhatsAppMessage({
  to,
  templateName,
  languageCode,
  bodyParams = [],
}) {
  const resolvedTemplate = String(templateName || env.WHATSAPP_TEST_TEMPLATE_NAME || 'hello_world').trim();
  const resolvedLang = String(languageCode || env.WHATSAPP_TEST_TEMPLATE_LANGUAGE || 'en_US').trim();

  const components =
    Array.isArray(bodyParams) && bodyParams.length > 0
      ? [
          {
            type: 'body',
            parameters: bodyParams.map((value) => ({ type: 'text', text: String(value) })),
          },
        ]
      : [];

  return sendWhatsAppTemplateMessage({
    to,
    templateName: resolvedTemplate,
    languageCode: resolvedLang,
    components,
  });
}

export async function fetchConfiguredTemplates() {
  if (!env.WHATSAPP_ACCESS_TOKEN || !env.WHATSAPP_BUSINESS_ACCOUNT_ID) {
    return {
      available: false,
      reason: 'WHATSAPP_BUSINESS_ACCOUNT_ID or WHATSAPP_ACCESS_TOKEN not configured',
      templates: [],
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), env.WHATSAPP_TIMEOUT_MS);

  try {
    const endpoint = `https://graph.facebook.com/${env.WHATSAPP_API_VERSION}/${env.WHATSAPP_BUSINESS_ACCOUNT_ID}/message_templates?fields=name,status,category,language,rejected_reason&limit=50`;
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        available: false,
        reason: formatMetaErrorMessage(res.status, data),
        templates: [],
      };
    }
    return {
      available: true,
      reason: '',
      templates: (data.data || []).map((t) => ({
        name: t.name,
        status: t.status,
        category: t.category,
        language: t.language,
        rejectedReason: t.rejected_reason || '',
      })),
    };
  } catch (err) {
    return {
      available: false,
      reason: err.name === 'AbortError' ? 'Meta API request timed out' : err.message,
      templates: [],
    };
  } finally {
    clearTimeout(timer);
  }
}
