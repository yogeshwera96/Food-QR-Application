import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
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
import AutorenewIcon from '@mui/icons-material/Autorenew';
import QrCode2Icon from '@mui/icons-material/QrCode2';
import DeleteIcon from '@mui/icons-material/Delete';
import { api, getErrorMessage } from '../../api/client.js';
import { PageHeader } from '../../components/common/PageHeader.jsx';
import { ConfirmDialog } from '../../components/common/ConfirmDialog.jsx';

export function QRCodesPage() {
  const [events, setEvents] = useState([]);
  const [eventId, setEventId] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], pagination: { totalPages: 1 } });
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadTokens = useCallback(async () => {
    try {
      const res = await api.get('/qr', {
        params: {
          ...(eventId ? { eventId } : {}),
          ...(status ? { status } : {}),
          page,
          limit: 20,
        },
      });
      setData(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load QR tokens'));
    }
  }, [eventId, status, page]);

  useEffect(() => {
    api.get('/events').then((res) => setEvents(res.data.data.events || []));
  }, []);

  useEffect(() => {
    loadTokens();
  }, [loadTokens]);

  const handleRegenerate = async (attendeeId) => {
    setError('');
    setNotice('');
    try {
      const res = await api.post(`/qr/attendee/${attendeeId}/regenerate`);
      setPreview({
        attendee: res.data.data.attendee,
        qrDataUrl: res.data.data.qrDataUrl,
        passUrl: res.data.data.passUrl,
        version: res.data.data.qrToken.version,
        status: res.data.data.qrToken.status,
      });
      setNotice('Old QR token immediately revoked and a new cryptographic QR token was issued.');
      await loadTokens();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to regenerate QR token'));
    }
  };

  const handlePreview = async (attendeeId) => {
    try {
      const res = await api.get(`/qr/attendee/${attendeeId}`);
      setPreview(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to preview QR'));
    }
  };

  const handleDeleteToken = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    setNotice('');
    try {
      await api.delete(`/qr/${deleteTarget._id}`);
      setDeleteTarget(null);
      setNotice('QR token deleted.');
      await loadTokens();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to delete QR token'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Box>
      <PageHeader
        title="QR Code Management"
        subtitle="Inspect cryptographically issued tokens, revoke compromised codes, and regenerate fresh passes"
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }}>{notice}</Alert>}

      <Card sx={{ mb: 2.5 }}>
        <CardContent>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}>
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
            <Grid size={{ xs: 12, sm: 6 }}>
              <FormControl fullWidth size="small">
                <InputLabel>Token Status</InputLabel>
                <Select
                  label="Token Status"
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setPage(1);
                  }}
                >
                  <MenuItem value="">All Statuses</MenuItem>
                  <MenuItem value="active">Active</MenuItem>
                  <MenuItem value="revoked">Revoked</MenuItem>
                  <MenuItem value="expired">Expired</MenuItem>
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
                <TableCell>Event</TableCell>
                <TableCell>Version</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Expires At</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.items.map((tok) => (
                <TableRow key={tok._id} hover>
                  <TableCell>
                    <Typography variant="body2" fontWeight={700}>
                      {tok.attendeeId?.name || '-'} ({tok.attendeeId?.attendeeCode || '-'})
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Hash: {tok.tokenHash.slice(0, 14)}...
                    </Typography>
                  </TableCell>
                  <TableCell>{tok.eventId?.name || '-'}</TableCell>
                  <TableCell>v{tok.version}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={tok.status.toUpperCase()}
                      color={tok.status === 'active' ? 'success' : tok.status === 'revoked' ? 'error' : 'default'}
                    />
                  </TableCell>
                  <TableCell>{new Date(tok.expiresAt).toLocaleString()}</TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={1} justifyContent="flex-end">
                      {tok.status === 'active' && tok.attendeeId?._id && (
                        <>
                          <Button
                            size="small"
                            startIcon={<QrCode2Icon />}
                            onClick={() => handlePreview(tok.attendeeId._id)}
                          >
                            View
                          </Button>
                          <Button
                            size="small"
                            color="warning"
                            variant="outlined"
                            startIcon={<AutorenewIcon />}
                            onClick={() => handleRegenerate(tok.attendeeId._id)}
                          >
                            Revoke & Regenerate
                          </Button>
                        </>
                      )}
                      <Button
                        size="small"
                        color="error"
                        startIcon={<DeleteIcon />}
                        onClick={() => setDeleteTarget(tok)}
                      >
                        Delete
                      </Button>
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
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

      <Dialog open={Boolean(preview)} onClose={() => setPreview(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Active QR Code (v{preview?.version})</DialogTitle>
        <DialogContent sx={{ textAlign: 'center' }}>
          {preview && (
            <Stack alignItems="center" spacing={1.5}>
              <Typography variant="subtitle1" fontWeight={700}>
                {preview.attendee?.name} ({preview.attendee?.attendeeCode})
              </Typography>
              <img src={preview.qrDataUrl} alt="QR Code" style={{ width: 220, height: 220 }} />
              <Button size="small" href={preview.passUrl} target="_blank" rel="noreferrer">
                Open Attendee Mobile Pass
              </Button>
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPreview(null)}>Close</Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete QR Token"
        message={`Delete QR token v${deleteTarget?.version} for ${deleteTarget?.attendeeId?.name || 'attendee'}?`}
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteToken}
      />
    </Box>
  );
}
