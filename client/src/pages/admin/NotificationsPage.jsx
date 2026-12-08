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
  FormControlLabel,
  Grid2 as Grid,
  InputLabel,
  MenuItem,
  Pagination,
  Select,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import ReplayIcon from '@mui/icons-material/Replay';
import RefreshIcon from '@mui/icons-material/Refresh';
import DeleteIcon from '@mui/icons-material/Delete';
import DeleteSweepIcon from '@mui/icons-material/DeleteSweep';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import SendIcon from '@mui/icons-material/Send';
import VerifiedIcon from '@mui/icons-material/Verified';
import { api, getErrorMessage } from '../../api/client.js';
import { PageHeader } from '../../components/common/PageHeader.jsx';
import { ConfirmDialog } from '../../components/common/ConfirmDialog.jsx';

function statusChipColor(status) {
  if (status === 'read') return 'success';
  if (status === 'delivered') return 'info';
  if (status === 'sent') return 'primary';
  if (status === 'failed') return 'error';
  return 'warning';
}

export function NotificationsPage() {
  const [events, setEvents] = useState([]);
  const [eventId, setEventId] = useState('');
  const [channel, setChannel] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({
    items: [],
    summary: [],
    whatsappStats: {
      total: 0,
      pending: 0,
      processing: 0,
      sent: 0,
      delivered: 0,
      read: 0,
      failed: 0,
    },
    whatsappConfig: null,
    pagination: { totalPages: 1 },
  });
  const [metaTemplates, setMetaTemplates] = useState(null);
  const [checkingTemplates, setCheckingTemplates] = useState(false);

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [clearFailedOpen, setClearFailedOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Send Test WhatsApp Dialog
  const [testOpen, setTestOpen] = useState(false);
  const [testForm, setTestForm] = useState({
    to: '',
    templateName: 'hello_world',
    languageCode: 'en_US',
  });
  const [sendingTest, setSendingTest] = useState(false);

  // Bulk Send Invitations Dialog
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkForm, setBulkForm] = useState({
    eventId: '',
    channelMode: 'whatsapp',
    preventDuplicates: true,
  });
  const [sendingBulk, setSendingBulk] = useState(false);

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
    api.get('/events').then((res) => {
      const list = res.data.data.events || [];
      setEvents(list);
      if (list.length) {
        setBulkForm((prev) => (prev.eventId ? prev : { ...prev, eventId: list[0]._id }));
      }
    });
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleCheckMetaTemplates = async () => {
    setCheckingTemplates(true);
    setError('');
    try {
      const res = await api.get('/notifications/whatsapp/config', {
        params: { checkTemplates: 'true', ...(eventId ? { eventId } : {}) },
      });
      setMetaTemplates(res.data.data.metaTemplates || null);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to inspect Meta WhatsApp templates'));
    } finally {
      setCheckingTemplates(false);
    }
  };

  const handleSendTestWhatsApp = async (e) => {
    e.preventDefault();
    setSendingTest(true);
    setError('');
    setNotice('');
    try {
      const res = await api.post('/notifications/whatsapp/test', {
        to: testForm.to,
        templateName: testForm.templateName,
        languageCode: testForm.languageCode,
      });
      setNotice(
        `${res.data.data.message} (ID: ${res.data.data.notification?.providerMessageId || 'recorded'})`
      );
      setTestOpen(false);
      await loadNotifications();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to send test WhatsApp message'));
    } finally {
      setSendingTest(false);
    }
  };

  const handleBulkSendInvitations = async (e) => {
    e.preventDefault();
    setSendingBulk(true);
    setError('');
    setNotice('');
    try {
      const channels =
        bulkForm.channelMode === 'both'
          ? ['email', 'whatsapp']
          : [bulkForm.channelMode];

      const res = await api.post('/notifications/bulk-resend', {
        eventId: bulkForm.eventId || eventId || '',
        sendToAll: true,
        channels,
        preventDuplicates: bulkForm.preventDuplicates,
        isResend: !bulkForm.preventDuplicates,
      });
      const d = res.data.data;
      if (d.errors?.length) {
        setError(`Sent ${d.sentCount}, failed ${d.failedCount}: ${d.errors.join(' | ')}`);
      } else {
        setNotice(
          `Processed ${d.attendeeCount} active attendee(s): ${d.queuedCount} queued, ${d.sentCount} sent immediately${d.skipped?.length ? `, ${d.skipped.length} skipped (opt-in / duplicate guard)` : ''}.`
        );
      }
      setBulkOpen(false);
      await loadNotifications();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to trigger bulk invitation send'));
    } finally {
      setSendingBulk(false);
    }
  };

  const handleResendFailedWhatsApp = async () => {
    setError('');
    setNotice('');
    try {
      const res = await api.post('/notifications/whatsapp/resend-failed', {
        eventId: eventId || '',
      });
      const d = res.data.data;
      if (d.errors?.length) {
        setError(`Resend failed WhatsApp error(s): ${d.errors.join(' | ')}`);
      } else {
        setNotice(
          `Re-queued ${d.requeuedCount} failed WhatsApp notification(s) (${d.skippedCount} skipped).`
        );
      }
      await loadNotifications();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to resend failed WhatsApp notifications'));
    }
  };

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

  const handleDeleteNotification = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      await api.delete(`/notifications/${deleteTarget._id}`);
      setDeleteTarget(null);
      setNotice('Notification record deleted.');
      await loadNotifications();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to delete notification'));
    } finally {
      setDeleting(false);
    }
  };

  const handleClearFailed = async () => {
    setDeleting(true);
    setError('');
    try {
      const res = await api.delete('/notifications', {
        params: {
          ...(eventId ? { eventId } : {}),
          status: 'failed',
        },
      });
      setClearFailedOpen(false);
      setNotice(`Cleared ${res.data.data.deletedCount} failed notification log(s).`);
      await loadNotifications();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to clear failed notifications'));
    } finally {
      setDeleting(false);
    }
  };

  const waStats = data.whatsappStats || {
    total: 0,
    pending: 0,
    processing: 0,
    sent: 0,
    delivered: 0,
    read: 0,
    failed: 0,
  };
  const waCfg = data.whatsappConfig;

  return (
    <Box>
      <PageHeader
        title="Notification & WhatsApp Tracking"
        subtitle="Monitor Meta WhatsApp Cloud API delivery webhooks, Email & SMS queues, and bulk QR invitations"
        actions={
          <Stack direction="row" spacing={1} flexWrap="wrap">
            <Button
              variant="contained"
              color="success"
              startIcon={<WhatsAppIcon />}
              onClick={() => {
                setTestForm((prev) => ({
                  ...prev,
                  templateName: waCfg?.testTemplateName || 'hello_world',
                  languageCode: waCfg?.testTemplateLanguage || 'en_US',
                }));
                setTestOpen(true);
              }}
            >
              Test WhatsApp
            </Button>
            <Button
              variant="contained"
              startIcon={<SendIcon />}
              onClick={() => setBulkOpen(true)}
            >
              Bulk Send Invitations
            </Button>
            <Button
              variant="outlined"
              color="warning"
              startIcon={<ReplayIcon />}
              onClick={handleResendFailedWhatsApp}
              disabled={waStats.failed === 0}
            >
              Resend Failed WA ({waStats.failed})
            </Button>
            <Button
              variant="outlined"
              color="error"
              startIcon={<DeleteSweepIcon />}
              onClick={() => setClearFailedOpen(true)}
            >
              Clear Failed
            </Button>
            <Button variant="outlined" startIcon={<RefreshIcon />} onClick={loadNotifications}>
              Refresh
            </Button>
          </Stack>
        }
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }}>{notice}</Alert>}

      {/* Meta WhatsApp Cloud API Section */}
      <Card sx={{ mb: 2.5, borderLeft: '4px solid #16a34a' }}>
        <CardContent>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', md: 'center' }}
            spacing={1.5}
            sx={{ mb: 2 }}
          >
            <Box>
              <Typography variant="h6" fontWeight={700} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <WhatsAppIcon color="success" /> Meta WhatsApp Cloud API Status
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Graph API {waCfg?.apiVersion || 'v22.0'} • Utility Template:{' '}
                <strong>{waCfg?.templateName || 'Not Configured'}</strong> ({waCfg?.templateLanguage || 'en'})
              </Typography>
            </Box>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
              <Chip
                size="small"
                color={waCfg?.configured ? 'success' : 'error'}
                label={waCfg?.configured ? 'Cloud API Configured' : 'Credentials Missing'}
              />
              <Chip
                size="small"
                color={waCfg?.templateConfigured ? 'success' : 'warning'}
                label={waCfg?.templateConfigured ? 'Template Set' : 'No Invitation Template'}
              />
              <Chip
                size="small"
                color={waCfg?.appSecretConfigured ? 'success' : 'warning'}
                label={waCfg?.appSecretConfigured ? 'Webhook HMAC Ready' : 'App Secret Missing'}
              />
              <Button
                size="small"
                variant="outlined"
                startIcon={<VerifiedIcon />}
                disabled={checkingTemplates}
                onClick={handleCheckMetaTemplates}
              >
                {checkingTemplates ? 'Checking...' : 'Check Meta Templates'}
              </Button>
            </Stack>
          </Stack>

          {waCfg && (!waCfg.configured || !waCfg.templateConfigured) && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {!waCfg.configured
                ? 'Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in server environment variables to send real WhatsApp messages. '
                : ''}
              {!waCfg.templateConfigured
                ? 'Set WHATSAPP_TEMPLATE_NAME to your Meta-approved Utility template (you can still send the hello_world test message via "Test WhatsApp").'
                : ''}
            </Alert>
          )}

          {metaTemplates && (
            <Alert severity={metaTemplates.available ? 'info' : 'error'} sx={{ mb: 2 }}>
              {metaTemplates.available ? (
                <>
                  <strong>Meta WABA Templates ({metaTemplates.templates.length}):</strong>{' '}
                  {metaTemplates.templates
                    .map((t) => `${t.name} [${t.language}: ${t.status}]`)
                    .join(' • ') || 'None found'}
                </>
              ) : (
                <>Template check failed: {metaTemplates.reason}</>
              )}
            </Alert>
          )}

          <Grid container spacing={1.5}>
            {[
              { label: 'Total WhatsApp', value: waStats.total, color: 'text.primary' },
              { label: 'Pending / Queued', value: waStats.pending + waStats.processing, color: 'warning.main' },
              { label: 'Sent (API Accepted)', value: waStats.sent, color: 'primary.main' },
              { label: 'Delivered (Webhook)', value: waStats.delivered, color: 'info.main' },
              { label: 'Read (Webhook)', value: waStats.read, color: 'success.main' },
              { label: 'Failed', value: waStats.failed, color: 'error.main' },
            ].map((item) => (
              <Grid key={item.label} size={{ xs: 6, sm: 4, md: 2 }}>
                <Box sx={{ p: 1.5, border: '1px solid #e2e8f0', borderRadius: 2, bgcolor: '#f8fafc' }}>
                  <Typography variant="caption" color="text.secondary">
                    {item.label}
                  </Typography>
                  <Typography variant="h5" fontWeight={700} color={item.color}>
                    {item.value}
                  </Typography>
                </Box>
              </Grid>
            ))}
          </Grid>
        </CardContent>
      </Card>

      <Stack direction="row" spacing={1} sx={{ mb: 2, flexWrap: 'wrap' }}>
        {data.summary.map((s) => (
          <Chip
            key={`${s._id.channel}-${s._id.status}`}
            label={`${s._id.channel.toUpperCase()} ${s._id.status.toUpperCase()}: ${s.count}`}
            color={statusChipColor(s._id.status)}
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
                  <MenuItem value="whatsapp">WhatsApp</MenuItem>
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
                  <MenuItem value="delivered">Delivered</MenuItem>
                  <MenuItem value="read">Read</MenuItem>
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
                <TableCell>Attendee / Type</TableCell>
                <TableCell>Channel</TableCell>
                <TableCell>Recipient</TableCell>
                <TableCell>Template</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Attempts</TableCell>
                <TableCell>Delivery Timestamps / Error</TableCell>
                <TableCell align="right">Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.items.map((n) => (
                <TableRow key={n._id} hover>
                  <TableCell>
                    {n.attendeeId ? (
                      <>
                        {n.attendeeId.name} ({n.attendeeId.attendeeCode})
                      </>
                    ) : (
                      <Chip size="small" label={n.messageType === 'test' ? 'Test Message' : 'System'} />
                    )}
                  </TableCell>
                  <TableCell sx={{ textTransform: 'uppercase', fontWeight: 700 }}>{n.channel}</TableCell>
                  <TableCell>{n.recipientNumber || n.recipient}</TableCell>
                  <TableCell>{n.templateName || '-'}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={n.status.toUpperCase()}
                      color={statusChipColor(n.status)}
                    />
                  </TableCell>
                  <TableCell>
                    {n.attempts} / {n.maxAttempts}
                  </TableCell>
                  <TableCell>
                    {n.errorMessage || n.lastError ? (
                      <Typography variant="caption" color="error.main">
                        {n.errorMessage || n.lastError}
                      </Typography>
                    ) : (
                      <Typography variant="caption" color="text.secondary">
                        {n.readAt
                          ? `Read: ${new Date(n.readAt).toLocaleString()}`
                          : n.deliveredAt
                            ? `Delivered: ${new Date(n.deliveredAt).toLocaleString()}`
                            : n.sentAt
                              ? `Sent: ${new Date(n.sentAt).toLocaleString()}`
                              : 'Queued'}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={1} justifyContent="flex-end">
                      {n.attendeeId && ['failed', 'sent', 'delivered', 'read'].includes(n.status) && (
                        <Button size="small" startIcon={<ReplayIcon />} onClick={() => handleRetry(n._id)}>
                          Resend
                        </Button>
                      )}
                      <Button
                        size="small"
                        color="error"
                        startIcon={<DeleteIcon />}
                        onClick={() => setDeleteTarget(n)}
                      >
                        Delete
                      </Button>
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
              {data.items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 4 }}>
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

      {/* Send Test WhatsApp Message Dialog */}
      <Dialog open={testOpen} onClose={() => setTestOpen(false)} maxWidth="sm" fullWidth>
        <Box component="form" onSubmit={handleSendTestWhatsApp}>
          <DialogTitle>Send Test WhatsApp Message</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              <Alert severity="info">
                Use Meta&apos;s verified test recipient number and approved <code>hello_world</code> template (<code>en_US</code>) before testing custom Utility QR templates.
              </Alert>
              <TextField
                label="Recipient Mobile Number (with 91 or 10 digits)"
                required
                fullWidth
                placeholder="e.g. 919876543210 or 9876543210"
                value={testForm.to}
                onChange={(e) => setTestForm({ ...testForm, to: e.target.value })}
              />
              <TextField
                label="Approved Template Name"
                required
                fullWidth
                value={testForm.templateName}
                onChange={(e) => setTestForm({ ...testForm, templateName: e.target.value })}
              />
              <TextField
                label="Template Language Code"
                required
                fullWidth
                value={testForm.languageCode}
                onChange={(e) => setTestForm({ ...testForm, languageCode: e.target.value })}
              />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setTestOpen(false)}>Cancel</Button>
            <Button type="submit" variant="contained" color="success" disabled={sendingTest}>
              {sendingTest ? 'Sending...' : 'Send Test Message'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      {/* Bulk Send Invitations Dialog */}
      <Dialog open={bulkOpen} onClose={() => setBulkOpen(false)} maxWidth="sm" fullWidth>
        <Box component="form" onSubmit={handleBulkSendInvitations}>
          <DialogTitle>Bulk Send Event Invitations</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              <FormControl fullWidth size="small">
                <InputLabel>Event</InputLabel>
                <Select
                  label="Event"
                  value={bulkForm.eventId}
                  onChange={(e) => setBulkForm({ ...bulkForm, eventId: e.target.value })}
                >
                  <MenuItem value="">All Events</MenuItem>
                  {events.map((ev) => (
                    <MenuItem key={ev._id} value={ev._id}>
                      {ev.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl fullWidth size="small">
                <InputLabel>Delivery Channel</InputLabel>
                <Select
                  label="Delivery Channel"
                  value={bulkForm.channelMode}
                  onChange={(e) => setBulkForm({ ...bulkForm, channelMode: e.target.value })}
                >
                  <MenuItem value="whatsapp">WhatsApp Only (Opted-In Attendees)</MenuItem>
                  <MenuItem value="email">Email Only</MenuItem>
                  <MenuItem value="both">Both Email & WhatsApp</MenuItem>
                </Select>
              </FormControl>
              <FormControlLabel
                control={
                  <Switch
                    checked={bulkForm.preventDuplicates}
                    onChange={(e) => setBulkForm({ ...bulkForm, preventDuplicates: e.target.checked })}
                  />
                }
                label="Prevent duplicate notifications (skip attendees already sent/delivered for active QR)"
              />
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setBulkOpen(false)}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={sendingBulk}>
              {sendingBulk ? 'Queuing...' : 'Send Bulk Invitations'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Notification Log"
        message={`Delete ${deleteTarget?.channel?.toUpperCase()} log for ${deleteTarget?.recipientNumber || deleteTarget?.recipient}?`}
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteNotification}
      />

      <ConfirmDialog
        open={clearFailedOpen}
        title="Clear Failed Notifications"
        message="Delete all failed notification records matching the current event filter?"
        confirmLabel="Clear Failed"
        loading={deleting}
        onCancel={() => setClearFailedOpen(false)}
        onConfirm={handleClearFailed}
      />
    </Box>
  );
}
