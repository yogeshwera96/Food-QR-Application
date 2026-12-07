import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Card,
  CardContent,
  CircularProgress,
  FormControl,
  Grid2 as Grid,
  InputLabel,
  MenuItem,
  Select,
  Typography,
} from '@mui/material';
import PeopleIcon from '@mui/icons-material/People';
import LunchDiningIcon from '@mui/icons-material/LunchDining';
import DinnerDiningIcon from '@mui/icons-material/DinnerDining';
import QrCode2Icon from '@mui/icons-material/QrCode2';
import VerifiedIcon from '@mui/icons-material/Verified';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import GppBadIcon from '@mui/icons-material/GppBad';
import HourglassTopIcon from '@mui/icons-material/HourglassTop';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, getErrorMessage } from '../../api/client.js';
import { PageHeader } from '../../components/common/PageHeader.jsx';
import { StatCard } from '../../components/common/StatCard.jsx';

const PIE_COLORS = ['#16a34a', '#d97706', '#dc2626', '#64748b', '#0284c7'];

export function DashboardPage() {
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadEvents = useCallback(async () => {
    try {
      const res = await api.get('/events');
      setEvents(res.data.data.events || []);
    } catch {
      // Handled by dashboard call
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/reports/dashboard', {
        params: selectedEventId ? { eventId: selectedEventId } : {},
      });
      setData(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load dashboard statistics'));
    } finally {
      setLoading(false);
    }
  }, [selectedEventId]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const kpis = data?.kpis;

  return (
    <Box>
      <PageHeader
        title="Dashboard Overview"
        subtitle="Real-time meal distribution metrics, QR lifecycle, and scan security telemetry"
        actions={
          <FormControl size="small" sx={{ minWidth: 240 }}>
            <InputLabel>Filter by Event</InputLabel>
            <Select
              label="Filter by Event"
              value={selectedEventId}
              onChange={(e) => setSelectedEventId(e.target.value)}
            >
              <MenuItem value="">All Events</MenuItem>
              {events.map((ev) => (
                <MenuItem key={ev._id} value={ev._id}>
                  {ev.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        }
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {loading && !data ? (
        <Box sx={{ py: 10, textAlign: 'center' }}>
          <CircularProgress />
        </Box>
      ) : kpis ? (
        <>
          <Grid container spacing={2} sx={{ mb: 3 }}>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard title="Total Registered Attendees" value={kpis.totalRegisteredAttendees} icon={<PeopleIcon />} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard title="Lunch Eligible Attendees" value={kpis.totalLunchEligible} icon={<LunchDiningIcon />} color="secondary.main" />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard title="Dinner Eligible Attendees" value={kpis.totalDinnerEligible} icon={<DinnerDiningIcon />} color="secondary.main" />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard title="QR Codes Generated" value={kpis.qrCodesGenerated} icon={<QrCode2Icon />} />
            </Grid>

            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard title="Lunch Distributed" value={kpis.lunchDistributed} subtitle={`Remaining: ${kpis.remainingLunch}`} icon={<LunchDiningIcon />} color="success.main" />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard title="Dinner Distributed" value={kpis.dinnerDistributed} subtitle={`Remaining: ${kpis.remainingDinner}`} icon={<DinnerDiningIcon />} color="success.main" />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard title="Remaining Lunch" value={kpis.remainingLunch} icon={<HourglassTopIcon />} color="warning.main" />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard title="Remaining Dinner" value={kpis.remainingDinner} icon={<HourglassTopIcon />} color="warning.main" />
            </Grid>

            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard title="QR Pending Redemption" value={kpis.qrCodesPendingRedemption} icon={<HourglassTopIcon />} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard title="Successful Verifications" value={kpis.successfulVerifications} icon={<VerifiedIcon />} color="success.main" />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard title="Duplicate Scan Attempts" value={kpis.duplicateScanAttempts} icon={<WarningAmberIcon />} color="warning.main" />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard title="Unauthorized Scan Attempts" value={kpis.unauthorizedScanAttempts} icon={<GppBadIcon />} color="error.main" />
            </Grid>
          </Grid>

          <Grid container spacing={2.5}>
            <Grid size={{ xs: 12, lg: 7 }}>
              <Card sx={{ height: 380 }}>
                <CardContent sx={{ height: '100%' }}>
                  <Typography variant="h6" sx={{ mb: 2 }}>
                    Time-Wise Food Distribution
                  </Typography>
                  {data.charts.timeDistribution.length === 0 ? (
                    <Typography variant="body2" color="text.secondary">
                      No meal redemptions recorded yet.
                    </Typography>
                  ) : (
                    <ResponsiveContainer width="100%" height={290}>
                      <BarChart data={data.charts.timeDistribution}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="timeSlot" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="lunch" name="Lunch" fill="#0f766e" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="dinner" name="Dinner" fill="#0284c7" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>
            </Grid>

            <Grid size={{ xs: 12, lg: 5 }}>
              <Card sx={{ height: 380 }}>
                <CardContent sx={{ height: '100%' }}>
                  <Typography variant="h6" sx={{ mb: 2 }}>
                    Scan Security Breakdown
                  </Typography>
                  {data.charts.scanBreakdown.every((s) => s.value === 0) ? (
                    <Typography variant="body2" color="text.secondary">
                      No scan attempts recorded yet.
                    </Typography>
                  ) : (
                    <ResponsiveContainer width="100%" height={290}>
                      <PieChart>
                        <Pie
                          data={data.charts.scanBreakdown.filter((d) => d.value > 0)}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          outerRadius={95}
                          label
                        >
                          {data.charts.scanBreakdown.map((entry, idx) => (
                            <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </CardContent>
              </Card>
            </Grid>
          </Grid>
        </>
      ) : null}
    </Box>
  );
}
