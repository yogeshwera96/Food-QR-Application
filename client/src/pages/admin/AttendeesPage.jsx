import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  Grid2 as Grid,
  IconButton,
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
  Tooltip,
  Typography,
} from '@mui/material';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import EditIcon from '@mui/icons-material/Edit';
import SendIcon from '@mui/icons-material/Send';
import QrCode2Icon from '@mui/icons-material/QrCode2';
import EmailIcon from '@mui/icons-material/Email';
import SmsIcon from '@mui/icons-material/Sms';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import ClearIcon from '@mui/icons-material/Clear';
import DeleteIcon from '@mui/icons-material/Delete';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import { api, getErrorMessage } from '../../api/client.js';
import { PageHeader } from '../../components/common/PageHeader.jsx';
import { ConfirmDialog } from '../../components/common/ConfirmDialog.jsx';

export function AttendeesPage() {
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [search, setSearch] = useState('');
  const [mealStatus, setMealStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [attendeesData, setAttendeesData] = useState({ items: [], pagination: { totalPages: 1 } });
  const [selectedIds, setSelectedIds] = useState([]);
  const [sendingBulk, setSendingBulk] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [warning, setWarning] = useState('');

  // Add / Edit attendee dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    eventId: '',
    name: '',
    email: '',
    phone: '',
    attendeeCode: '',
    lunchEligible: true,
    dinnerEligible: true,
    whatsappOptIn: false,
    isActive: true,
  });

  // Bulk upload dialog
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkEventId, setBulkEventId] = useState('');
  const [bulkFile, setBulkFile] = useState(null);
  const [bulkPreview, setBulkPreview] = useState(null);
  const [bulkLoading, setBulkLoading] = useState(false);

  // QR preview dialog
  const [qrPreview, setQrPreview] = useState(null);

  const loadEvents = useCallback(async () => {
    const res = await api.get('/events');
    const list = res.data.data.events || [];
    setEvents(list);
    if (list.length && !bulkEventId) setBulkEventId(list[0]._id);
  }, [bulkEventId]);

  const loadAttendees = useCallback(async () => {
    try {
      const res = await api.get('/attendees', {
        params: {
          ...(selectedEventId ? { eventId: selectedEventId } : {}),
          ...(search ? { search } : {}),
          mealStatus,
          page,
          limit: 20,
        },
      });
      setAttendeesData(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load attendees'));
    }
  }, [selectedEventId, search, mealStatus, page]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    loadAttendees();
  }, [loadAttendees]);

  const openAdd = () => {
    setEditing(null);
    setForm({
      eventId: selectedEventId || events[0]?._id || '',
      name: '',
      email: '',
      phone: '',
      attendeeCode: '',
      lunchEligible: true,
      dinnerEligible: true,
      whatsappOptIn: false,
      isActive: true,
    });
    setDialogOpen(true);
  };

  const openEdit = (att) => {
    setEditing(att);
    setForm({
      eventId: att.eventId?._id || att.eventId,
      name: att.name,
      email: att.email,
      phone: att.phone,
      attendeeCode: att.attendeeCode,
      lunchEligible: att.lunchEligible,
      dinnerEligible: att.dinnerEligible,
      whatsappOptIn: Boolean(att.whatsappOptIn),
      isActive: att.isActive,
    });
    setDialogOpen(true);
  };

  const handleSaveAttendee = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      if (editing) {
        await api.patch(`/attendees/${editing._id}`, {
          name: form.name,
          email: form.email,
          phone: form.phone,
          lunchEligible: form.lunchEligible,
          dinnerEligible: form.dinnerEligible,
          whatsappOptIn: form.whatsappOptIn,
          isActive: form.isActive,
        });
        setNotice('Attendee updated.');
      } else {
        await api.post(`/attendees/event/${form.eventId}`, {
          name: form.name,
          email: form.email,
          phone: form.phone,
          ...(form.attendeeCode ? { attendeeCode: form.attendeeCode } : {}),
          lunchEligible: form.lunchEligible,
          dinnerEligible: form.dinnerEligible,
          whatsappOptIn: form.whatsappOptIn,
        });
        setNotice(
          form.whatsappOptIn
            ? 'Attendee registered, QR generated, and Email/WhatsApp queued.'
            : 'Attendee registered, QR generated, and Email/SMS queued.'
        );
      }
      setDialogOpen(false);
      await loadAttendees();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to save attendee'));
    }
  };

  const handleValidateBulk = async () => {
    if (!bulkFile || !bulkEventId) return;
    setBulkLoading(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', bulkFile);
      const res = await api.post(`/attendees/event/${bulkEventId}/validate-upload`, fd);
      setBulkPreview(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to validate spreadsheet'));
    } finally {
      setBulkLoading(false);
    }
  };

  const handleCommitBulk = async () => {
    if (!bulkFile || !bulkEventId) return;
    setBulkLoading(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', bulkFile);
      const res = await api.post(`/attendees/event/${bulkEventId}/bulk-import`, fd);
      const d = res.data.data;
      setNotice(`Imported ${d.importedCount} attendees (${d.duplicateCount} duplicates, ${d.invalidCount} invalid skipped).`);
      setBulkOpen(false);
      setBulkPreview(null);
      setBulkFile(null);
      await loadAttendees();
    } catch (err) {
      setError(getErrorMessage(err, 'Bulk import failed'));
    } finally {
      setBulkLoading(false);
    }
  };

  const handleResend = async (attendeeId, channels = ['email', 'whatsapp']) => {
    setError('');
    setNotice('');
    setWarning('');
    try {
      const res = await api.post(`/notifications/attendee/${attendeeId}/resend`, {
        channels,
      });
      const d = res.data.data;
      if (d.errors?.length) {
        setError(`Delivery error: ${d.errors.join(' | ')}`);
      } else {
        setNotice(
          `Queued ${d.queuedCount} notification(s) via ${channels.join(' & ').toUpperCase()} (sent immediately: ${d.sentCount}).`
        );
      }
      if (channels.includes('sms') && d.smsProvider === 'mock') {
        setWarning('SMS_PROVIDER is set to "mock" on the server, so SMS messages are only logged in server console (configure twilio, brevo, or webhook in server/.env for real mobile SMS).');
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to resend invitations'));
    }
  };

  const activeItemsOnPage = attendeesData.items;
  const allOnPageSelected =
    activeItemsOnPage.length > 0 && activeItemsOnPage.every((a) => selectedIds.includes(a._id));
  const someOnPageSelected =
    activeItemsOnPage.some((a) => selectedIds.includes(a._id)) && !allOnPageSelected;

  const toggleSelectAllOnPage = (checked) => {
    const pageIds = activeItemsOnPage.map((a) => a._id);
    if (checked) {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    } else {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    }
  };

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkSendQR = async ({ channels, sendToAll = false }) => {
    setSendingBulk(true);
    setError('');
    setNotice('');
    setWarning('');
    try {
      const res = await api.post('/notifications/bulk-resend', {
        attendeeIds: sendToAll ? [] : selectedIds,
        eventId: selectedEventId || '',
        sendToAll,
        channels,
      });
      const d = res.data.data;
      if (d.errors?.length) {
        setError(`Sent ${d.sentCount}, failed ${d.failedCount}: ${d.errors.join(' | ')}`);
      } else {
        setNotice(
          `QR notifications processed for ${d.attendeeCount} attendee(s): ${d.queuedCount} queued${d.sentCount ? `, ${d.sentCount} sent immediately` : ''}.`
        );
      }
      if (d.skipped?.length) {
        setWarning(
          `${d.skipped.length} notification(s) skipped (e.g. missing WhatsApp opt-in or duplicate prevention): ${d.skipped
            .slice(0, 3)
            .map((s) => `${s.name}: ${s.reason}`)
            .join('; ')}`
        );
      } else if (channels.includes('sms') && d.smsProvider === 'mock') {
        setWarning('SMS_PROVIDER is set to "mock" on the server, so real mobile SMS messages are not sent until you configure twilio, brevo, or webhook in server/.env.');
      }
      if (!sendToAll) setSelectedIds([]);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to send bulk QR notifications'));
    } finally {
      setSendingBulk(false);
    }
  };

  const handleViewQR = async (attendeeId) => {
    try {
      const res = await api.get(`/qr/attendee/${attendeeId}`);
      setQrPreview(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load QR pass'));
    }
  };

  const handleDeleteAttendee = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    setNotice('');
    try {
      await api.delete(`/attendees/${deleteTarget._id}`);
      setSelectedIds((prev) => prev.filter((id) => id !== deleteTarget._id));
      setDeleteTarget(null);
      setNotice('Attendee deleted and event capacity updated.');
      await loadAttendees();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to delete attendee'));
    } finally {
      setDeleting(false);
    }
  };

  const handleBulkDelete = async () => {
    if (!selectedIds.length) return;
    setDeleting(true);
    setError('');
    setNotice('');
    try {
      const res = await api.post('/attendees/bulk-delete', { attendeeIds: selectedIds });
      setNotice(`Deleted ${res.data.data.deletedCount} attendee(s).`);
      setSelectedIds([]);
      setBulkDeleteOpen(false);
      await loadAttendees();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to delete selected attendees'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Box>
      <PageHeader
        title="Attendee Management"
        subtitle="Register attendees, validate CSV/Excel bulk uploads, and track meal redemption status"
        actions={
          <Stack direction="row" spacing={1.5}>
            <Button variant="outlined" startIcon={<UploadFileIcon />} onClick={() => setBulkOpen(true)}>
              Bulk Upload (CSV/Excel)
            </Button>
            <Button variant="contained" startIcon={<PersonAddIcon />} onClick={openAdd} disabled={!events.length}>
              Add Attendee
            </Button>
          </Stack>
        }
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {warning && <Alert severity="warning" sx={{ mb: 2 }}>{warning}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }}>{notice}</Alert>}

      <Card sx={{ mb: 2.5 }}>
        <CardContent>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <FormControl fullWidth size="small">
                <InputLabel>Event</InputLabel>
                <Select
                  label="Event"
                  value={selectedEventId}
                  onChange={(e) => {
                    setSelectedEventId(e.target.value);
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
              <TextField
                size="small"
                fullWidth
                label="Search Name, Email, Mobile, or ID"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 4 }}>
              <FormControl fullWidth size="small">
                <InputLabel>Meal Status</InputLabel>
                <Select
                  label="Meal Status"
                  value={mealStatus}
                  onChange={(e) => {
                    setMealStatus(e.target.value);
                    setPage(1);
                  }}
                >
                  <MenuItem value="all">All Attendees</MenuItem>
                  <MenuItem value="lunch_collected">Lunch Collected</MenuItem>
                  <MenuItem value="dinner_collected">Dinner Collected</MenuItem>
                  <MenuItem value="both_collected">Both Collected</MenuItem>
                  <MenuItem value="none_collected">No Meal Collected</MenuItem>
                </Select>
              </FormControl>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      <Card sx={{ mb: 2 }}>
        <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', md: 'center' }}
            spacing={1.5}
          >
            <Typography variant="body2" fontWeight={600}>
              {selectedIds.length > 0
                ? `${selectedIds.length} attendee(s) selected`
                : 'Select attendees below or send to all active attendees'}
            </Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap">
              {selectedIds.length > 0 ? (
                <>
                  <Button
                    size="small"
                    variant="contained"
                    startIcon={<SendIcon />}
                    disabled={sendingBulk}
                    onClick={() => handleBulkSendQR({ channels: ['email', 'whatsapp'] })}
                  >
                    Email & WhatsApp ({selectedIds.length})
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    color="success"
                    startIcon={<WhatsAppIcon />}
                    disabled={sendingBulk}
                    onClick={() => handleBulkSendQR({ channels: ['whatsapp'] })}
                  >
                    WhatsApp Only
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<EmailIcon />}
                    disabled={sendingBulk}
                    onClick={() => handleBulkSendQR({ channels: ['email'] })}
                  >
                    Email Only
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<SmsIcon />}
                    disabled={sendingBulk}
                    onClick={() => handleBulkSendQR({ channels: ['sms'] })}
                  >
                    SMS Only
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    color="error"
                    startIcon={<DeleteIcon />}
                    disabled={sendingBulk || deleting}
                    onClick={() => setBulkDeleteOpen(true)}
                  >
                    Delete ({selectedIds.length})
                  </Button>
                  <Button
                    size="small"
                    color="inherit"
                    startIcon={<ClearIcon />}
                    onClick={() => setSelectedIds([])}
                  >
                    Clear
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    size="small"
                    variant="outlined"
                    color="success"
                    startIcon={<WhatsAppIcon />}
                    disabled={sendingBulk || attendeesData.items.length === 0}
                    onClick={() => handleBulkSendQR({ channels: ['whatsapp'], sendToAll: true })}
                  >
                    WhatsApp All Eligible{selectedEventId ? ' (Event)' : ''}
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<SendIcon />}
                    disabled={sendingBulk || attendeesData.items.length === 0}
                    onClick={() =>
                      handleBulkSendQR({ channels: ['email', 'whatsapp'], sendToAll: true })
                    }
                  >
                    Email & WhatsApp All{selectedEventId ? ' (Event)' : ''}
                  </Button>
                </>
              )}
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox">
                  <Checkbox
                    checked={allOnPageSelected}
                    indeterminate={someOnPageSelected}
                    onChange={(e) => toggleSelectAllOnPage(e.target.checked)}
                    inputProps={{ 'aria-label': 'Select all attendees on page' }}
                  />
                </TableCell>
                <TableCell>ID</TableCell>
                <TableCell>Attendee</TableCell>
                <TableCell>Event</TableCell>
                <TableCell>Lunch</TableCell>
                <TableCell>Dinner</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {attendeesData.items.map((att) => (
                <TableRow key={att._id} hover selected={selectedIds.includes(att._id)}>
                  <TableCell padding="checkbox">
                    <Checkbox
                      checked={selectedIds.includes(att._id)}
                      onChange={() => toggleSelectOne(att._id)}
                      inputProps={{ 'aria-label': `Select ${att.name}` }}
                    />
                  </TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>{att.attendeeCode}</TableCell>
                  <TableCell>
                    <Typography variant="body2" fontWeight={600}>
                      {att.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" display="block">
                      {att.email} • {att.phone}
                    </Typography>
                    {att.whatsappOptIn && (
                      <Chip
                        size="small"
                        icon={<WhatsAppIcon />}
                        label="WA Opt-In"
                        color="success"
                        variant="outlined"
                        sx={{ mt: 0.5, height: 20, fontSize: 11 }}
                      />
                    )}
                  </TableCell>
                  <TableCell>{att.eventId?.name || '-'}</TableCell>
                  <TableCell>
                    {!att.lunchEligible ? (
                      <Chip size="small" label="Ineligible" />
                    ) : att.lunchCollectedAt ? (
                      <Chip size="small" label="Collected" color="success" />
                    ) : (
                      <Chip size="small" label="Pending" variant="outlined" color="primary" />
                    )}
                  </TableCell>
                  <TableCell>
                    {!att.dinnerEligible ? (
                      <Chip size="small" label="Ineligible" />
                    ) : att.dinnerCollectedAt ? (
                      <Chip size="small" label="Collected" color="success" />
                    ) : (
                      <Chip size="small" label="Pending" variant="outlined" color="primary" />
                    )}
                  </TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={att.isActive ? 'Active' : 'Inactive'}
                      color={att.isActive ? 'success' : 'default'}
                    />
                  </TableCell>
                  <TableCell align="right">
                    <Tooltip title="Preview QR Pass">
                      <IconButton size="small" onClick={() => handleViewQR(att._id)}>
                        <QrCode2Icon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Resend Email QR">
                      <IconButton size="small" onClick={() => handleResend(att._id, ['email'])}>
                        <EmailIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip
                      title={
                        att.whatsappOptIn
                          ? 'Send / Resend WhatsApp QR Invitation'
                          : 'WhatsApp Opt-In disabled for attendee'
                      }
                    >
                      <span>
                        <IconButton
                          size="small"
                          color="success"
                          disabled={!att.whatsappOptIn}
                          onClick={() => handleResend(att._id, ['whatsapp'])}
                        >
                          <WhatsAppIcon fontSize="small" />
                        </IconButton>
                      </span>
                    </Tooltip>
                    <Tooltip title="Edit / Deactivate">
                      <IconButton size="small" onClick={() => openEdit(att)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Delete Attendee">
                      <IconButton size="small" color="error" onClick={() => setDeleteTarget(att)}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}
              {attendeesData.items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 4 }}>
                    No attendees found.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Box>
        <Stack alignItems="center" sx={{ py: 2 }}>
          <Pagination
            count={attendeesData.pagination?.totalPages || 1}
            page={page}
            onChange={(_e, val) => setPage(val)}
          />
        </Stack>
      </Card>

      {/* Add / Edit Attendee Modal */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <Box component="form" onSubmit={handleSaveAttendee}>
          <DialogTitle>{editing ? 'Edit Attendee' : 'Add Attendee'}</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              {!editing && (
                <FormControl fullWidth required>
                  <InputLabel>Event</InputLabel>
                  <Select
                    label="Event"
                    value={form.eventId}
                    onChange={(e) => setForm({ ...form, eventId: e.target.value })}
                  >
                    {events.map((ev) => (
                      <MenuItem key={ev._id} value={ev._id}>
                        {ev.name} ({ev.registeredCount}/{ev.maxAttendees})
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              )}
              <TextField
                label="Full Name"
                required
                fullWidth
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
              <TextField
                label="Email Address"
                type="email"
                required
                fullWidth
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
              <TextField
                label="Mobile Number (e.g. +15551234567)"
                required
                fullWidth
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
              {!editing && (
                <TextField
                  label="Custom Attendee ID (optional — auto-generated if blank)"
                  fullWidth
                  value={form.attendeeCode}
                  onChange={(e) => setForm({ ...form, attendeeCode: e.target.value })}
                />
              )}
              <Stack direction="row" spacing={2}>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={form.lunchEligible}
                      onChange={(e) => setForm({ ...form, lunchEligible: e.target.checked })}
                    />
                  }
                  label="Lunch Eligible"
                />
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={form.dinnerEligible}
                      onChange={(e) => setForm({ ...form, dinnerEligible: e.target.checked })}
                    />
                  }
                  label="Dinner Eligible"
                />
              </Stack>
              <FormControlLabel
                control={
                  <Switch
                    color="success"
                    checked={form.whatsappOptIn}
                    onChange={(e) => setForm({ ...form, whatsappOptIn: e.target.checked })}
                  />
                }
                label="WhatsApp Opt-In Consent (send QR pass via Meta WhatsApp Cloud API)"
              />
              {editing && (
                <FormControlLabel
                  control={
                    <Switch
                      checked={form.isActive}
                      onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                    />
                  }
                  label="Active Attendee"
                />
              )}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button type="submit" variant="contained">
              Save
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      {/* Bulk Upload Modal */}
      <Dialog open={bulkOpen} onClose={() => setBulkOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>Bulk Upload Attendees (CSV or Excel .xlsx)</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            <Typography variant="body2" color="text.secondary">
              Columns supported: <code>name</code>, <code>email</code>, <code>phone</code> (or <code>mobile</code>), optional <code>attendeeId</code>, <code>lunchEligible</code>, <code>dinnerEligible</code>, <code>whatsappOptIn</code>.
            </Typography>
            <FormControl fullWidth size="small">
              <InputLabel>Target Event</InputLabel>
              <Select
                label="Target Event"
                value={bulkEventId}
                onChange={(e) => {
                  setBulkEventId(e.target.value);
                  setBulkPreview(null);
                }}
              >
                {events.map((ev) => (
                  <MenuItem key={ev._id} value={ev._id}>
                    {ev.name} (Remaining slots: {Math.max(0, ev.maxAttendees - ev.registeredCount)})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <Button variant="outlined" component="label">
              {bulkFile ? `Selected: ${bulkFile.name}` : 'Choose .csv or .xlsx File'}
              <input
                type="file"
                hidden
                accept=".csv,.xlsx,.xls"
                onChange={(e) => {
                  setBulkFile(e.target.files?.[0] || null);
                  setBulkPreview(null);
                }}
              />
            </Button>

            <Button
              variant="contained"
              color="secondary"
              disabled={!bulkFile || !bulkEventId || bulkLoading}
              onClick={handleValidateBulk}
            >
              {bulkLoading ? 'Validating...' : 'Validate Records Before Import'}
            </Button>

            {bulkPreview && (
              <Box>
                <Stack direction="row" spacing={1} sx={{ mb: 1.5, flexWrap: 'wrap' }}>
                  <Chip label={`Total: ${bulkPreview.totalRows}`} />
                  <Chip label={`Valid: ${bulkPreview.validCount}`} color="success" />
                  <Chip label={`Duplicates: ${bulkPreview.duplicateCount}`} color="warning" />
                  <Chip label={`Invalid: ${bulkPreview.invalidCount}`} color="error" />
                  <Chip label={`Event Slots Left: ${bulkPreview.remainingCapacity}`} color="info" />
                </Stack>

                {bulkPreview.exceedsCapacity && (
                  <Alert severity="error" sx={{ mb: 1.5 }}>
                    Valid records ({bulkPreview.validCount}) exceed remaining event capacity ({bulkPreview.remainingCapacity}).
                  </Alert>
                )}

                {(bulkPreview.duplicateRows.length > 0 || bulkPreview.invalidRows.length > 0) && (
                  <Box sx={{ maxHeight: 220, overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 2, p: 1.5 }}>
                    <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>
                      Skipped Duplicate & Invalid Rows
                    </Typography>
                    {[...bulkPreview.duplicateRows, ...bulkPreview.invalidRows].map((r, i) => (
                      <Typography key={i} variant="caption" display="block" color="error.main">
                        Row {r.rowNumber}: {r.name || '(no name)'} ({r.email || '-'} / {r.phone || '-'}) — {r.reasons.join(', ')}
                      </Typography>
                    ))}
                  </Box>
                )}
              </Box>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setBulkOpen(false)}>Close</Button>
          <Button
            variant="contained"
            disabled={!bulkPreview || bulkPreview.validCount === 0 || bulkPreview.exceedsCapacity || bulkLoading}
            onClick={handleCommitBulk}
          >
            Import {bulkPreview?.validCount || 0} Valid Attendees
          </Button>
        </DialogActions>
      </Dialog>

      {/* QR Preview Dialog */}
      <Dialog open={Boolean(qrPreview)} onClose={() => setQrPreview(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Attendee QR Pass</DialogTitle>
        <DialogContent sx={{ textAlign: 'center' }}>
          {qrPreview && (
            <Stack alignItems="center" spacing={1.5}>
              <Typography variant="subtitle1" fontWeight={700}>
                {qrPreview.attendee.name} ({qrPreview.attendee.attendeeCode})
              </Typography>
              <img src={qrPreview.qrDataUrl} alt="Attendee QR" style={{ width: 220, height: 220 }} />
              <Typography variant="caption" color="text.secondary">
                Version #{qrPreview.version} • Status: {qrPreview.status.toUpperCase()}
              </Typography>
              <Stack direction="row" spacing={1}>
                <Button size="small" href={qrPreview.passUrl} target="_blank" rel="noreferrer">
                  Open Mobile Pass
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<ContentCopyIcon />}
                  onClick={() => {
                    navigator.clipboard?.writeText(qrPreview.passUrl);
                    setNotice('Mobile pass link copied to clipboard.');
                  }}
                >
                  Copy Link
                </Button>
              </Stack>
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setQrPreview(null)}>Close</Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Attendee"
        message={`Delete "${deleteTarget?.name}" (${deleteTarget?.attendeeCode})? Their QR codes and meal records will be removed and event capacity freed.`}
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteAttendee}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        title="Delete Selected Attendees"
        message={`Permanently delete ${selectedIds.length} selected attendee(s) along with their QR tokens and meal records?`}
        confirmLabel={`Delete ${selectedIds.length} Attendee(s)`}
        loading={deleting}
        onCancel={() => setBulkDeleteOpen(false)}
        onConfirm={handleBulkDelete}
      />
    </Box>
  );
}
