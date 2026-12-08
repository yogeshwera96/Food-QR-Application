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
  FormControlLabel,
  Grid2 as Grid,
  LinearProgress,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import { api, getErrorMessage } from '../../api/client.js';
import { PageHeader } from '../../components/common/PageHeader.jsx';
import { ConfirmDialog } from '../../components/common/ConfirmDialog.jsx';

function toLocalDateTimeInput(dateValue) {
  const d = new Date(dateValue);
  const offsetMs = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offsetMs).toISOString().slice(0, 16);
}

function buildInitialForm() {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  return {
    name: '',
    date: dateStr,
    venue: '',
    description: '',
    maxAttendees: 500,
    distributionEnabled: true,
    isActive: true,
    lunchEnabled: true,
    lunchStart: `${dateStr}T12:00`,
    lunchEnd: `${dateStr}T15:00`,
    dinnerEnabled: true,
    dinnerStart: `${dateStr}T19:00`,
    dinnerEnd: `${dateStr}T22:00`,
  };
}

export function EventsPage() {
  const [events, setEvents] = useState([]);
  const [error, setError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(buildInitialForm);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadEvents = useCallback(async () => {
    try {
      const res = await api.get('/events');
      setEvents(res.data.data.events || []);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load events'));
    }
  }, []);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const openCreate = () => {
    setEditingId(null);
    setForm(buildInitialForm());
    setDialogOpen(true);
  };

  const openEdit = (ev) => {
    setEditingId(ev._id);
    setForm({
      name: ev.name,
      date: new Date(ev.date).toISOString().slice(0, 10),
      venue: ev.venue,
      description: ev.description || '',
      maxAttendees: ev.maxAttendees,
      distributionEnabled: ev.distributionEnabled,
      isActive: ev.isActive,
      lunchEnabled: ev.lunch?.enabled ?? true,
      lunchStart: toLocalDateTimeInput(ev.lunch.startTime),
      lunchEnd: toLocalDateTimeInput(ev.lunch.endTime),
      dinnerEnabled: ev.dinner?.enabled ?? true,
      dinnerStart: toLocalDateTimeInput(ev.dinner.startTime),
      dinnerEnd: toLocalDateTimeInput(ev.dinner.endTime),
    });
    setDialogOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    const payload = {
      name: form.name,
      date: new Date(form.date).toISOString(),
      venue: form.venue,
      description: form.description,
      maxAttendees: Number(form.maxAttendees),
      distributionEnabled: form.distributionEnabled,
      isActive: form.isActive,
      lunch: {
        enabled: form.lunchEnabled,
        startTime: new Date(form.lunchStart).toISOString(),
        endTime: new Date(form.lunchEnd).toISOString(),
      },
      dinner: {
        enabled: form.dinnerEnabled,
        startTime: new Date(form.dinnerStart).toISOString(),
        endTime: new Date(form.dinnerEnd).toISOString(),
      },
    };
    try {
      if (editingId) {
        await api.patch(`/events/${editingId}`, payload);
      } else {
        await api.post('/events', payload);
      }
      setDialogOpen(false);
      await loadEvents();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to save event'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleDistribution = async (ev) => {
    try {
      await api.patch(`/events/${ev._id}/distribution`, {
        distributionEnabled: !ev.distributionEnabled,
      });
      await loadEvents();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to toggle distribution'));
    }
  };

  const handleDeleteEvent = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      await api.delete(`/events/${deleteTarget._id}`);
      setDeleteTarget(null);
      await loadEvents();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to delete event'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Box>
      <PageHeader
        title="Event Management"
        subtitle="Create conferences, configure capacity limits, meal distribution windows, and live controls"
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
            Create Event
          </Button>
        }
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Grid container spacing={2.5}>
        {events.map((ev) => {
          const capacityPct = Math.min(100, Math.round((ev.registeredCount / ev.maxAttendees) * 100));
          return (
            <Grid size={{ xs: 12, md: 6 }} key={ev._id}>
              <Card>
                <CardContent>
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                    <Box>
                      <Typography variant="h6" fontWeight={700}>
                        {ev.name}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {new Date(ev.date).toLocaleDateString()} • {ev.venue}
                      </Typography>
                    </Box>
                    <Stack direction="row" spacing={1}>
                      <Chip
                        size="small"
                        label={ev.isActive ? 'Active' : 'Inactive'}
                        color={ev.isActive ? 'success' : 'default'}
                      />
                      <Button size="small" startIcon={<EditIcon />} onClick={() => openEdit(ev)}>
                        Edit
                      </Button>
                      <Button
                        size="small"
                        color="error"
                        startIcon={<DeleteIcon />}
                        onClick={() => setDeleteTarget(ev)}
                      >
                        Delete
                      </Button>
                    </Stack>
                  </Stack>

                  {ev.description && (
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                      {ev.description}
                    </Typography>
                  )}

                  <Box sx={{ mt: 2 }}>
                    <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                      <Typography variant="caption" fontWeight={600}>
                        Capacity: {ev.registeredCount} / {ev.maxAttendees}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {capacityPct}%
                      </Typography>
                    </Stack>
                    <LinearProgress variant="determinate" value={capacityPct} sx={{ height: 8, borderRadius: 4 }} />
                  </Box>

                  <Grid container spacing={1.5} sx={{ mt: 2 }}>
                    <Grid size={6}>
                      <Box sx={{ p: 1.5, bgcolor: '#f8fafc', borderRadius: 2 }}>
                        <Typography variant="caption" fontWeight={700} display="block">
                          LUNCH ({ev.lunch?.enabled ? 'Enabled' : 'Disabled'})
                        </Typography>
                        <Typography variant="caption" color="text.secondary" display="block">
                          {new Date(ev.lunch.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} –{' '}
                          {new Date(ev.lunch.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </Typography>
                        <Typography variant="body2" fontWeight={700} sx={{ mt: 0.5 }}>
                          {ev.stats?.lunchDistributed ?? 0} / {ev.stats?.lunchEligible ?? 0} served
                        </Typography>
                      </Box>
                    </Grid>
                    <Grid size={6}>
                      <Box sx={{ p: 1.5, bgcolor: '#f8fafc', borderRadius: 2 }}>
                        <Typography variant="caption" fontWeight={700} display="block">
                          DINNER ({ev.dinner?.enabled ? 'Enabled' : 'Disabled'})
                        </Typography>
                        <Typography variant="caption" color="text.secondary" display="block">
                          {new Date(ev.dinner.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} –{' '}
                          {new Date(ev.dinner.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </Typography>
                        <Typography variant="body2" fontWeight={700} sx={{ mt: 0.5 }}>
                          {ev.stats?.dinnerDistributed ?? 0} / {ev.stats?.dinnerEligible ?? 0} served
                        </Typography>
                      </Box>
                    </Grid>
                  </Grid>

                  <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 2, pt: 1.5, borderTop: '1px solid #e2e8f0' }}>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={ev.distributionEnabled}
                          onChange={() => handleToggleDistribution(ev)}
                          color="primary"
                        />
                      }
                      label={ev.distributionEnabled ? 'Food Distribution Live' : 'Distribution Paused'}
                    />
                  </Stack>
                </CardContent>
              </Card>
            </Grid>
          );
        })}
      </Grid>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="md" fullWidth>
        <Box component="form" onSubmit={handleSave}>
          <DialogTitle>{editingId ? 'Edit Event' : 'Create New Event'}</DialogTitle>
          <DialogContent dividers>
            <Grid container spacing={2} sx={{ pt: 0.5 }}>
              <Grid size={{ xs: 12, sm: 8 }}>
                <TextField
                  label="Event Name"
                  fullWidth
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  label="Event Date"
                  type="date"
                  fullWidth
                  required
                  InputLabelProps={{ shrink: true }}
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 8 }}>
                <TextField
                  label="Venue"
                  fullWidth
                  required
                  value={form.venue}
                  onChange={(e) => setForm({ ...form, venue: e.target.value })}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  label="Max Attendees Capacity"
                  type="number"
                  fullWidth
                  required
                  inputProps={{ min: 1 }}
                  value={form.maxAttendees}
                  onChange={(e) => setForm({ ...form, maxAttendees: e.target.value })}
                />
              </Grid>
              <Grid size={12}>
                <TextField
                  label="Description"
                  fullWidth
                  multiline
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 6 }}>
                <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>
                  Lunch Window
                </Typography>
                <FormControlLabel
                  control={
                    <Switch
                      checked={form.lunchEnabled}
                      onChange={(e) => setForm({ ...form, lunchEnabled: e.target.checked })}
                    />
                  }
                  label="Lunch Enabled"
                />
                <Stack spacing={1.5} sx={{ mt: 1 }}>
                  <TextField
                    label="Lunch Start"
                    type="datetime-local"
                    size="small"
                    fullWidth
                    InputLabelProps={{ shrink: true }}
                    value={form.lunchStart}
                    onChange={(e) => setForm({ ...form, lunchStart: e.target.value })}
                  />
                  <TextField
                    label="Lunch End"
                    type="datetime-local"
                    size="small"
                    fullWidth
                    InputLabelProps={{ shrink: true }}
                    value={form.lunchEnd}
                    onChange={(e) => setForm({ ...form, lunchEnd: e.target.value })}
                  />
                </Stack>
              </Grid>

              <Grid size={{ xs: 12, sm: 6 }}>
                <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1 }}>
                  Dinner Window
                </Typography>
                <FormControlLabel
                  control={
                    <Switch
                      checked={form.dinnerEnabled}
                      onChange={(e) => setForm({ ...form, dinnerEnabled: e.target.checked })}
                    />
                  }
                  label="Dinner Enabled"
                />
                <Stack spacing={1.5} sx={{ mt: 1 }}>
                  <TextField
                    label="Dinner Start"
                    type="datetime-local"
                    size="small"
                    fullWidth
                    InputLabelProps={{ shrink: true }}
                    value={form.dinnerStart}
                    onChange={(e) => setForm({ ...form, dinnerStart: e.target.value })}
                  />
                  <TextField
                    label="Dinner End"
                    type="datetime-local"
                    size="small"
                    fullWidth
                    InputLabelProps={{ shrink: true }}
                    value={form.dinnerEnd}
                    onChange={(e) => setForm({ ...form, dinnerEnd: e.target.value })}
                  />
                </Stack>
              </Grid>

              <Grid size={12}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={form.distributionEnabled}
                      onChange={(e) => setForm({ ...form, distributionEnabled: e.target.checked })}
                    />
                  }
                  label="Enable Food Distribution Immediately"
                />
                <FormControlLabel
                  control={
                    <Switch
                      checked={form.isActive}
                      onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                    />
                  }
                  label="Event Active"
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving}>
              {saving ? 'Saving...' : 'Save Event'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Event"
        message={`Delete "${deleteTarget?.name}"? All registered attendees, QR codes, redemptions, and scan logs for this event will be permanently removed.`}
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteEvent}
      />
    </Box>
  );
}
