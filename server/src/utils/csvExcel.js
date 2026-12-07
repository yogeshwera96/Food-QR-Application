import ExcelJS from 'exceljs';
import { parse as parseCsv } from 'csv-parse/sync';

export function sanitizeCsvCell(value) {
  const str = String(value ?? '');
  // Prevent CSV formula injection when opened in Excel/Sheets
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

export function buildCsvString(headers, rows) {
  const headerLine = headers.map((h) => sanitizeCsvCell(h.label)).join(',');
  const dataLines = rows.map((row) =>
    headers.map((h) => sanitizeCsvCell(row[h.key])).join(',')
  );
  return [headerLine, ...dataLines].join('\r\n');
}

export async function buildExcelBuffer(sheetName, columns, rows) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Smart Food QR System';
  workbook.created = new Date();
  const sheet = workbook.addWorksheet(sheetName.slice(0, 31));

  sheet.columns = columns.map((c) => ({
    header: c.label,
    key: c.key,
    width: c.width || 22,
  }));

  sheet.getRow(1).font = { bold: true };
  for (const row of rows) {
    sheet.addRow(row);
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function parseSpreadsheetBuffer(buffer, filename = '') {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.csv')) {
    return parseCsv(buffer.toString('utf8'), {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      bom: true,
    });
  }

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) return [];

    const headers = [];
    const rows = [];
    worksheet.eachRow((row, rowNumber) => {
      const values = row.values; // 1-indexed array
      if (rowNumber === 1) {
        for (let i = 1; i < values.length; i += 1) {
          headers[i] = String(values[i] ?? '').trim();
        }
        return;
      }
      const record = {};
      let hasAnyValue = false;
      for (let i = 1; i < headers.length; i += 1) {
        const key = headers[i];
        if (!key) continue;
        let cellVal = values[i];
        if (cellVal && typeof cellVal === 'object') {
          cellVal = cellVal.text || cellVal.result || '';
        }
        const normalizedVal = cellVal === undefined || cellVal === null ? '' : String(cellVal).trim();
        if (normalizedVal) hasAnyValue = true;
        record[key] = normalizedVal;
      }
      if (hasAnyValue) rows.push(record);
    });
    return rows;
  }

  throw new Error('Unsupported file format. Please upload a .xlsx or .csv file.');
}
