import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Modal } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import PassBookPrinting from '../../../src/service/Reports/PassBookPrinting/page/PassBookPrinting';
import { apiService } from '../../../src/services/api';

// ES-1311: the line reached on the page is saved, not the number of rows printed.
// ES-1312: the ledger rows on each page are sent, and the ledger number never moves back between pages.

const row = (id: number) => ({
  transDate: '2026-08-29', vchrNo: `J${id}`, SH_Dr_Amt: 0, SH_Cr_Amt: 0, SH_Bal_Amt: 0, FD_Dr_Amt: 0, FD_Cr_Amt: id, FD_Bal_Amt: id,
  FRS_Dr_Amt: 0, FRS_Cr_Amt: 0, FRS_Cr_Amt1: 0, maxLedgerId: id, ledgerIds: [id],
});
const book = (ids: number[], lastLineNo: number) => ({
  success: true,
  data: {
    memberDetails: { memberNo: '1', memberName: 'Test', address: '', membershipDate: '', pfNo: '' },
    depositTracking: lastLineNo ? { accountNumber: '1', accountType: 'D', trDate: null, ledgerId: 1, lastLineNo, printedOn: null } : null,
    loanTracking: null, allTracking: [], depositRows: ids.map(row), loanRows: [], totalDepositRows: ids.length, totalLoanRows: 0,
  },
});

const printed = vi.fn();

const print = async (ids: number[], lastLineNo: number) => {
  vi.spyOn(apiService, 'getPassBookPrinting').mockResolvedValue(book(ids, lastLineNo) as any);
  const track = vi.spyOn(apiService, 'updatePassbookTracking').mockResolvedValue({ success: true } as any);
  render(<MemoryRouter><PassBookPrinting /></MemoryRouter>);
  fireEvent.change(document.querySelector('#pbp-member')!, { target: { value: '1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
  const details = screen.getByRole('button', { name: 'Print details' });
  await waitFor(() => expect((details as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(details);
  fireEvent.click(await screen.findByRole('button', { name: 'Print' }));
  return track;
};

describe('Pass Book Printing: what is remembered after a print', () => {
  beforeEach(() => {
    localStorage.clear();
    printed.mockReset().mockResolvedValue({ success: true });
    (window as any).electronAPI = { passbookPrint: printed };
  });
  afterEach(() => { delete (window as any).electronAPI; vi.restoreAllMocks(); });

  it('3 rows below 5 used lines are saved as line 8, not 3', async () => {
    const track = await print([11, 12, 13], 5);
    await waitFor(() => expect(track).toHaveBeenCalledTimes(1));
    expect(track).toHaveBeenCalledWith('1', 'D', 13, 8, [11, 12, 13]);
  });

  it('a second page starts at the top, and a lower ledger number on it does not move the mark back', async () => {
    const ids = [...Array.from({ length: 18 }, (_, i) => 100 + i), 50, 51];
    // the operator flips the book and presses Continue printing
    const flip = vi.spyOn(Modal, 'confirm').mockImplementation(((cfg: any) => { void cfg.onOk?.(); return {} as any; }) as any);
    const track = await print(ids, 2);
    await waitFor(() => expect(track).toHaveBeenCalledTimes(2));
    expect(flip).toHaveBeenCalledTimes(1);
    expect(track.mock.calls[0]!.slice(2, 4)).toEqual([117, 20]);
    expect(track.mock.calls[1]!.slice(2)).toEqual([117, 2, [50, 51]]);
  });
});
