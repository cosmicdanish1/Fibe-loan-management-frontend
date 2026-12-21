import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (s: string, o?: Record<string, unknown>) => (o ? s.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(o[k] ?? '')) : s) }),
  initReactI18next: { type: '3rdParty', init: () => undefined },
}));

import { EmiChartSettingsSection } from '../../../src/components/settings/SettingsPage';
import { EMI_VIEWS, getEmiViews, defaultEmiViews } from '../../../src/service/Utility/EMIChart/lib/emiViews';

beforeEach(() => localStorage.clear());

describe('Settings: Loan Chart', () => {
  it('lists every part of the EMI Chart in its groups with how many are shown', () => {
    render(<EmiChartSettingsSection accent="#14b8a6" />);
    for (const v of EMI_VIEWS) expect(screen.getAllByText(v.label).length).toBeGreaterThan(0);
    for (const g of ['Overview', 'Details', 'Money now', 'Other']) expect(screen.getByText(g)).toBeTruthy();
    const shown = EMI_VIEWS.filter((v) => v.defaultOn).length;
    expect(screen.getByText(`${shown} / ${EMI_VIEWS.length} shown`)).toBeTruthy();
  });

  it('a switch saves the choice at once, and Reset puts the defaults back', () => {
    render(<EmiChartSettingsSection accent="#14b8a6" />);
    const sw = screen.getByRole('switch', { name: 'Month calendar in the EMI Chart' });
    expect(sw.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(sw);
    expect(getEmiViews().calendar).toBe(false);
    expect(screen.getByRole('switch', { name: 'Month calendar in the EMI Chart' }).getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: /Reset/ }));
    expect(getEmiViews()).toEqual(defaultEmiViews());
  });

  it('Show all and Hide all change every view', () => {
    render(<EmiChartSettingsSection accent="#14b8a6" />);
    // Each group now has its own Hide all / Show all with the same label; the global pair is the first on the page.
    fireEvent.click(screen.getAllByRole('button', { name: 'Hide all' })[0]!);
    expect(Object.values(getEmiViews()).every((v) => v === false)).toBe(true);
    expect(screen.getByText(`0 / ${EMI_VIEWS.length} shown`)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Show all' })[0]!);
    expect(Object.values(getEmiViews()).every((v) => v === true)).toBe(true);
    expect(within(document.body).getByText(`${EMI_VIEWS.length} / ${EMI_VIEWS.length} shown`)).toBeTruthy();
  });
});
