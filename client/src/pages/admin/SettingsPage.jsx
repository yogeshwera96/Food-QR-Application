import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Grid2 as Grid,
  List,
  ListItem,
  ListItemText,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { api, getErrorMessage } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { PageHeader } from '../../components/common/PageHeader.jsx';

export function SettingsPage() {
  const { user } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await api.post('/auth/change-password', { currentPassword, newPassword });
      setSuccess('Password updated successfully.');
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to change password'));
    }
  };

  return (
    <Box>
      <PageHeader
        title="Settings & Security"
        subtitle="Manage account credentials and review security controls"
      />

      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 6 }}>
          <Card>
            <CardContent>
              <Typography variant="h6" sx={{ mb: 2 }}>
                Change Password
              </Typography>
              {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
              {success && <Alert severity="success" sx={{ mb: 2 }}>{success}</Alert>}
              <Box component="form" onSubmit={handlePasswordChange}>
                <Stack spacing={2}>
                  <TextField label="Account Email" value={user?.email || ''} disabled fullWidth />
                  <TextField
                    label="Current Password"
                    type="password"
                    required
                    fullWidth
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                  />
                  <TextField
                    label="New Password (min 8 characters)"
                    type="password"
                    required
                    fullWidth
                    inputProps={{ minLength: 8 }}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                  <Button type="submit" variant="contained">
                    Update Password
                  </Button>
                </Stack>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <Card>
            <CardContent>
              <Typography variant="h6" sx={{ mb: 1 }}>
                Active Security Architecture
              </Typography>
              <List dense>
                <ListItem>
                  <ListItemText
                    primary="Cryptographic Opaque QR Tokens"
                    secondary="32-byte CSPRNG tokens stored as SHA-256 hashes + AES-256-GCM encrypted material; zero PII inside QR codes."
                  />
                </ListItem>
                <ListItem>
                  <ListItemText
                    primary="Atomic Meal Redemption Lock"
                    secondary="Unique compound index { eventId, attendeeId, mealType } prevents simultaneous double-redemption."
                  />
                </ListItem>
                <ListItem>
                  <ListItemText
                    primary="Background Notification Queue"
                    secondary="MongoDB-backed job worker retries failed Email (Nodemailer CID PNG) and SMS dispatches with exponential backoff."
                  />
                </ListItem>
                <ListItem>
                  <ListItemText
                    primary="Role-Based & Event-Scoped Access"
                    secondary="JWT + bcrypt + Helmet + CORS + Rate Limiting + input sanitization across all API endpoints."
                  />
                </ListItem>
              </List>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
}
