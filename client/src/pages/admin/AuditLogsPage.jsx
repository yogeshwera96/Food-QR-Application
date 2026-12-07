import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Card,
  Chip,
  Pagination,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  Typography,
} from '@mui/material';
import { api, getErrorMessage } from '../../api/client.js';
import { PageHeader } from '../../components/common/PageHeader.jsx';

export function AuditLogsPage() {
  const [tab, setTab] = useState(0);
  const [page, setPage] = useState(1);
  const [auditData, setAuditData] = useState({ items: [], pagination: { totalPages: 1 } });
  const [scanData, setScanData] = useState({ items: [], pagination: { totalPages: 1 } });
  const [error, setError] = useState('');

  const loadLogs = useCallback(async () => {
    setError('');
    try {
      if (tab === 0) {
        const res = await api.get('/scans/logs', { params: { page, limit: 25 } });
        setScanData(res.data.data);
      } else {
        const res = await api.get('/audit-logs', { params: { page, limit: 25 } });
        setAuditData(res.data.data);
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load logs'));
    }
  }, [tab, page]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <Box>
      <PageHeader
        title="Audit & Scan Logs"
        subtitle="Immutable security logs of every QR verification attempt and administrative action"
      />

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Tabs
        value={tab}
        onChange={(_e, val) => {
          setTab(val);
          setPage(1);
        }}
        sx={{ mb: 2 }}
      >
        <Tab label="QR Scan Attempts" />
        <Tab label="System Audit Trail" />
      </Tabs>

      {tab === 0 ? (
        <Card>
          <Box sx={{ overflowX: 'auto' }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Timestamp</TableCell>
                  <TableCell>Event</TableCell>
                  <TableCell>Attendee</TableCell>
                  <TableCell>Meal</TableCell>
                  <TableCell>Result</TableCell>
                  <TableCell>Staff</TableCell>
                  <TableCell>Reason</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {scanData.items.map((log) => (
                  <TableRow key={log._id} hover>
                    <TableCell>{new Date(log.scannedAt).toLocaleString()}</TableCell>
                    <TableCell>{log.eventId?.name || '-'}</TableCell>
                    <TableCell>
                      {log.attendeeId ? `${log.attendeeId.name} (${log.attendeeId.attendeeCode})` : '-'}
                    </TableCell>
                    <TableCell sx={{ textTransform: 'uppercase' }}>{log.mealType}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={log.result}
                        color={log.result === 'SUCCESS' ? 'success' : log.result === 'DUPLICATE' ? 'warning' : 'error'}
                      />
                    </TableCell>
                    <TableCell>{log.staffId?.name || '-'}</TableCell>
                    <TableCell>{log.reason}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
          <Stack alignItems="center" sx={{ py: 2 }}>
            <Pagination
              count={scanData.pagination?.totalPages || 1}
              page={page}
              onChange={(_e, val) => setPage(val)}
            />
          </Stack>
        </Card>
      ) : (
        <Card>
          <Box sx={{ overflowX: 'auto' }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Timestamp</TableCell>
                  <TableCell>Actor</TableCell>
                  <TableCell>Action</TableCell>
                  <TableCell>Entity</TableCell>
                  <TableCell>Details</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {auditData.items.map((log) => (
                  <TableRow key={log._id} hover>
                    <TableCell>{new Date(log.createdAt).toLocaleString()}</TableCell>
                    <TableCell>
                      <Typography variant="body2" fontWeight={600}>
                        {log.actorId?.name || log.actorEmail || 'System'}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {log.actorRole}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={log.action} />
                    </TableCell>
                    <TableCell>{log.entityType || '-'}</TableCell>
                    <TableCell>
                      <Typography variant="caption" sx={{ fontFamily: 'monospace' }}>
                        {JSON.stringify(log.details)}
                      </Typography>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
          <Stack alignItems="center" sx={{ py: 2 }}>
            <Pagination
              count={auditData.pagination?.totalPages || 1}
              page={page}
              onChange={(_e, val) => setPage(val)}
            />
          </Stack>
        </Card>
      )}
    </Box>
  );
}
