import { asyncHandler } from '../middleware/errorHandler.js';
import * as eventService from '../services/eventService.js';

export const listEvents = asyncHandler(async (req, res) => {
  const events = await eventService.listEvents(req.user);
  res.json({ success: true, data: { events } });
});

export const getEvent = asyncHandler(async (req, res) => {
  const event = await eventService.getEventById(req.params.eventId);
  res.json({ success: true, data: { event } });
});

export const createEvent = asyncHandler(async (req, res) => {
  const event = await eventService.createEvent(req.body, req.user, req.ip);
  res.status(201).json({ success: true, data: { event } });
});

export const updateEvent = asyncHandler(async (req, res) => {
  const event = await eventService.updateEvent(req.params.eventId, req.body, req.user, req.ip);
  res.json({ success: true, data: { event } });
});

export const toggleDistribution = asyncHandler(async (req, res) => {
  const event = await eventService.toggleDistribution(
    req.params.eventId,
    req.body.distributionEnabled,
    req.user,
    req.ip
  );
  res.json({ success: true, data: { event } });
});

export const deleteEvent = asyncHandler(async (req, res) => {
  const result = await eventService.deleteEvent(req.params.eventId, req.user, req.ip);
  res.json({ success: true, data: result });
});
