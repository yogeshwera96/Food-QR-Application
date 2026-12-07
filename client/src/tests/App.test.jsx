import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@mui/material';
import { theme } from '../theme.js';
import { AuthProvider } from '../context/AuthContext.jsx';
import { LoginPage } from '../pages/LoginPage.jsx';
import { ScanResultOverlay } from '../components/scanner/ScanResultOverlay.jsx';

describe('Frontend Portal Components', () => {
  it('renders the LoginPage with email, password, and Sign In button', () => {
    render(
      <ThemeProvider theme={theme}>
        <MemoryRouter>
          <AuthProvider>
            <LoginPage />
          </AuthProvider>
        </MemoryRouter>
      </ThemeProvider>
    );

    expect(screen.getByText('Smart Food QR System')).toBeInTheDocument();
    expect(screen.getByLabelText(/Email Address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Password/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign In/i })).toBeInTheDocument();
  });

  it('renders ScanResultOverlay for SUCCESS and FOOD ALREADY COLLECTED states', () => {
    const onDismiss = vi.fn();
    const { rerender } = render(
      <ThemeProvider theme={theme}>
        <ScanResultOverlay
          result={{
            success: true,
            result: 'SUCCESS',
            headline: 'SUCCESS',
            reason: 'LUNCH verified and recorded',
            mealType: 'lunch',
            event: { name: 'Tech Conf 2026' },
            attendee: { name: 'Jane Doe', attendeeCode: 'ATT-101' },
          }}
          onDismiss={onDismiss}
        />
      </ThemeProvider>
    );

    expect(screen.getByText('SUCCESS')).toBeInTheDocument();
    expect(screen.getByText('Jane Doe')).toBeInTheDocument();
    expect(screen.getByText('ID: ATT-101')).toBeInTheDocument();

    rerender(
      <ThemeProvider theme={theme}>
        <ScanResultOverlay
          result={{
            success: false,
            result: 'DUPLICATE',
            headline: 'FOOD ALREADY COLLECTED',
            reason: 'This attendee has already collected lunch.',
            mealType: 'lunch',
            attendee: { name: 'Jane Doe', attendeeCode: 'ATT-101' },
            previousRedemption: {
              collectedAt: '2026-12-07T12:15:00.000Z',
              verifiedBy: { name: 'Staff Alex' },
            },
          }}
          onDismiss={onDismiss}
        />
      </ThemeProvider>
    );

    expect(screen.getByText('FOOD ALREADY COLLECTED')).toBeInTheDocument();
    expect(screen.getByText(/Verified By: Staff Alex/i)).toBeInTheDocument();
  });
});
