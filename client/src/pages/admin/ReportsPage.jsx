import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  FormControl,
  Grid2 as Grid,
  InputLabel,
  MenuItem,
  Pagination,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
} from '@mui/material';
import DownloadIcon from '@mui/icons-material/Download';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import PrintIcon from '@mui/icons-material/Print';
import { api, getErrorMessage } from '../../api/client.js';
import { PageHeader } from '../../components/common/PageHeader.jsx';

const REPORT_TYPES = [
  { value: 'all_attendees', label: 'Total Registered Attendees' },
  { value: 'lunch_distributed', label: 'Lunch Distribution Report' },
  { value: 'dinner_distributed', label: 'Dinner Distribution Report' },
  { value: 'both_meals', label: 'Collected Both Meals' },
  { value: 'only_lunch', label: 'Collected Only Lunch' },
  { value: 'only_dinner', label: 'Collected Only Dinner' },
  { value: 'no_food', label: 'Not Collected Any Food' },
  { value: 'duplicate_scans', label: 'Duplicate Scan Attempts' },
  { value: 'invalid_scans', label: 'Invalid / Unauthorized Scan Attempts' },
  { value: 'staff_wise', label: 'Staff-Wise Distribution Report' },
  { value: 'time_wise', label: 'Time-Wise Distribution Report' },
];

export function ReportsPage() {
  const [events, setEvents] = useState([]);
  const [eventId, setEventId] = useState('');
  const [reportType, setReportType] = useState('all_attendees');
  const [search, setSearch] = useState('');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);
  const [report, setReport] = useState({ columns: [], items: [], pagination: { totalPages: 1 } });
  const [error, setError] = useState('');

  const loadReport = useCallback(async () => {
    setError('');
    try {
      const res = await api.get('/reports', {
        params: {
          ...(eventId ? { eventId } : {}),
          reportType,
          ...(search ? { search } : {}),
          sortOrder,
          page,
          limit: 25,
        },
      });
      setReport(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load report'));
    }
  }, [eventId, reportType, search, sortOrder, page]);

  useEffect(() => {
    api.get('/events').then((res) => setEvents(res.data.data.events || []));
  }, []);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleDownload = async (format) => {
    try {
      const res = await api.get('/reports/export', {
        params: {
          format,
          ...(eventId ? { eventId } : {}),
          reportType,
          ...(search ? { search } : {}),
          sortOrder,
        },
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${reportType}.${format}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(getErrorMessage(err, `Failed to export ${format.toUpperCase()}`));
    }
  };

  return (
    <Box>
      <PageHeader
        title="Reports & Analytics"
        subtitle="Filterable meal distribution, staff performance, and security reports with Excel, CSV, and PDF exports"
        actions={
          <Stack direction="row" spacing={1} flexWrap="wrap">
            <Button variant="outlined" startIcon={<DownloadIcon />} onClick={() => handleDownload('csv')}>
              CSV
            </Button>
            <Button variant="outlined" startIcon={<DownloadIcon />} onClick={() => handleDownload('xlsx')}>
              Excel
            </Button>
            <Button variant="contained" startIcon={<PictureAsPdfIcon />} onClick={() => handleDownload('pdf')}>
              PDF
            </Button>
            <Button variant="outlined" startIcon={<PrintIcon />} onClick={() => window.print()}>
              Print
            </Button>
          </Stack>
        }
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Card sx={{ mb: 2.5 }}>
        <CardContent>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <FormControl fullWidth size="small">
                <InputLabel>Report Type</InputLabel>
                <Select
                  label="Report Type"
                  value={reportType}
                  onChange={(e) => {
                    setReportType(e.target.value);
                    setPage(1);
                  }}
                >
                  {REPORT_TYPES.map((rt) => (
                    <MenuItem key={rt.value} value={rt.value}>
                      {rt.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, sm: 3 }}>
              <FormControl fullWidth size="small">
                <InputLabel>Event</InputLabel>
                <Select
                  label="Event"
                  value={eventId}
                  onChange={(e) => {
                    setEventId(e.target.value);
                    setPage(1);
                  }}
                >
                  <MenuItem value="">All Events</MenuItem>
                  {events.map((ev) => (
                    <MenuItem key={ev._id} value={ev._id}>
                      {ev.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, sm: 3 }}>
              <TextField
                size="small"
                fullWidth
                label="Search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 2 }}>
              <FormControl fullWidth size="small">
                <InputLabel>Sort</InputLabel>
                <Select label="Sort" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)}>
                  <MenuItem value="desc">Newest First</MenuItem>
                  <MenuItem value="asc">Oldest First</MenuItem>
                </Select>
              </FormControl>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      <Card>
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                {report.columns.map((col) => (
                  <TableCell key={col.key} sx={{ fontWeight: 700 }}>
                    {col.label}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {report.items.map((row, idx) => (
                <TableRow key={row.id || idx} hover>
                  {report.columns.map((col) => (
                    <TableCell key={col.key}>{row[col.key] ?? '-'}</TableCell>
                  ))}
                </TableRow>
              ))}
              {report.items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={Math.max(1, report.columns.length)} align="center" sx={{ py: 4 }}>
                    No records match this report filter.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Box>
        <Stack alignItems="center" sx={{ py: 2 }}>
          <Pagination
            count={report.pagination?.totalPages || 1}
            page={page}
            onChange={(_e, val) => setPage(val)}
          />
        </Stack>
      </Card>
    </Box>
  );
}
