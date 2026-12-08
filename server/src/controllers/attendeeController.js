import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import * as attendeeService from '../services/attendeeService.js';

export const listAttendees = asyncHandler(async (req, res) => {
  const result = await attendeeService.listAttendees({
    eventId: req.query.eventId,
    search: req.query.search,
    mealStatus: req.query.mealStatus,
    isActive: req.query.isActive,
    page: Number(req.query.page) || 1,
    limit: Math.min(100, Number(req.query.limit) || 25),
  });
  res.json({ success: true, data: result });
});

export const createAttendee = asyncHandler(async (req, res) => {
  const result = await attendeeService.createAttendee({
    eventId: req.params.eventId,
    data: req.body,
    actor: req.user,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data: result });
});

export const validateBulkUpload = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new AppError('Please upload a CSV or Excel (.xlsx) file', 400, 'FILE_REQUIRED');
  }
  const result = await attendeeService.validateBulkUpload({
    eventId: req.params.eventId,
    buffer: req.file.buffer,
    filename: req.file.originalname,
  });
  res.json({ success: true, data: result });
});

export const bulkImportAttendees = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new AppError('Please upload a CSV or Excel (.xlsx) file', 400, 'FILE_REQUIRED');
  }
  const result = await attendeeService.bulkImportAttendees({
    eventId: req.params.eventId,
    buffer: req.file.buffer,
    filename: req.file.originalname,
    actor: req.user,
    ipAddress: req.ip,
  });
  res.status(201).json({ success: true, data: result });
});

export const updateAttendee = asyncHandler(async (req, res) => {
  const attendee = await attendeeService.updateAttendee(
    req.params.attendeeId,
    req.body,
    req.user,
    req.ip
  );
  res.json({ success: true, data: { attendee } });
});

export const deleteAttendee = asyncHandler(async (req, res) => {
  const result = await attendeeService.deleteAttendee(req.params.attendeeId, req.user, req.ip);
  res.json({ success: true, data: result });
});

export const bulkDeleteAttendees = asyncHandler(async (req, res) => {
  const result = await attendeeService.bulkDeleteAttendees(req.body.attendeeIds, req.user, req.ip);
  res.json({ success: true, data: result });
});
