import mongoose from 'mongoose';
import PDFDocument from 'pdfkit';
import { MEAL_TYPES, QR_STATUS, SCAN_RESULTS } from '@food-qr/shared';
import { Attendee } from '../models/Attendee.js';
import { Event } from '../models/Event.js';
import { FoodRedemption } from '../models/FoodRedemption.js';
import { QRCodeToken } from '../models/QRCodeToken.js';
import { ScanLog } from '../models/ScanLog.js';
import { buildCsvString, buildExcelBuffer } from '../utils/csvExcel.js';
import { AppError } from '../middleware/errorHandler.js';

function toObjectIdIfPresent(id) {
  if (!id) return null;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid eventId', 400, 'INVALID_ID');
  }
  return new mongoose.Types.ObjectId(id);
}

export async function getDashboardStats(eventId = null) {
  const oid = toObjectIdIfPresent(eventId);
  const eventFilter = oid ? { eventId: oid } : {};

  const [
    attendeeStats,
    redemptionCounts,
    qrGeneratedCount,
    qrPendingCount,
    scanStats,
    hourlyTimeline,
    eventBreakdown,
  ] = await Promise.all([
    Attendee.aggregate([
      { $match: eventFilter },
      {
        $group: {
          _id: null,
          totalRegistered: { $sum: 1 },
          activeAttendees: { $sum: { $cond: ['$isActive', 1, 0] } },
          lunchEligible: { $sum: { $cond: [{ $and: ['$isActive', '$lunchEligible'] }, 1, 0] } },
          dinnerEligible: { $sum: { $cond: [{ $and: ['$isActive', '$dinnerEligible'] }, 1, 0] } },
        },
      },
    ]),
    FoodRedemption.aggregate([
      { $match: eventFilter },
      { $group: { _id: '$mealType', count: { $sum: 1 } } },
    ]),
    QRCodeToken.countDocuments({ ...eventFilter, status: QR_STATUS.ACTIVE }),
    Attendee.countDocuments({
      ...eventFilter,
      isActive: true,
      $or: [
        { lunchEligible: true, lunchCollectedAt: null },
        { dinnerEligible: true, dinnerCollectedAt: null },
      ],
    }),
    ScanLog.aggregate([
      { $match: eventFilter },
      { $group: { _id: '$result', count: { $sum: 1 } } },
    ]),
    FoodRedemption.aggregate([
      { $match: eventFilter },
      {
        $group: {
          _id: {
            hour: { $dateToString: { format: '%Y-%m-%d %H:00', date: '$collectedAt' } },
            mealType: '$mealType',
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { '_id.hour': 1 } },
    ]),
    Event.find(oid ? { _id: oid } : {})
      .select('name date venue maxAttendees registeredCount isActive distributionEnabled')
      .sort({ date: -1 })
      .limit(10)
      .lean(),
  ]);

  const att = attendeeStats[0] || {
    totalRegistered: 0,
    activeAttendees: 0,
    lunchEligible: 0,
    dinnerEligible: 0,
  };
  const redMap = new Map(redemptionCounts.map((r) => [r._id, r.count]));
  const scanMap = new Map(scanStats.map((s) => [s._id, s.count]));

  const lunchDistributed = redMap.get(MEAL_TYPES.LUNCH) || 0;
  const dinnerDistributed = redMap.get(MEAL_TYPES.DINNER) || 0;

  const unauthorizedResults = [
    SCAN_RESULTS.INVALID_QR,
    SCAN_RESULTS.REVOKED_QR,
    SCAN_RESULTS.EXPIRED_QR,
    SCAN_RESULTS.UNAUTHORIZED,
    SCAN_RESULTS.ATTENDEE_INACTIVE,
  ];
  const unauthorizedAttempts = unauthorizedResults.reduce(
    (sum, key) => sum + (scanMap.get(key) || 0),
    0
  );

  // Build merged hourly chart series
  const hourMap = new Map();
  for (const row of hourlyTimeline) {
    const hour = row._id.hour;
    if (!hourMap.has(hour)) hourMap.set(hour, { timeSlot: hour, lunch: 0, dinner: 0 });
    hourMap.get(hour)[row._id.mealType] = row.count;
  }

  return {
    kpis: {
      totalRegisteredAttendees: att.totalRegistered,
      totalLunchEligible: att.lunchEligible,
      totalDinnerEligible: att.dinnerEligible,
      lunchDistributed,
      dinnerDistributed,
      remainingLunch: Math.max(0, att.lunchEligible - lunchDistributed),
      remainingDinner: Math.max(0, att.dinnerEligible - dinnerDistributed),
      qrCodesGenerated: qrGeneratedCount,
      qrCodesPendingRedemption: qrPendingCount,
      successfulVerifications: scanMap.get(SCAN_RESULTS.SUCCESS) || 0,
      duplicateScanAttempts: scanMap.get(SCAN_RESULTS.DUPLICATE) || 0,
      unauthorizedScanAttempts: unauthorizedAttempts,
    },
    charts: {
      timeDistribution: Array.from(hourMap.values()),
      scanBreakdown: [
        { name: 'Success', value: scanMap.get(SCAN_RESULTS.SUCCESS) || 0 },
        { name: 'Duplicate', value: scanMap.get(SCAN_RESULTS.DUPLICATE) || 0 },
        { name: 'Unauthorized/Invalid', value: unauthorizedAttempts },
        { name: 'Not Eligible', value: scanMap.get(SCAN_RESULTS.NOT_ELIGIBLE) || 0 },
        { name: 'Outside Window', value: scanMap.get(SCAN_RESULTS.OUTSIDE_WINDOW) || 0 },
      ],
    },
    events: eventBreakdown,
  };
}

const ATTENDEE_COLUMNS = [
  { key: 'attendeeCode', label: 'Attendee ID', width: 16 },
  { key: 'name', label: 'Name', width: 24 },
  { key: 'email', label: 'Email', width: 28 },
  { key: 'phone', label: 'Mobile', width: 18 },
  { key: 'eventName', label: 'Event', width: 24 },
  { key: 'lunchEligible', label: 'Lunch Eligible', width: 14 },
  { key: 'lunchCollectedAt', label: 'Lunch Collected At', width: 22 },
  { key: 'dinnerEligible', label: 'Dinner Eligible', width: 14 },
  { key: 'dinnerCollectedAt', label: 'Dinner Collected At', width: 22 },
];

const SCAN_LOG_COLUMNS = [
  { key: 'scannedAt', label: 'Timestamp', width: 22 },
  { key: 'eventName', label: 'Event', width: 24 },
  { key: 'attendeeCode', label: 'Attendee ID', width: 16 },
  { key: 'attendeeName', label: 'Attendee Name', width: 22 },
  { key: 'mealType', label: 'Meal', width: 12 },
  { key: 'result', label: 'Result', width: 18 },
  { key: 'staffName', label: 'Staff', width: 20 },
  { key: 'reason', label: 'Details', width: 32 },
];

function formatDate(d) {
  return d ? new Date(d).toISOString().replace('T', ' ').slice(0, 19) : '-';
}

function mapAttendeeRow(a) {
  return {
    id: a._id.toString(),
    attendeeCode: a.attendeeCode,
    name: a.name,
    email: a.email,
    phone: a.phone,
    eventName: a.eventId?.name || '-',
    lunchEligible: a.lunchEligible ? 'Yes' : 'No',
    lunchCollectedAt: formatDate(a.lunchCollectedAt),
    dinnerEligible: a.dinnerEligible ? 'Yes' : 'No',
    dinnerCollectedAt: formatDate(a.dinnerCollectedAt),
  };
}

function mapScanRow(s) {
  return {
    id: s._id.toString(),
    scannedAt: formatDate(s.scannedAt),
    eventName: s.eventId?.name || '-',
    attendeeCode: s.attendeeId?.attendeeCode || '-',
    attendeeName: s.attendeeId?.name || '-',
    mealType: s.mealType,
    result: s.result,
    staffName: s.staffId?.name || '-',
    reason: s.reason || '-',
  };
}

export async function getReportData({
  eventId = null,
  reportType = 'all_attendees',
  search = '',
  sortBy = 'createdAt',
  sortOrder = 'desc',
  page = 1,
  limit = 25,
  exportAll = false,
}) {
  const oid = toObjectIdIfPresent(eventId);
  const skip = exportAll ? 0 : (page - 1) * limit;
  const pageLimit = exportAll ? 5000 : limit;
  const dir = sortOrder === 'asc' ? 1 : -1;

  if (reportType === 'staff_wise') {
    const match = oid ? { eventId: oid } : {};
    const rows = await FoodRedemption.aggregate([
      { $match: match },
      {
        $group: {
          _id: { staffId: '$verifiedBy', eventId: '$eventId' },
          lunchCount: { $sum: { $cond: [{ $eq: ['$mealType', 'lunch'] }, 1, 0] } },
          dinnerCount: { $sum: { $cond: [{ $eq: ['$mealType', 'dinner'] }, 1, 0] } },
          totalCount: { $sum: 1 },
          lastScanAt: { $max: '$collectedAt' },
        },
      },
      {
        $lookup: { from: 'users', localField: '_id.staffId', foreignField: '_id', as: 'staff' },
      },
      {
        $lookup: { from: 'events', localField: '_id.eventId', foreignField: '_id', as: 'event' },
      },
      { $unwind: { path: '$staff', preserveNullAndEmptyArrays: true } },
      { $unwind: { path: '$event', preserveNullAndEmptyArrays: true } },
      { $sort: { totalCount: dir } },
    ]);

    const mapped = rows
      .map((r) => ({
        id: `${r._id.staffId}-${r._id.eventId}`,
        staffName: r.staff?.name || 'Unknown',
        staffEmail: r.staff?.email || '-',
        eventName: r.event?.name || '-',
        lunchCount: r.lunchCount,
        dinnerCount: r.dinnerCount,
        totalCount: r.totalCount,
        lastScanAt: formatDate(r.lastScanAt),
      }))
      .filter((r) =>
        search ? `${r.staffName} ${r.staffEmail} ${r.eventName}`.toLowerCase().includes(search.toLowerCase()) : true
      );

    return {
      columns: [
        { key: 'staffName', label: 'Staff Name', width: 22 },
        { key: 'staffEmail', label: 'Staff Email', width: 26 },
        { key: 'eventName', label: 'Event', width: 24 },
        { key: 'lunchCount', label: 'Lunch Verified', width: 16 },
        { key: 'dinnerCount', label: 'Dinner Verified', width: 16 },
        { key: 'totalCount', label: 'Total Meals', width: 14 },
        { key: 'lastScanAt', label: 'Last Scan', width: 22 },
      ],
      items: mapped.slice(skip, skip + pageLimit),
      pagination: {
        page,
        limit,
        total: mapped.length,
        totalPages: Math.max(1, Math.ceil(mapped.length / limit)),
      },
    };
  }

  if (reportType === 'time_wise') {
    const match = oid ? { eventId: oid } : {};
    const rows = await FoodRedemption.aggregate([
      { $match: match },
      {
        $group: {
          _id: {
            hour: { $dateToString: { format: '%Y-%m-%d %H:00', date: '$collectedAt' } },
          },
          lunchCount: { $sum: { $cond: [{ $eq: ['$mealType', 'lunch'] }, 1, 0] } },
          dinnerCount: { $sum: { $cond: [{ $eq: ['$mealType', 'dinner'] }, 1, 0] } },
          totalCount: { $sum: 1 },
        },
      },
      { $sort: { '_id.hour': dir } },
    ]);
    const mapped = rows.map((r) => ({
      id: r._id.hour,
      timeSlot: r._id.hour,
      lunchCount: r.lunchCount,
      dinnerCount: r.dinnerCount,
      totalCount: r.totalCount,
    }));
    return {
      columns: [
        { key: 'timeSlot', label: 'Hourly Time Window (UTC)', width: 26 },
        { key: 'lunchCount', label: 'Lunch Distributed', width: 18 },
        { key: 'dinnerCount', label: 'Dinner Distributed', width: 18 },
        { key: 'totalCount', label: 'Total Distributed', width: 18 },
      ],
      items: mapped.slice(skip, skip + pageLimit),
      pagination: {
        page,
        limit,
        total: mapped.length,
        totalPages: Math.max(1, Math.ceil(mapped.length / limit)),
      },
    };
  }

  if (reportType === 'duplicate_scans' || reportType === 'invalid_scans') {
    const filter = { ...(oid ? { eventId: oid } : {}) };
    if (reportType === 'duplicate_scans') {
      filter.result = SCAN_RESULTS.DUPLICATE;
    } else {
      filter.result = {
        $in: [
          SCAN_RESULTS.INVALID_QR,
          SCAN_RESULTS.REVOKED_QR,
          SCAN_RESULTS.EXPIRED_QR,
          SCAN_RESULTS.UNAUTHORIZED,
          SCAN_RESULTS.ATTENDEE_INACTIVE,
        ],
      };
    }

    const [rows, total] = await Promise.all([
      ScanLog.find(filter)
        .sort({ scannedAt: dir })
        .skip(skip)
        .limit(pageLimit)
        .populate('eventId', 'name')
        .populate('attendeeId', 'name attendeeCode')
        .populate('staffId', 'name')
        .lean(),
      ScanLog.countDocuments(filter),
    ]);

    return {
      columns: SCAN_LOG_COLUMNS,
      items: rows.map(mapScanRow),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  // Attendee-based reports
  const filter = { ...(oid ? { eventId: oid } : {}) };
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ name: regex }, { email: regex }, { phone: regex }, { attendeeCode: regex }];
  }

  if (reportType === 'lunch_distributed') {
    filter.lunchCollectedAt = { $ne: null };
  } else if (reportType === 'dinner_distributed') {
    filter.dinnerCollectedAt = { $ne: null };
  } else if (reportType === 'both_meals') {
    filter.lunchCollectedAt = { $ne: null };
    filter.dinnerCollectedAt = { $ne: null };
  } else if (reportType === 'only_lunch') {
    filter.lunchCollectedAt = { $ne: null };
    filter.dinnerCollectedAt = null;
  } else if (reportType === 'only_dinner') {
    filter.lunchCollectedAt = null;
    filter.dinnerCollectedAt = { $ne: null };
  } else if (reportType === 'no_food') {
    filter.lunchCollectedAt = null;
    filter.dinnerCollectedAt = null;
  }

  const allowedSortFields = new Set(['name', 'attendeeCode', 'createdAt', 'lunchCollectedAt', 'dinnerCollectedAt']);
  const sortField = allowedSortFields.has(sortBy) ? sortBy : 'createdAt';

  const [rows, total] = await Promise.all([
    Attendee.find(filter)
      .sort({ [sortField]: dir })
      .skip(skip)
      .limit(pageLimit)
      .populate('eventId', 'name')
      .lean(),
    Attendee.countDocuments(filter),
  ]);

  return {
    columns: ATTENDEE_COLUMNS,
    items: rows.map(mapAttendeeRow),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function generatePdfReportBuffer({ title, columns, rows }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 32 });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(16).fillColor('#0f172a').text(title);
    doc.fontSize(9).fillColor('#475569').text(`Generated at: ${new Date().toISOString()}   |   Total Records: ${rows.length}`);
    doc.moveDown(1);

    const visibleCols = columns.slice(0, 7);
    const usableWidth = doc.page.width - 64;
    const colWidth = usableWidth / visibleCols.length;

    const drawHeader = () => {
      const y = doc.y;
      doc.rect(32, y, usableWidth, 22).fill('#0f766e');
      doc.fillColor('#ffffff').fontSize(8.5);
      visibleCols.forEach((col, i) => {
        doc.text(col.label, 36 + i * colWidth, y + 6, { width: colWidth - 8, ellipsis: true });
      });
      doc.y = y + 26;
      doc.fillColor('#0f172a');
    };

    drawHeader();

    rows.forEach((row, idx) => {
      if (doc.y > doc.page.height - 50) {
        doc.addPage();
        drawHeader();
      }
      const y = doc.y;
      if (idx % 2 === 1) {
        doc.rect(32, y - 2, usableWidth, 18).fill('#f8fafc');
        doc.fillColor('#0f172a');
      }
      doc.fontSize(8);
      visibleCols.forEach((col, i) => {
        doc.text(String(row[col.key] ?? '-'), 36 + i * colWidth, y + 2, {
          width: colWidth - 8,
          ellipsis: true,
        });
      });
      doc.y = y + 18;
    });

    doc.end();
  });
}

export async function exportReportFile({ format, ...query }) {
  const report = await getReportData({ ...query, exportAll: true });
  const title = `Food Distribution Report - ${query.reportType || 'all_attendees'}`;

  if (format === 'csv') {
    const csv = buildCsvString(report.columns, report.items);
    return {
      contentType: 'text/csv; charset=utf-8',
      filename: `${query.reportType || 'report'}.csv`,
      buffer: Buffer.from(csv, 'utf8'),
    };
  }

  if (format === 'xlsx') {
    const buffer = await buildExcelBuffer(query.reportType || 'Report', report.columns, report.items);
    return {
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: `${query.reportType || 'report'}.xlsx`,
      buffer,
    };
  }

  if (format === 'pdf') {
    const buffer = await generatePdfReportBuffer({
      title,
      columns: report.columns,
      rows: report.items,
    });
    return {
      contentType: 'application/pdf',
      filename: `${query.reportType || 'report'}.pdf`,
      buffer,
    };
  }

  throw new AppError('Unsupported export format (use csv, xlsx, or pdf)', 400, 'INVALID_FORMAT');
}
