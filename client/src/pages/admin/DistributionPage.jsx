import { Box } from '@mui/material';
import { PageHeader } from '../../components/common/PageHeader.jsx';
import { StaffScannerPage } from '../staff/StaffScannerPage.jsx';

export function DistributionPage() {
  return (
    <Box>
      <PageHeader
        title="Food Distribution Scanner"
        subtitle="Verify attendee QR codes directly from the admin console"
      />
      <StaffScannerPage />
    </Box>
  );
}
