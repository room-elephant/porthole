import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import ContainerChip from '../../components/ContainerChip';
import { renderWithQuery, createMockContainer, createVersion } from '../testUtils';

const headless = (overrides) => createMockContainer({ hasEndpoints: false, endpoints: [], ...overrides });

describe('ContainerChip', () => {
  it('renders a labelled button with a dot and the display name', () => {
    renderWithQuery(<ContainerChip container={headless()} />);
    const chip = screen.getByRole('button', { name: 'Test Container settings' });
    expect(chip).toHaveClass('chip');
    expect(chip.querySelector('.status-dot')).toHaveClass('dot-ok');
    expect(chip.querySelector('.status-dot')).toHaveAttribute('title', 'Running');
    expect(chip).toHaveTextContent('Test Container');
    expect(chip).not.toHaveTextContent('·');
  });

  it('adds the status label for non-ok statuses', () => {
    renderWithQuery(<ContainerChip container={headless({ status: 'Up 2 hours (unhealthy)' })} />);
    const chip = screen.getByRole('button', { name: 'Test Container settings' });
    expect(chip).toHaveTextContent('Test Container · Unhealthy');
    expect(chip.querySelector('.status-dot')).toHaveClass('dot-bad');
  });

  it('shows Offline when the host is down', () => {
    renderWithQuery(<ContainerChip container={headless()} sourceOnline={false} />);
    expect(screen.getByRole('button')).toHaveTextContent('Test Container · Offline');
  });

  it('puts the host tag after the name', () => {
    renderWithQuery(<ContainerChip container={headless()} hostTag="Walker" />);
    expect(screen.getByRole('button')).toHaveTextContent('Test Container · Walker');
  });

  describe('update badge', () => {
    const version = createVersion('1.0', { version: '1.1' });

    it('shows a badge after the name instead of a word and announces it', () => {
      renderWithQuery(<ContainerChip container={headless({ version })} />);
      const chip = screen.getByRole('button', { name: 'Test Container settings, update available' });
      const badge = chip.querySelector('.chip-update-badge');
      expect(badge).toHaveAttribute('title', 'Update available');
      expect(chip.firstElementChild).toHaveClass('status-dot');
      expect(chip.querySelector('.chip-name').compareDocumentPosition(badge) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(chip).toHaveTextContent(/^Test Container$/);
    });

    it('puts the badge next to the name, then the status and the host', () => {
      renderWithQuery(<ContainerChip container={headless({ version, status: 'Up 2 hours (unhealthy)' })} hostTag="Walker" />);
      const chip = screen.getByRole('button', { name: 'Test Container settings, update available' });
      expect(chip).toHaveTextContent('Test Container · Unhealthy · Walker');
      expect([...chip.children].map(el => el.className.split(' ')[0])).toEqual(['status-dot', 'chip-name', 'chip-update-badge', 'chip-suffix', 'chip-suffix']);
    });

    it('puts the star of a favorite before the name', () => {
      renderWithQuery(<ContainerChip container={headless({ version, favorite: true })} />);
      expect(screen.getByTitle('Favorite')).toBeInTheDocument();
      expect([...screen.getByRole('button').children].map(el => el.className.split(' ')[0]))
        .toEqual(['status-dot', 'chip-favorite', 'chip-name', 'chip-update-badge']);
    });

    it('shows no badge for a version that exists only in another variant', () => {
      renderWithQuery(<ContainerChip container={headless({ version: createVersion('1.0', { version: '1.1', tag: null }) })} />);
      const chip = screen.getByRole('button', { name: 'Test Container settings' });
      expect(chip.querySelector('.chip-update-badge')).toBeNull();
    });

    it('shows no badge when the user turned it off', () => {
      renderWithQuery(<ContainerChip container={headless({ version, updateBadge: 'none' })} />);
      const chip = screen.getByRole('button', { name: 'Test Container settings' });
      expect(chip.querySelector('.chip-update-badge')).toBeNull();
    });
  });

  it('asks for its settings on click', () => {
    const onOpenSettings = vi.fn();
    renderWithQuery(<ContainerChip container={headless()} onOpenSettings={onOpenSettings} />);
    fireEvent.click(screen.getByRole('button', { name: 'Test Container settings' }));
    expect(onOpenSettings).toHaveBeenCalledExactlyOnceWith('container:local:test-container');
  });
});
