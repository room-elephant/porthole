import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import StatusLine from '../../components/StatusLine';
import { createMockContainer } from '../testUtils';

const renderLine = (container, status) => render(<StatusLine container={createMockContainer(container)} status={status} />);
const STOPPED = { kind: 'stopped', dot: 'off' };

describe('StatusLine', () => {
  it('puts the state, health and uptime on one line', () => {
    renderLine({ status: 'Up About a minute (healthy)' }, { kind: 'ok', dot: 'ok' });
    expect(screen.getByRole('status')).toHaveTextContent(/^Running · Healthy · up about a minute$/);
  });

  it.each([0, 137])('names exit code %s as code, with its reading outside the line', (code) => {
    renderLine({ state: 'exited', status: `Exited (${code}) 3 hours ago` }, STOPPED);
    expect(screen.getByRole('status')).toHaveTextContent(`Stopped · 3 hours ago · exit code ${code}`);
    expect(screen.getByText(`exit code ${code}`).tagName).toBe('CODE');
    expect(screen.getByRole('status')).not.toContainElement(screen.getByText(/The tile won't open until it's started\.$/));
  });

  it('has no code for a container that never ran', () => {
    renderLine({ state: 'created', status: 'Created' }, STOPPED);
    expect(screen.getByRole('status')).toHaveTextContent(/^Stopped$/);
  });

  it('marks an unhealthy container with the bad tone', () => {
    renderLine({ status: 'Up 1h (unhealthy)' }, { kind: 'unhealthy', dot: 'bad' });
    expect(screen.getByRole('status')).toHaveClass('status-line--bad');
  });

  it('explains a paused container under the line', () => {
    renderLine({ state: 'paused', status: 'Up 1h (Paused)' }, { kind: 'paused', dot: 'off' });
    const note = screen.getByText("Processes are frozen, so the tile won't open until it's resumed.");
    expect(screen.getByRole('status')).not.toContainElement(note);
  });
});
