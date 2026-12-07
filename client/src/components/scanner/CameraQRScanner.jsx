import { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import CameraAltIcon from '@mui/icons-material/CameraAlt';
import StopIcon from '@mui/icons-material/Stop';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';

export function CameraQRScanner({ onScan, disabled = false, paused = false }) {
  const rawId = useId();
  const elementId = `qr-reader-${rawId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const scannerRef = useRef(null);
  const lastScanRef = useRef({ text: '', time: 0 });
  const [active, setActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualCode, setManualCode] = useState('');

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        await scannerRef.current.clear();
      } catch {
        // Ignore cleanup race errors
      }
      scannerRef.current = null;
    }
    setActive(false);
  };

  const startCamera = async () => {
    setCameraError('');
    try {
      const instance = new Html5Qrcode(elementId);
      scannerRef.current = instance;
      await instance.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 250 } },
        (decodedText) => {
          const now = Date.now();
          if (
            decodedText === lastScanRef.current.text &&
            now - lastScanRef.current.time < 2500
          ) {
            return;
          }
          lastScanRef.current = { text: decodedText, time: now };
          onScan(decodedText);
        },
        () => {}
      );
      setActive(true);
    } catch (err) {
      setCameraError(
        err?.message || 'Unable to access camera. Ensure camera permission is granted or use manual QR token entry.'
      );
      setActive(false);
    }
  };

  useEffect(() => {
    if (paused && scannerRef.current?.isScanning) {
      try {
        scannerRef.current.pause(true);
      } catch {
        // Ignore pause error
      }
    } else if (!paused && scannerRef.current && active) {
      try {
        scannerRef.current.resume();
      } catch {
        // Ignore resume error
      }
    }
  }, [paused, active]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    onScan(manualCode.trim());
    setManualCode('');
  };

  return (
    <Box>
      <Box
        sx={{
          position: 'relative',
          width: '100%',
          minHeight: 280,
          borderRadius: 3,
          overflow: 'hidden',
          bgcolor: '#0f172a',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: '2px dashed #334155',
        }}
      >
        <Box id={elementId} sx={{ width: '100%' }} />
        {!active && (
          <Stack alignItems="center" spacing={1.5} sx={{ position: 'absolute', color: 'white', p: 3, textAlign: 'center' }}>
            <QrCodeScannerIcon sx={{ fontSize: 56, opacity: 0.85 }} />
            <Typography variant="body1" fontWeight={600}>
              Camera Scanner Ready
            </Typography>
            <Button
              variant="contained"
              size="large"
              color="primary"
              startIcon={<CameraAltIcon />}
              onClick={startCamera}
              disabled={disabled}
            >
              Start Camera Scanner
            </Button>
          </Stack>
        )}
      </Box>

      {active && (
        <Stack direction="row" justifyContent="center" sx={{ mt: 1.5 }}>
          <Button variant="outlined" color="error" startIcon={<StopIcon />} onClick={stopCamera}>
            Stop Camera
          </Button>
        </Stack>
      )}

      {cameraError && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          {cameraError}
        </Alert>
      )}

      <Box component="form" onSubmit={handleManualSubmit} sx={{ mt: 2 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
          <TextField
            size="small"
            fullWidth
            label="Manual QR Payload Entry (Fallback / Handheld Scanner)"
            placeholder="Paste or scan FQR1.token..."
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            disabled={disabled}
          />
          <Button type="submit" variant="outlined" disabled={disabled || !manualCode.trim()} sx={{ whiteSpace: 'nowrap' }}>
            Verify Code
          </Button>
        </Stack>
      </Box>
    </Box>
  );
}
