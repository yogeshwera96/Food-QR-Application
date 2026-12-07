import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import * as redemptionService from '../services/redemptionService.js';
import { ScanLog } from '../models/ScanLog.js';

export const verifyScan = asyncHandler(async (req, res) => {
  const outcome = await redemptionService.verifyAndRedeemMeal({
    qrPayload: req.body.qrPayload,
    eventId: req.body.eventId,
    mealType: req.body.mealType,
    staffUser: req.user,
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'] || '',
  });
  res.status(outcome.statusCode).json(outcome.body);
});

export const getScannerStats = asyncHandler(async (req, res) => {
  const stats = await redemptionService.getStaffScannerStats({
    eventId: req.params.eventId,
    staffUser: req.user,
  });
  if (!stats) {
    throw new AppError('You are not authorized to view stats for this event', 403, 'FORBIDDEN');
  }
  res.json({ success: true, data: stats });
});

export const listScanLogs = asyncHandler(async (req, res) => {
  const page = Number(req.query.page) || 1;
  const limit = Math.min(100, Number(req.query.limit) || 25);
  const filter = {};
  if (req.query.eventId) filter.eventId = req.query.eventId;
  if (req.query.result) filter.result = req.query.result;
  if (req.query.mealType) filter.mealType = req.query.mealType;

  const [items, total] = await Promise.all([
    ScanLog.find(filter)
      .sort({ scannedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('eventId', 'name')
      .populate('attendeeId', 'name attendeeCode')
      .populate('staffId', 'name email')
      .lean(),
    ScanLog.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: {
      items,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    },
  });
});
