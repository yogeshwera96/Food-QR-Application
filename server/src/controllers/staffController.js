import { asyncHandler } from '../middleware/errorHandler.js';
import * as staffService from '../services/staffService.js';

export const listStaff = asyncHandler(async (_req, res) => {
  const staff = await staffService.listStaff();
  res.json({ success: true, data: { staff } });
});

export const createStaff = asyncHandler(async (req, res) => {
  const staff = await staffService.createStaff(req.body, req.user, req.ip);
  res.status(201).json({ success: true, data: { staff } });
});

export const updateStaff = asyncHandler(async (req, res) => {
  const staff = await staffService.updateStaff(req.params.staffId, req.body, req.user, req.ip);
  res.json({ success: true, data: { staff } });
});

export const deleteStaff = asyncHandler(async (req, res) => {
  const result = await staffService.deleteStaff(req.params.staffId, req.user, req.ip);
  res.json({ success: true, data: result });
});
