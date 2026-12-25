import React, { useState, useCallback } from 'react';
import { isFailure, notifyError } from '@/utils/dialog';
import { message } from 'antd';
import { FileText, Search, RotateCcw, Printer, CheckCircle, XCircle, User } from 'lucide-react';
import { apiService } from '../../../../../services/api';
import dayjs from 'dayjs';
import { memberFromWindow } from '@/utils/windowMember';
import { ReportShell, ParamCard, ReportEmpty } from '../../../../../components/reports/views/ReportShell';
import { useReportFailure } from '@/components/reports/views/useReportFailure';
import MemberField from '../../../../../components/shared/kit/MemberField';
import './loanNilCertificate.css';

const printCertificateHtml = (html: string) => {
  const doc = `<html><head><style>
    @page{size:portrait;margin:15mm}
    body{font-family:Arial,sans-serif;font-size:12px}
    .certificate-border{border:3px double #10b981;padding:24px;border-radius:8px}
    .text-emerald{color:#059669}
    .text-red{color:#dc2626}
    b{font-weight:700}
  </style></head><body>${html}</body></html>`;
  const iframe = document.createElement('iframe');
  iframe.style.display = 'none';
  document.body.appendChild(iframe);
  iframe.contentDocument!.open();
  iframe.contentDocument!.write(doc);
  iframe.contentDocument!.close();
  setTimeout(() => iframe.contentWindow!.print(), 100);
  setTimeout(() => document.body.removeChild(iframe), 1500);
};

const LoanNilCertificate: React.FC = () => {
  const [memberNo, setMemberNo] = useState<string>(() => memberFromWindow());
  const [memberName, setMemberName] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const { failure, reportFail, reportFilter } = useReportFailure(loading);
  const [certificateData, setCertificateData] = useState<any>(null);

  const [societyInfo] = useState({
    name: 'Espat Karmchari Co-Operative Credit Society Limited.',
    address: 'Avenue A, Sahakari Sadan, Sector-6, AT Post:Bhilai Nagar,Dist:DURG-490006',
    regNo: 'A.R/DRG/1796',
    tel: '0788-2298736'
  });

  const handleMemberSelect = useCallback((member: any) => {
    setMemberNo(member.memberNo || member.mbno || '');
    setMemberName(member.memberName || member.name || '');
  }, []);

  const handleGenerate = useCallback(async () => {
    if (!memberNo.trim()) {
      reportFilter('Please enter Member Number');
      return;
    }

    setLoading(true);
    try {
      const response = await apiService.get(`/reports/loan-nil-certificate/${memberNo}`);
      if (isFailure(response)) { await notifyError(response, 'load the loan nil certificate'); return; }
      const data = (response as any).data || response;

      if (data && data.memberNo) {
        setCertificateData(data);
        // ES-896: the name box always follows the member that was loaded (it kept the previous member's name)
        if (data.memberName) setMemberName(data.memberName);
        if (!data.isNil) {
          message.warning('Member has active outstanding loans');
        } else {
          message.success('Certificate generated — No active loans');
        }
      } else {
        setCertificateData(null);
        reportFail('Member not found or failed to generate certificate');
      }
    } catch {
      reportFail('Failed to generate certificate');
      setCertificateData(null);
    } finally {
      setLoading(false);
    }
  }, [memberNo, memberName]);

  const handleReset = useCallback(() => {
    setMemberNo('');
    setMemberName('');
    setCertificateData(null);
  }, []);

  const handlePrint = useCallback(() => {
    // ES-896: a nil certificate can only be printed when nothing is outstanding
    if (!certificateData || !certificateData.isNil) return;
    const certHtml = document.querySelector('.certificate-border')?.outerHTML || '';
    printCertificateHtml(certHtml);
  }, [certificateData]);

  return (
    <ReportShell askKey="REPORT_LOAN_NIL_CERTIFICATE" error={failure} onRetry={() => handleGenerate()} retrying={loading}
      className="loannil-page aw-calm"
      title="Loan Nil Certificate"
      desc="No-objection certificate: no outstanding loan"
      actions={
        <>
          <button type="button" className="aw-btn aw-btn-ghost" onClick={handleReset}><RotateCcw size={14} /> Reset</button>
          <button type="button" className="aw-btn aw-btn-secondary" onClick={handlePrint} disabled={!certificateData || !certificateData.isNil} title={certificateData && !certificateData.isNil ? 'The member has outstanding loans: a nil certificate cannot be printed' : undefined}><Printer size={14} /> Print</button>
        </>
      }
      aside={
        <ParamCard title="Certificate" icon={<User size={14} />}>
          <div>
            <label className="aw-label" htmlFor="ln-member">Member No.</label>
            <MemberField id="ln-member" value={memberNo} onChange={setMemberNo} onSelect={handleMemberSelect} onSubmit={() => handleGenerate()} />
          </div>
          <input className="aw-input" value={memberName} readOnly placeholder="Member name" aria-label="Member name" />
          <button type="button" className="aw-btn aw-btn-primary" onClick={() => handleGenerate()} disabled={loading} style={{ width: '100%' }}>
            <Search size={14} className={loading ? 'aw-spin' : undefined} /> {loading ? 'Loading…' : 'Generate'}
          </button>
        </ParamCard>
      }
      footerLeft="Loan Nil Certificate"
      footerRight={memberNo ? `Member ${memberNo}` : ''}
    >
      {certificateData ? (
        <section className="aw-card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="aw-main-head">
            <span className="aw-card-title">Loan Nil Certificate</span>
            <span className="aw-meta">Member: {memberNo || 'N/A'}</span>
          </div>
          <div style={{ padding: 'var(--aw-pad)', overflow: 'auto' }}>
            {/* This markup is also what gets printed: style it in loanNilCertificate.css, never inline. */}
                    <div className="certificate-border">
                      <div className="ln-head">
                        <h2>{societyInfo.name}</h2>
                        <p className="ln-quiet">{societyInfo.address}</p>
                        <p className="ln-quiet ln-reg">Reg No: {societyInfo.regNo} | Tel: {societyInfo.tel}</p>
                      </div>

                      <div className="ln-name">
                        <h3>Loan Nil Certificate</h3>
                      </div>

                      <div className="ln-body">
                        <p><span className="ln-strong">Certificate No:</span> LNC-{certificateData.memberNo}-{dayjs().format('YYYYMMDD')}</p>
                        <p><span className="ln-strong">Date:</span> {dayjs().format('DD-MMM-YYYY')}</p>
                        
                        <div className="ln-box is-text">
                          <p>
                            This is to certify that <span className="ln-ok">{certificateData.memberName}</span>,
                            Member No: <span className="ln-strong">{certificateData.memberNo}</span>,
                            {!certificateData.isNil ? (
                              <span className="ln-due"> has active loan(s) with outstanding balance.</span>
                            ) : (
                              <span className="ln-ok"> has no outstanding loan balance with our society as on {dayjs().format('DD-MMM-YYYY')}.</span>
                            )}
                          </p>
                        </div>

                        {!certificateData.isNil && certificateData.outstandingLoans && (
                          <div className="ln-box is-due">
                            <h4><XCircle size={16} /> Outstanding Loans:</h4>
                            {certificateData.outstandingLoans.map((loan: any, idx: number) => {
                              const dueBits = [
                                loan.balance > 0 ? `Principal: ₹${(loan.balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : null,
                                loan.interestDue > 0 ? `Interest: ₹${(loan.interestDue || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : null,
                                loan.penalDue > 0 ? `Penal: ₹${(loan.penalDue || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : null,
                              ].filter(Boolean).join(' | ');
                              return (
                                <div key={idx} className="ln-loan">• {loan.headName} (Case: {loan.headCode}) — {dueBits}</div>
                              );
                            })}
                          </div>
                        )}

                        {certificateData.isNil && (
                          <div className="ln-box">
                            <h4><CheckCircle size={16} /> No Outstanding Loans</h4>
                            <p>This member has cleared all loan obligations.</p>
                          </div>
                        )}

                        <div className="ln-signs">
                          <div>
                            <div className="ln-sign"><p>Authorized Signatory</p></div>
                          </div>
                          <div>
                            <div className="ln-sign"><p>Manager</p></div>
                          </div>
                        </div>

                        <p className="ln-foot">This is a computer-generated certificate</p>
                      </div>
                    </div>
          </div>
        </section>
      ) : (
        <ReportEmpty icon={<FileText size={34} />} title={loading ? 'Loading…' : 'No Certificate'} hint="Enter member number and generate certificate" />
      )}
    </ReportShell>
  );
};

export default LoanNilCertificate;
