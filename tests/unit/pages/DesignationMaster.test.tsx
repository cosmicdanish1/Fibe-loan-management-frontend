// Designation Master: rules, the Member Master list built from it, and the save flow (legacy: confirm, then saved).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { designationProblems, filterDesignations, hasCode } from '../../../src/service/Masters/DesignationMaster/utils/designationRules';
import { designationNamesFrom, designationOptionList } from '../../../src/service/Masters/MemberMaster/utils/designationOptions';

const api = vi.hoisted(() => ({
  getDesignations: vi.fn(), createDesignation: vi.fn(), updateDesignation: vi.fn(), deleteDesignation: vi.fn(),
}));
vi.mock('../../../src/services/api', () => ({ apiService: api }));
// react-i18next's t is stable between renders; the mock must be too (the list is reloaded when t changes)
const tStable = vi.hoisted(() => (s: string, o?: any) => (o ? s.replace('{{1}}', o[1]) : s));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: tStable }) }));
vi.mock('@/utils/dialog', () => ({ isFailure: () => false, toastError: () => {} }));

import { useDesignationMaster } from '../../../src/service/Masters/DesignationMaster/hooks/useDesignationMaster';

const ROWS = [{ code: 'CLERK', name: 'Clerk', level: 3, memberCount: 203 }, { code: 'D2', name: 'Manager', level: null, memberCount: 0 }];

describe('rules', () => {
  it('code and name are required; the level is a whole number', () => {
    expect(designationProblems('A', 'Clerk', '2')).toEqual([]);
    expect(designationProblems('', '', '')).toEqual(['Designation Code is required', 'Designation Name is required']);
    expect(designationProblems('A', 'B', '1.5')[0]).toMatch(/whole number/);
    expect(designationProblems('A'.repeat(21), 'B', '')[0]).toMatch(/at most 20/);
    expect(designationProblems('A', 'x<y', '')[0]).toMatch(/must not contain/);
  });
  it('filter by code or name, any letter case; hasCode is exact', () => {
    expect(filterDesignations(ROWS, 'man').map(r => r.code)).toEqual(['D2']);
    expect(filterDesignations(ROWS, 'CLE').map(r => r.code)).toEqual(['CLERK']);
    expect(filterDesignations(ROWS, '  ').length).toBe(2);
    expect(hasCode(ROWS, 'CLERK')).toBe(true);
    expect(hasCode(ROWS, 'clerk')).toBe(false);
  });
});

describe('Member Master designation list', () => {
  it('names come from the master: trimmed, no repeats, sorted', () => {
    expect(designationNamesFrom([{ name: 'TECH ' }, { name: 'clerk' }, { name: 'CLERK' }, { name: '' }, { name: 'ATTDT' }])).toEqual(['ATTDT', 'clerk', 'TECH']);
    expect(designationNamesFrom(null)).toEqual([]);
  });
  it("a member's own designation stays visible when the master lacks it", () => {
    expect(designationOptionList(['CLERK'], 'OLD ONE')).toEqual(['OLD ONE', 'CLERK']);
    expect(designationOptionList(['CLERK'], 'clerk')).toEqual(['CLERK']);
    expect(designationOptionList(['CLERK'], '')).toEqual(['CLERK']);
  });
});

describe('Designation Master save flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.getDesignations.mockResolvedValue({ success: true, data: ROWS });
    api.createDesignation.mockResolvedValue({ success: true });
    api.updateDesignation.mockResolvedValue({ success: true });
    (window as any).electronAPI = { showMessageBox: vi.fn().mockResolvedValue({ response: 0 }) };
  });

  it('a new code is created after the confirm, and the saved message shows', async () => {
    const { result } = renderHook(() => useDesignationMaster());
    await waitFor(() => expect(result.current.designations.length).toBe(2));
    act(() => { result.current.handleChange('code', ' NEW1 '); result.current.handleChange('name', 'New post'); result.current.handleChange('level', '4x'); });
    expect(result.current.formData.level).toBe('4');
    await act(async () => { await result.current.handleSave(); });
    expect((window as any).electronAPI.showMessageBox).toHaveBeenCalledTimes(1);
    expect(api.createDesignation).toHaveBeenCalledWith({ code: 'NEW1', name: 'New post', level: 4 });
    expect(result.current.notice?.type).toBe('success');
  });

  it('an existing code is updated, not created', async () => {
    const { result } = renderHook(() => useDesignationMaster());
    await waitFor(() => expect(result.current.designations.length).toBe(2));
    act(() => result.current.loadByCode('CLERK'));
    expect(result.current.isExisting).toBe(true);
    expect(result.current.formData.name).toBe('Clerk');
    await act(async () => { await result.current.handleSave(); });
    expect(api.updateDesignation).toHaveBeenCalledTimes(1);
    expect(api.createDesignation).not.toHaveBeenCalled();
  });

  it('answering No saves nothing; a missing name stops before the question', async () => {
    const { result } = renderHook(() => useDesignationMaster());
    await waitFor(() => expect(result.current.designations.length).toBe(2));
    act(() => result.current.handleChange('code', 'X'));
    await act(async () => { await result.current.handleSave(); });
    expect((window as any).electronAPI.showMessageBox).not.toHaveBeenCalled();
    expect(result.current.notice?.type).toBe('error');
    act(() => result.current.handleChange('name', 'Y'));
    (window as any).electronAPI.showMessageBox.mockResolvedValue({ response: 1 });
    await act(async () => { await result.current.handleSave(); });
    expect(api.createDesignation).not.toHaveBeenCalled();
  });

  it('the server refusal text is shown', async () => {
    api.createDesignation.mockResolvedValue({ success: false, message: 'Designation X already exists.' });
    const { result } = renderHook(() => useDesignationMaster());
    await waitFor(() => expect(result.current.designations.length).toBe(2));
    act(() => { result.current.handleChange('code', 'X'); result.current.handleChange('name', 'Y'); });
    await act(async () => { await result.current.handleSave(); });
    expect(result.current.notice).toEqual({ type: 'error', text: 'Designation X already exists.' });
  });
});
