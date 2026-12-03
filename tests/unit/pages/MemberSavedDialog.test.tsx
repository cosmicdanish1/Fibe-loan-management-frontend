import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (s: string) => s }) }));

import { buildSavedSummary } from '../../../src/service/Masters/MemberMaster/utils/savedSummary';
import MemberSavedDialog from '../../../src/service/Masters/MemberMaster/components/MemberSavedDialog';

const payload = {
  prefix: 'Mr', f_name: 'ABEY', m_name: '', l_name: 'GEORGE', sex: 'M', dob: '1968-01-04', age: 58, fathers_name: '',
  desig: 'P ATTDT', dept_name: 'M R D', wingno: 1, officeno: 1, branchmsno: '', pfno: '897654', frs_no: '',
  basic_pay: 19096, gross_salary: '', compulsory_deposit: 200, share_amount: '', cast_category: 'OPEN',
  flg_insured: 'N', insureamt: '', phoneno: '9407986108', email: '', aadharno: '', pan_no: '', present_address: '',
  nominee_name: 'ANNAMMA GEORGE', nominee_relation: 'Mother', nominee_address: 'AS ABOVE', declare_date: '',
  memb_date: '1990-09-05', dor: '2026-01-04', supanuationdate: '', flg_retire: 'N', isactive: 'Y', remarks: '',
};

describe('buildSavedSummary', () => {
  const s = buildSavedSummary({ isNew: false, memberNo: '610020337', p: payload, divisionLabel: 'BHILAI (1)' });
  const row = (section: string, label: string) => s.sections.find((x) => x.title === section)!.rows.find((r) => r[0] === label)![1];

  it('names the member and the state', () => {
    expect(s.name).toBe('Mr ABEY GEORGE');
    expect(s.memberNo).toBe('610020337');
    expect(s.active).toBe(true);
    expect(s.isNew).toBe(false);
  });
  it('groups the record in six sections', () => {
    expect(s.sections.map((x) => x.title)).toEqual(['Personal', 'Work', 'Money', 'Contact and ID', 'Nominee', 'Dates and status']);
  });
  it('shows money in rupees, empty values as a dash, and uninsured as No', () => {
    expect(row('Money', 'Basic pay')).toBe('₹19,096');
    expect(row('Money', 'Monthly contribution')).toBe('—');
    expect(row('Money', 'Insured')).toBe('No');
    expect(row('Work', 'Division / RO')).toBe('BHILAI (1)');
    expect(row('Work', 'Wing / Office no.')).toBe('1 / 1');
    expect(row('Contact and ID', 'Email')).toBe('—');
  });
  it('writes dates the Indian way and an unreadable date as a dash', () => {
    expect(row('Personal', 'Date of birth')).toBe('4/1/1968');
    expect(row('Dates and status', 'Withdrawal date')).toBe('—');
    const bad = buildSavedSummary({ isNew: true, memberNo: '1', p: { ...payload, dob: 'garbage' } });
    expect(bad.sections[0]!.rows.find((r) => r[0] === 'Date of birth')![1]).toBe('—');
  });
  it('says Yes with the amount when insured and Inactive state follows isactive', () => {
    const i = buildSavedSummary({ isNew: true, memberNo: '2', p: { ...payload, flg_insured: 'Y', insureamt: 5000, isactive: 'N' } });
    expect(i.sections.find((x) => x.title === 'Money')!.rows.find((r) => r[0] === 'Insured')![1]).toBe('Yes, ₹5,000');
    expect(i.active).toBe(false);
  });
});

describe('MemberSavedDialog', () => {
  const summary = buildSavedSummary({ isNew: false, memberNo: '610020337', p: payload, divisionLabel: 'BHILAI (1)' });

  it('shows the headline, the member and the groups, and closes on Done', () => {
    const onClose = vi.fn();
    render(<MemberSavedDialog summary={summary} failedUploads={[]} onClose={onClose} />);
    expect(screen.getByText('Member updated')).toBeTruthy();
    expect(screen.getByText('Mr ABEY GEORGE')).toBeTruthy();
    expect(screen.getByText('610020337')).toBeTruthy();
    expect(screen.getByText('Nominee')).toBeTruthy();
    expect(screen.getByText('ANNAMMA GEORGE')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
  });
  it('says registered for a new member', () => {
    render(<MemberSavedDialog summary={{ ...summary, isNew: true }} failedUploads={[]} onClose={() => undefined} />);
    expect(screen.getByText('Member registered')).toBeTruthy();
  });
  it('lists uploads that failed', () => {
    render(<MemberSavedDialog summary={summary} failedUploads={['Profile photo: too large']} onClose={() => undefined} />);
    expect(screen.getByText('Saved, but some uploads failed')).toBeTruthy();
    expect(screen.getByText('Profile photo: too large')).toBeTruthy();
  });
  it('renders nothing when there is no summary', () => {
    render(<MemberSavedDialog summary={null} failedUploads={[]} onClose={() => undefined} />);
    expect(screen.queryByText('Member updated')).toBeNull();
  });
});
