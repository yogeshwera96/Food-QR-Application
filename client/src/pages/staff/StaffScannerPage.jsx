import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Card,
  CardContent,
  Chip,
  FormControl,
  Grid2 as Grid,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import LunchDiningIcon from '@mui/icons-material/LunchDining';
import DinnerDiningIcon from '@mui/icons-material/DinnerDining';
import { MEAL_TYPES } from '@food-qr/shared';
import { api, getErrorMessage } from '../../api/client.js';
import { CameraQRScanner } from '../../components/scanner/CameraQRScanner.jsx';
import { ScanResultOverlay } from '../../components/scanner/ScanResultOverlay.jsx';
import { StatCard } from '../../components/common/StatCard.jsx';

export function StaffScannerPage() {
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [mealType, setMealType] = useState(MEAL_TYPES.LUNCH);
  const [stats, setStats] = useState(null);
  const [scanResult, setScanResult] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');

  const loadEvents = useCallback(async () => {
    try {
      const res = await api.get('/events');
      const list = res.data.data.events || [];
      setEvents(list);
      if (list.length > 0 && !selectedEventId) {
        setSelectedEventId(list[0]._id);
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load assigned events'));
    }
  }, [selectedEventId]);

  const loadStats = useCallback(async () => {
    if (!selectedEventId) return;
    try {
      const res = await api.get(`/scans/stats/${selectedEventId}`);
      setStats(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load event stats'));
    }
  }, [selectedEventId]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const handleScan = useCallback(
    async (qrPayload) => {
      if (!selectedEventId || verifying) return;
      setVerifying(true);
      setError('');
      try {
        const res = await api.post('/scans/verify', {
          qrPayload,
          eventId: selectedEventId,
          mealType,
        });
        setScanResult(res.data);
      } catch (err) {
        if (err.response?.data?.result) {
          setScanResult(err.response.data);
        } else {
          setScanResult({
            success: false,
            result: 'INVALID_QR',
            headline: 'INVALID QR CODE - ACCESS DENIED',
            reason: getErrorMessage(err, 'Verification failed'),
            mealType,
          });
        }
      } finally {
        setVerifying(false);
        loadStats();
      }
    },
    [selectedEventId, mealType, verifying, loadStats]
  );

  const dismissOverlay = useCallback(() => {
    setScanResult(null);
  }, []);

  if (events.length === 0 && !error) {
    return (
      <Alert severity="info">
        No active events are assigned to your staff account yet. Contact an administrator to assign an event.
      </Alert>
    );
  }

  return (
    <Stack spacing={2.5}>
      {error && <Alert severity="error">{error}</Alert>}

      <Card>
        <CardContent>
          <Grid container spacing={2} alignItems="center">
            <Grid size={{ xs: 12, sm: 6 }}>
              <FormControl fullWidth size="small">
                <InputLabel>Select Event</InputLabel>
                <Select
                  label="Select Event"
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                >
                  {events.map((ev) => (
                    <MenuItem key={ev._id} value={ev._id}>
                      {ev.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <ToggleButtonGroup
                fullWidth
                exclusive
                value={mealType}
                onChange={(_e, val) => val && setMealType(val)}
                color="primary"
              >
                <ToggleButton value={MEAL_TYPES.LUNCH} sx={{ fontWeight: 700, py: 1 }}>
                  <LunchDiningIcon sx={{ mr: 1 }} /> LUNCH
                </ToggleButton>
                <ToggleButton value={MEAL_TYPES.DINNER} sx={{ fontWeight: 700, py: 1 }}>
                  <DinnerDiningIcon sx={{ mr: 1 }} /> DINNER
                </ToggleButton>
              </ToggleButtonGroup>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {scanResult ? (
        <ScanResultOverlay result={scanResult} onDismiss={dismissOverlay} />
      ) : (
        <Card>
          <CardContent>
            <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1.5 }}>
              Scanning for: <Chip label={mealType.toUpperCase()} color="primary" size="small" />
            </Typography>
            <CameraQRScanner
              onScan={handleScan}
              disabled={!selectedEventId || verifying}
              paused={Boolean(scanResult)}
            />
          </CardContent>
        </Card>
      )}

      {stats && (
        <Grid container spacing={2}>
          <Grid size={{ xs: 6, sm: 3 }}>
            <StatCard
              title="Lunch Distributed"
              value={stats.totals.lunchDistributed}
              subtitle={`Eligible: ${stats.totals.lunchEligible}`}
            />
          </Grid>
          <Grid size={{ xs: 6, sm: 3 }}>
            <StatCard
              title="Lunch Remaining"
              value={stats.totals.remainingLunch}
              color="warning.main"
            />
          </Grid>
          <Grid size={{ xs: 6, sm: 3 }}>
            <StatCard
              title="Dinner Distributed"
              value={stats.totals.dinnerDistributed}
              subtitle={`Eligible: ${stats.totals.dinnerEligible}`}
            />
          </Grid>
          <Grid size={{ xs: 6, sm: 3 }}>
            <StatCard
              title="Dinner Remaining"
              value={stats.totals.remainingDinner}
              color="warning.main"
            />
          </Grid>
        </Grid>
      )}

      {stats?.recentScans?.length > 0 && (
        <Card>
          <CardContent>
            <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 1.5 }}>
              Recent Scan History
            </Typography>
            <Box sx={{ overflowX: 'auto' }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Time</TableCell>
                    <TableCell>Attendee</TableCell>
                    <TableCell>Meal</TableCell>
                    <TableCell>Result</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {stats.recentScans.map((scan) => (
                    <TableRow key={scan._id}>
                      <TableCell>{new Date(scan.scannedAt).toLocaleTimeString()}</TableCell>
                      <TableCell>
                        {scan.attendeeId
                          ? `${scan.attendeeId.name} (${scan.attendeeId.attendeeCode})`
                          : 'Unknown QR'}
                      </TableCell>
                      <TableCell sx={{ textTransform: 'uppercase', fontWeight: 600 }}>
                        {scan.mealType}
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={scan.result}
                          color={scan.result === 'SUCCESS' ? 'success' : 'error'}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
          </CardContent>
        </Card>
      )}
    </Stack>
  );
}
