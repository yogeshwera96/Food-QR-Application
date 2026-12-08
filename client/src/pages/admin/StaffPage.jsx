import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  OutlinedInput,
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
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import { api, getErrorMessage } from '../../api/client.js';
import { PageHeader } from '../../components/common/PageHeader.jsx';
import { ConfirmDialog } from '../../components/common/ConfirmDialog.jsx';

export function StaffPage() {
  const [staffList, setStaffList] = useState([]);
  const [events, setEvents] = useState([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    assignedEvents: [],
    isActive: true,
  });
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [staffRes, evRes] = await Promise.all([api.get('/staff'), api.get('/events')]);
      setStaffList(staffRes.data.data.staff || []);
      setEvents(evRes.data.data.events || []);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load staff accounts'));
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', email: '', password: '', assignedEvents: [], isActive: true });
    setDialogOpen(true);
  };

  const openEdit = (member) => {
    setEditing(member);
    setForm({
      name: member.name,
      email: member.email,
      password: '',
      assignedEvents: (member.assignedEvents || []).map((e) => (typeof e === 'object' ? e.id : e)),
      isActive: member.isActive,
    });
    setDialogOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    try {
      if (editing) {
        const payload = {
          name: form.name,
          assignedEvents: form.assignedEvents,
          isActive: form.isActive,
          ...(form.password ? { password: form.password } : {}),
        };
        await api.patch(`/staff/${editing.id}`, payload);
      } else {
        await api.post('/staff', {
          name: form.name,
          email: form.email,
          password: form.password,
          assignedEvents: form.assignedEvents,
        });
      }
      setDialogOpen(false);
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to save staff account'));
    }
  };

  const handleDeleteStaff = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      await api.delete(`/staff/${deleteTarget.id}`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to delete staff account'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Box>
      <PageHeader
        title="Staff Management"
        subtitle="Create food-distribution scanner accounts and assign event-specific permissions"
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
            Add Staff Account
          </Button>
        }
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Card>
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Staff Member</TableCell>
                <TableCell>Assigned Events</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Last Login</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {staffList.map((member) => (
                <TableRow key={member.id} hover>
                  <TableCell>
                    <Typography variant="body2" fontWeight={700}>
                      {member.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {member.email}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={0.5} flexWrap="wrap">
                      {(member.assignedEvents || []).length === 0 ? (
                        <Typography variant="caption" color="text.secondary">
                          None assigned
                        </Typography>
                      ) : (
                        member.assignedEvents.map((ev) => (
                          <Chip
                            key={typeof ev === 'object' ? ev.id : ev}
                            label={typeof ev === 'object' ? ev.name : ev}
                            size="small"
                          />
                        ))
                      )}
                    </Stack>
                  </TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={member.isActive ? 'Active' : 'Disabled'}
                      color={member.isActive ? 'success' : 'default'}
                    />
                  </TableCell>
                  <TableCell>
                    {member.lastLoginAt ? new Date(member.lastLoginAt).toLocaleString() : 'Never'}
                  </TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={1} justifyContent="flex-end">
                      <Button size="small" startIcon={<EditIcon />} onClick={() => openEdit(member)}>
                        Edit
                      </Button>
                      <Button
                        size="small"
                        color="error"
                        startIcon={<DeleteIcon />}
                        onClick={() => setDeleteTarget(member)}
                      >
                        Delete
                      </Button>
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
              {staffList.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 4 }}>
                    No staff accounts created yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Box>
      </Card>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <Box component="form" onSubmit={handleSave}>
          <DialogTitle>{editing ? 'Edit Staff Account' : 'Create Staff Account'}</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              <TextField
                label="Full Name"
                required
                fullWidth
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
              {!editing && (
                <TextField
                  label="Email Address"
                  type="email"
                  required
                  fullWidth
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              )}
              <TextField
                label={editing ? 'New Password (leave blank to keep current)' : 'Password (min 8 chars)'}
                type="password"
                required={!editing}
                fullWidth
                inputProps={{ minLength: 8 }}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
              <FormControl fullWidth>
                <InputLabel>Assigned Events</InputLabel>
                <Select
                  multiple
                  value={form.assignedEvents}
                  onChange={(e) => setForm({ ...form, assignedEvents: e.target.value })}
                  input={<OutlinedInput label="Assigned Events" />}
                  renderValue={(selected) =>
                    selected
                      .map((id) => events.find((ev) => ev._id === id)?.name || id)
                      .join(', ')
                  }
                >
                  {events.map((ev) => (
                    <MenuItem key={ev._id} value={ev._id}>
                      {ev.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              {editing && (
                <FormControlLabel
                  control={
                    <Switch
                      checked={form.isActive}
                      onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                    />
                  }
                  label="Staff Account Active"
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Staff User"
        message={`Permanently delete staff account "${deleteTarget?.name}" (${deleteTarget?.email})?`}
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteStaff}
      />
    </Box>
  );
}
