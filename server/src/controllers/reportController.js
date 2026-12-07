import { asyncHandler } from '../middleware/errorHandler.js';
import * as reportService from '../services/reportService.js';

export const getDashboard = asyncHandler(async (req, res) => {
  const data = await reportService.getDashboardStats(req.query.eventId || null);
  res.json({ success: true, data });
});

export const getReport = asyncHandler(async (req, res) => {
  const data = await reportService.getReportData({
    eventId: req.query.eventId || null,
    reportType: req.query.reportType || 'all_attendees',
    search: req.query.search || '',
    sortBy: req.query.sortBy || 'createdAt',
    sortOrder: req.query.sortOrder || 'desc',
    page: Number(req.query.page) || 1,
    limit: Math.min(100, Number(req.query.limit) || 25),
  });
  res.json({ success: true, data });
});

export const exportReport = asyncHandler(async (req, res) => {
  const file = await reportService.exportReportFile({
    format: req.query.format || 'csv',
    eventId: req.query.eventId || null,
    reportType: req.query.reportType || 'all_attendees',
    search: req.query.search || '',
    sortBy: req.query.sortBy || 'createdAt',
    sortOrder: req.query.sortOrder || 'desc',
  });

  res.setHeader('Content-Type', file.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
  res.send(file.buffer);
});
