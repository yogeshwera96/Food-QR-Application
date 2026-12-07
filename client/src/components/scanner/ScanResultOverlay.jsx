import { useEffect, useState } from 'react';
import { Avatar, Box, Button, Card, CardContent, Chip, LinearProgress, Stack, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorIcon from '@mui/icons-material/Error';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';

function playFeedbackTone(isSuccess) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (isSuccess) {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(784, ctx.currentTime);
      osc.frequency.setValueAtTime(1046, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.28);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      osc.frequency.setValueAtTime(160, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    }
  } catch {
    // Ignore audio context restriction errors
  }

  try {
    if (navigator.vibrate) {
      navigator.vibrate(isSuccess ? [120] : [180, 80, 180]);
    }
  } catch {
    // Ignore unsupported vibration API
  }
}

export function ScanResultOverlay({ result, onDismiss, autoReturnMs = 4000 }) {
  const [remainingMs, setRemainingMs] = useState(autoReturnMs);

  useEffect(() => {
    if (!result) return undefined;
    setRemainingMs(autoReturnMs);
    playFeedbackTone(Boolean(result.success));

    const startedAt = Date.now();
    const interval = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const left = Math.max(0, autoReturnMs - elapsed);
      setRemainingMs(left);
      if (left <= 0) {
        clearInterval(interval);
        onDismiss();
      }
    }, 100);

    return () => clearInterval(interval);
  }, [result, autoReturnMs, onDismiss]);

  if (!result) return null;

  const isSuccess = Boolean(result.success);
  const isDuplicate = result.result === 'DUPLICATE';
  const bg = isSuccess ? '#15803d' : '#b91c1c';
  const progress = Math.round((remainingMs / autoReturnMs) * 100);

  return (
    <Card
      sx={{
        bgcolor: bg,
        color: '#ffffff',
        border: 'none',
        boxShadow: 6,
      }}
    >
      <CardContent sx={{ p: { xs: 2.5, sm: 4 }, textAlign: 'center' }}>
        <Stack alignItems="center" spacing={2}>
          {isSuccess ? (
            <CheckCircleIcon sx={{ fontSize: 72 }} />
          ) : isDuplicate ? (
            <WarningAmberIcon sx={{ fontSize: 72 }} />
          ) : (
            <ErrorIcon sx={{ fontSize: 72 }} />
          )}

          <Typography variant="h4" fontWeight={800}>
            {result.headline}
          </Typography>

          <Typography variant="body1" sx={{ opacity: 0.95 }}>
            {result.reason}
          </Typography>

          {result.attendee && (
            <Box
              sx={{
                width: '100%',
                maxWidth: 460,
                bgcolor: 'rgba(255,255,255,0.14)',
                borderRadius: 3,
                p: 2.5,
              }}
            >
              <Stack direction="row" spacing={2} alignItems="center" justifyContent="center">
                {result.attendee.photoUrl ? (
                  <Avatar src={result.attendee.photoUrl} sx={{ width: 64, height: 64 }} />
                ) : (
                  <Avatar sx={{ width: 64, height: 64, bgcolor: 'rgba(255,255,255,0.25)', fontSize: 24, fontWeight: 700 }}>
                    {result.attendee.name?.[0] || 'A'}
                  </Avatar>
                )}
                <Box sx={{ textAlign: 'left' }}>
                  <Typography variant="h5" fontWeight={800}>
                    {result.attendee.name}
                  </Typography>
                  <Typography variant="subtitle1" fontWeight={600}>
                    ID: {result.attendee.attendeeCode}
                  </Typography>
                  {result.event?.name && (
                    <Typography variant="body2" sx={{ opacity: 0.9 }}>
                      {result.event.name}
                    </Typography>
                  )}
                </Box>
              </Stack>

              <Stack direction="row" spacing={1} justifyContent="center" sx={{ mt: 2 }}>
                <Chip
                  label={`MEAL: ${String(result.mealType || '').toUpperCase()}`}
                  sx={{ bgcolor: 'rgba(255,255,255,0.25)', color: '#fff', fontWeight: 700 }}
                />
              </Stack>

              {result.previousRedemption && (
                <Box sx={{ mt: 2, pt: 1.5, borderTop: '1px solid rgba(255,255,255,0.25)', textAlign: 'left' }}>
                  <Typography variant="body2" fontWeight={600}>
                    Previously Collected At:{' '}
                    {new Date(result.previousRedemption.collectedAt).toLocaleString()}
                  </Typography>
                  <Typography variant="body2">
                    Verified By: {result.previousRedemption.verifiedBy?.name || 'Staff'}
                  </Typography>
                </Box>
              )}
            </Box>
          )}

          <Box sx={{ width: '100%', maxWidth: 320, mt: 1 }}>
            <LinearProgress
              variant="determinate"
              value={progress}
              sx={{
                height: 6,
                borderRadius: 3,
                bgcolor: 'rgba(255,255,255,0.25)',
                '& .MuiLinearProgress-bar': { bgcolor: '#ffffff' },
              }}
            />
            <Typography variant="caption" sx={{ display: 'block', mt: 0.75, opacity: 0.9 }}>
              Returning to scanner automatically...
            </Typography>
          </Box>

          <Button
            variant="contained"
            onClick={onDismiss}
            sx={{ bgcolor: '#ffffff', color: bg, '&:hover': { bgcolor: '#f1f5f9' } }}
          >
            Scan Next Attendee Now
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}
