import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Container,
  Divider,
  Stack,
  Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ScheduleIcon from '@mui/icons-material/Schedule';
import BlockIcon from '@mui/icons-material/Block';
import EventIcon from '@mui/icons-material/Event';
import PlaceIcon from '@mui/icons-material/Place';
import { api, getErrorMessage } from '../../api/client.js';

function MealPassChip({ label, eligible, collectedAt }) {
  if (!eligible) {
    return <Chip icon={<BlockIcon />} label={`${label}: Not Eligible`} variant="outlined" color="default" />;
  }
  if (collectedAt) {
    return (
      <Chip
        icon={<CheckCircleIcon />}
        label={`${label}: Collected (${new Date(collectedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`}
        color="success"
      />
    );
  }
  return <Chip icon={<ScheduleIcon />} label={`${label}: Available`} color="primary" variant="outlined" />;
}

export function AttendeeQRPage() {
  const { passToken } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    api
      .get(`/pass/${encodeURIComponent(passToken)}`)
      .then((res) => {
        if (mounted) {
          setData(res.data.data);
          setError('');
        }
      })
      .catch((err) => {
        if (mounted) {
          setError(getErrorMessage(err, 'Unable to load your QR pass'));
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [passToken]);

  return (
    <Box
      sx={{
        minHeight: '100vh',
        background: 'linear-gradient(180deg, #0f766e 0%, #f1f5f9 320px)',
        py: 4,
      }}
    >
      <Container maxWidth="sm">
        {loading && (
          <Card>
            <CardContent sx={{ py: 8, textAlign: 'center' }}>
              <CircularProgress />
              <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                Loading your secure meal pass...
              </Typography>
            </CardContent>
          </Card>
        )}

        {!loading && error && (
          <Card>
            <CardContent sx={{ p: 4 }}>
              <Alert severity="error" variant="filled" sx={{ mb: 2 }}>
                {error}
              </Alert>
              <Typography variant="body2" color="text.secondary">
                If your QR code was recently regenerated, please open the latest email or SMS link sent to you, or contact the event help desk.
              </Typography>
            </CardContent>
          </Card>
        )}

        {!loading && data && (
          <Card sx={{ overflow: 'hidden', boxShadow: 6 }}>
            <Box sx={{ bgcolor: '#0f172a', color: 'white', p: 3, textAlign: 'center' }}>
              <Typography variant="overline" sx={{ color: '#5eead4', fontWeight: 700, letterSpacing: 1.5 }}>
                Official Event Meal Pass
              </Typography>
              <Typography variant="h5" fontWeight={800} sx={{ mt: 0.5 }}>
                {data.event.name}
              </Typography>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1.5}
                justifyContent="center"
                alignItems="center"
                sx={{ mt: 1.5, opacity: 0.9 }}
              >
                <Stack direction="row" spacing={0.5} alignItems="center">
                  <EventIcon fontSize="small" />
                  <Typography variant="body2">
                    {new Date(data.event.date).toLocaleDateString()}
                  </Typography>
                </Stack>
                <Stack direction="row" spacing={0.5} alignItems="center">
                  <PlaceIcon fontSize="small" />
                  <Typography variant="body2">{data.event.venue}</Typography>
                </Stack>
              </Stack>
            </Box>

            <CardContent sx={{ p: { xs: 2.5, sm: 4 }, textAlign: 'center' }}>
              <Typography variant="h6" fontWeight={800}>
                {data.attendee.name}
              </Typography>
              <Typography variant="body2" color="text.secondary" fontWeight={600}>
                Attendee ID: {data.attendee.attendeeCode}
              </Typography>

              <Box
                sx={{
                  my: 3,
                  p: 2,
                  display: 'inline-block',
                  borderRadius: 3,
                  border: '2px solid #e2e8f0',
                  bgcolor: '#ffffff',
                }}
              >
                <img
                  src={data.qr.qrDataUrl}
                  alt="Attendee Meal QR Code"
                  style={{ width: 250, height: 250, display: 'block' }}
                />
              </Box>

              <Divider sx={{ my: 2 }} />

              <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1.5 }}>
                Meal Redemption Status
              </Typography>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} justifyContent="center">
                <MealPassChip
                  label="Lunch"
                  eligible={data.attendee.lunchEligible}
                  collectedAt={data.attendee.lunchCollectedAt}
                />
                <MealPassChip
                  label="Dinner"
                  eligible={data.attendee.dinnerEligible}
                  collectedAt={data.attendee.dinnerCollectedAt}
                />
              </Stack>

              <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 3 }}>
                Present this QR code at the food counter. Each meal can be collected once. Pass Version #{data.qr.version}
              </Typography>
            </CardContent>
          </Card>
        )}
      </Container>
    </Box>
  );
}
