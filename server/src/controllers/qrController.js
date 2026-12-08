import { asyncHandler } from '../middleware/errorHandler.js';
import * as qrService from '../services/qrService.js';

export const listQRTokens = asyncHandler(async (req, res) => {
  const result = await qrService.listQRTokens({
    eventId: req.query.eventId,
    status: req.query.status,
    page: Number(req.query.page) || 1,
    limit: Math.min(100, Number(req.query.limit) || 25),
  });
  res.json({ success: true, data: result });
});

export const getAdminQRPreview = asyncHandler(async (req, res) => {
  const data = await qrService.getAdminQRPreview(req.params.attendeeId);
  res.json({ success: true, data });
});

export const regenerateQR = asyncHandler(async (req, res) => {
  const data = await qrService.revokeAndRegenerateQR(req.params.attendeeId, req.user, req.ip);
  res.json({ success: true, data });
});

export const getPublicPass = asyncHandler(async (req, res) => {
  const data = await qrService.getPublicPassByToken(req.params.passToken);
  res.json({ success: true, data });
});

export const deleteQRToken = asyncHandler(async (req, res) => {
  const result = await qrService.deleteQRToken(req.params.tokenId, req.user, req.ip);
  res.json({ success: true, data: result });
});
