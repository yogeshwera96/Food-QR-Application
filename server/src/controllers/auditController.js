import { asyncHandler } from '../middleware/errorHandler.js';
import * as auditService from '../services/auditService.js';

export const listAuditLogs = asyncHandler(async (req, res) => {
  const data = await auditService.queryAuditLogs({
    eventId: req.query.eventId,
    action: req.query.action,
    page: Number(req.query.page) || 1,
    limit: Math.min(100, Number(req.query.limit) || 25),
  });
  res.json({ success: true, data });
});
