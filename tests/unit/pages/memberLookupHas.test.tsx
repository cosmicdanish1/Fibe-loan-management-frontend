import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';

vi.mock('../../../src/services/apiVersionConfig', () => ({
  API_ROUTES: { members: { lookup: () => '/members/lookup' } },
  getApiBaseUrl: async () => 'http://localhost:3001/api/v1',
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (s: string) => s }) }));

import MemberLookup from '../../../src/components/shared/MemberLookup/MemberLookup';

describe('MemberLookup "has" filter', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: [] }) });
    (globalThis as any).fetch = fetchMock;
  });

  it('sends has=cd when the window asks for members with a compulsory deposit', async () => {
    render(<MemberLookup isModal has="cd" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.searchParams.get('has')).toBe('cd');
    expect(url.searchParams.get('limit')).toBe('500');
  });

  it('sends no has parameter for every other window', async () => {
    render(<MemberLookup isModal />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.has('has')).toBe(false);
  });
});
