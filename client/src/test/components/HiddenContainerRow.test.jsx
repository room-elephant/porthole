import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import HiddenContainerRow from '../../components/HiddenContainerRow';
import { setEntryHidden } from '../../api';
import { createMockContainer, renderWithQuery } from '../testUtils';

vi.mock('../../api', () => ({ setEntryHidden: vi.fn() }));

const container = createMockContainer({ name: 'db', displayName: 'Postgres', hidden: true });
const show = props => renderWithQuery(
  <ul><HiddenContainerRow container={container} sourceName="NAS" reason={null} onOpenSettings={vi.fn()} {...props} /></ul>);
const unhide = () => screen.getByRole('button', { name: 'Unhide Postgres' });

describe('HiddenContainerRow', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows the name and host', () => {
    show();
    expect(screen.getByRole('listitem')).toHaveTextContent(/^PostgresNASUnhide$/);
  });

  it('says when the container would stay off the dashboard', () => {
    show({ reason: 'stopped, not shown' });
    expect(screen.getByRole('listitem')).toHaveTextContent('NAS · stopped, not shown');
  });

  it('opens settings from the name and never links to the container', () => {
    const onOpenSettings = vi.fn();
    show({ onOpenSettings });
    fireEvent.click(screen.getByRole('button', { name: 'Postgres settings' }));
    expect(onOpenSettings).toHaveBeenCalledExactlyOnceWith(container.entryId);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('unhides once, disabled while saving', async () => {
    setEntryHidden.mockReturnValue(new Promise(() => {}));
    const onUnhide = vi.fn();
    show({ onUnhide });
    fireEvent.click(unhide());
    await waitFor(() => expect(unhide()).toBeDisabled());
    expect(onUnhide).toHaveBeenCalledExactlyOnceWith(container.entryId);
    expect(setEntryHidden).toHaveBeenCalledExactlyOnceWith({ entryId: container.entryId, hidden: false });
  });

  it('shows a failure in the row', async () => {
    setEntryHidden.mockRejectedValue(new Error('Disk full'));
    show();
    fireEvent.click(unhide());
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not unhide: Disk full');
    expect(unhide()).toBeEnabled();
  });
});
