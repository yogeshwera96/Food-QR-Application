import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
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
  Typography,
} from '@mui/material';
import ReplayIcon from '@mui/icons-material/Replay';
import RefreshIcon from '@mui/icons-material/Refresh';
import { api, getErrorMessage } from '../../api/client.js';
import { PageHeader } from '../../components/common/PageHeader.jsx';

export function NotificationsPage() {
  const [events, setEvents] = useState([]);
  const [eventId, setEventId] = useState('');
  const [channel, setChannel] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], summary: [], pagination: { totalPages: 1 } });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadNotifications = useCallback(async () => {
    try {
      const res = await api.get('/notifications', {
        params: {
          ...(eventId ? { eventId } : {}),
          ...(channel ? { channel } : {}),
          ...(status ? { status } : {}),
          page,
          limit: 25,
        },
      });
      setData(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load notification queue'));
    }
  }, [eventId, channel, status, page]);

  useEffect(() => {
    api.get('/events').then((res) => setEvents(res.data.data.events || []));
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleRetry = async (id) => {
    setError('');
    setNotice('');
    try {
      await api.post(`/notifications/${id}/retry`);
      setNotice('Notification re-queued for background delivery.');
      await loadNotifications();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to retry notification'));
    }
  };

  return (
    <Box>
      <PageHeader
        title="Notification Tracking"
        subtitle="Monitor background Email & SMS delivery queue, retries, and resend failed messages"
        actions={
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={loadNotifications}>
            Refresh
          </Button>
        }
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }}>{notice}</Alert>}

      <Stack direction="row" spacing={1} sx={{ mb: 2, flexWrap: 'wrap' }}>
        {data.summary.map((s) => (
          <Chip
            key={`${s._id.channel}-${s._id.status}`}
            label={`${s._id.channel.toUpperCase()} ${s._id.status}: ${s.count}`}
            color={s._id.status === 'sent' ? 'success' : s._id.status === 'failed' ? 'error' : 'warning'}
            variant="outlined"
          />
        ))}
      </Stack>

      <Card sx={{ mb: 2.5 }}>
        <CardContent>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 4 }}>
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
            <Grid size={{ xs: 12, sm: 4 }}>
              <FormControl fullWidth size="small">
                <InputLabel>Channel</InputLabel>
                <Select
                  label="Channel"
                  value={channel}
                  onChange={(e) => {
                    setChannel(e.target.value);
                    setPage(1);
                  }}
                >
                  <MenuItem value="">All Channels</MenuItem>
                  <MenuItem value="email">Email</MenuItem>
                  <MenuItem value="sms">SMS</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <FormControl fullWidth size="small">
                <InputLabel>Status</InputLabel>
                <Select
                  label="Status"
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setPage(1);
                  }}
                >
                  <MenuItem value="">All Statuses</MenuItem>
                  <MenuItem value="pending">Pending</MenuItem>
                  <MenuItem value="processing">Processing</MenuItem>
                  <MenuItem value="sent">Sent</MenuItem>
                  <MenuItem value="failed">Failed</MenuItem>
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
                <TableCell>Attendee</TableCell>
                <TableCell>Channel</TableCell>
                <TableCell>Recipient</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Attempts</TableCell>
                <TableCell>Error / Timestamp</TableCell>
                <TableCell align="right">Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.items.map((n) => (
                <TableRow key={n._id} hover>
                  <TableCell>
                    {n.attendeeId?.name || '-'} ({n.attendeeId?.attendeeCode || '-'})
                  </TableCell>
                  <TableCell sx={{ textTransform: 'uppercase', fontWeight: 700 }}>{n.channel}</TableCell>
                  <TableCell>{n.recipient}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={n.status.toUpperCase()}
                      color={n.status === 'sent' ? 'success' : n.status === 'failed' ? 'error' : 'warning'}
                    />
                  </TableCell>
                  <TableCell>
                    {n.attempts} / {n.maxAttempts}
                  </TableCell>
                  <TableCell>
                    {n.lastError ? (
                      <Typography variant="caption" color="error.main">
                        {n.lastError}
                      </Typography>
                    ) : n.sentAt ? (
                      new Date(n.sentAt).toLocaleString()
                    ) : (
                      'Queued'
                    )}
                  </TableCell>
                  <TableCell align="right">
                    {(n.status === 'failed' || n.status === 'sent') && (
                      <Button size="small" startIcon={<ReplayIcon />} onClick={() => handleRetry(n._id)}>
                        Resend
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {data.items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                    No notifications found.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Box>
        <Stack alignItems="center" sx={{ py: 2 }}>
          <Pagination
            count={data.pagination?.totalPages || 1}
            page={page}
            onChange={(_e, val) => setPage(val)}
          />
        </Stack>
      </Card>
    </Box>
  );
}
