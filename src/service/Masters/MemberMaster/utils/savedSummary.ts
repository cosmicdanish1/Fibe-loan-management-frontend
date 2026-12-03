// What the "member saved" pop-up shows: the saved record in plain groups of label and value.

export interface SummarySection { title: string; rows: [string, string][] }
export interface SavedSummary {
  isNew: boolean;
  memberNo: string;
  name: string;
  active: boolean;
  sections: SummarySection[];
}

const DASH = '—';
const money = (v: unknown) => (v ? `₹${Number(v).toLocaleString('en-IN')}` : DASH);
const date = (v: unknown) => {
  if (!v) return DASH;
  const d = new Date(v as string);
  return isNaN(d.getTime()) ? DASH : d.toLocaleDateString('en-IN');
};
const text = (v: unknown) => (v === null || v === undefined || v === '' ? DASH : String(v));

/** `p` is the payload that was sent to the server (snake_case member_master columns). */
export function buildSavedSummary(opts: { isNew: boolean; memberNo: string; p: any; divisionLabel?: string }): SavedSummary {
  const { p } = opts;
  const name = [p.prefix, p.f_name, p.m_name, p.l_name].filter(Boolean).join(' ');
  return {
    isNew: opts.isNew,
    memberNo: opts.memberNo,
    name,
    active: p.isactive === 'Y',
    sections: [
      { title: 'Personal', rows: [
        ['Gender', p.sex === 'F' ? 'Female' : 'Male'],
        ['Date of birth', date(p.dob)],
        ['Age', text(p.age)],
        ['Father name', text(p.fathers_name)],
        ['Cast category', text(p.cast_category)],
      ] },
      { title: 'Work', rows: [
        ['Designation', text(p.desig)],
        ['Department', text(p.dept_name)],
        ['Division / RO', text(opts.divisionLabel)],
        ['Wing / Office no.', `${text(p.wingno)} / ${text(p.officeno)}`],
        ['Branch', text(p.branchmsno)],
        ['PF / SR no.', text(p.pfno)],
        ['FRS no.', text(p.frs_no)],
      ] },
      { title: 'Money', rows: [
        ['Basic pay', money(p.basic_pay)],
        ['Monthly contribution', money(p.gross_salary)],
        ['Compulsory deposit', money(p.compulsory_deposit)],
        ['Share amount', money(p.share_amount)],
        ['Insured', p.flg_insured === 'Y' ? `Yes, ${money(p.insureamt)}` : 'No'],
      ] },
      { title: 'Contact and ID', rows: [
        ['Mobile', text(p.phoneno)],
        ['Email', text(p.email)],
        ['Aadhaar no.', text(p.aadharno)],
        ['PAN no.', text(p.pan_no)],
        ['Address', text(p.present_address)],
      ] },
      { title: 'Nominee', rows: [
        ['Name', text(p.nominee_name)],
        ['Relation', text(p.nominee_relation)],
        ['Address', text(p.nominee_address)],
        ['Declaration date', date(p.declare_date)],
      ] },
      { title: 'Dates and status', rows: [
        ['Membership date', date(p.memb_date)],
        ['Retirement date', date(p.dor)],
        ['Withdrawal date', date(p.supanuationdate)],
        ['Retired', p.flg_retire === 'Y' ? 'Yes' : 'No'],
        ['Remarks', text(p.remarks)],
      ] },
    ],
  };
}
