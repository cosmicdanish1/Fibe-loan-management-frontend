import React from 'react';
import TabNavigation from '../components/tabs/TabNavigation';
import LoanDetailsTab from '../components/tabs/LoanDetailsTab';
import NomineeDetailsTab from '../components/tabs/NomineeDetailsTab';
import LoanAgainstRdTab from '../components/tabs/LoanAgainstRdTab';
import { useLoanApplication } from '../hooks';
import type { LoanDetails, NomineeDetail } from '../types';
import { API_ROUTES, API_BASE_URL, getApiBaseUrl } from '../../../../../services/apiVersionConfig';
import { usePageToolbarActions } from '../../../../../utils/pageToolbarActions';
import { localISODate } from '../../../../../utils/dates';
import { apiService } from '../../../../../services/api';
import { useTranslation } from 'react-i18next';
import { defaultLoanAmountFromEligibility } from '../utils/utilsloanApplication';
import KovaAsk from '../../../../Utility/KovaAI/components/KovaAsk';

interface LoanEligibilityStatus {
  isEligible: boolean;
  loanAmount: number;

  existingOutstanding: number;
  totalExposure: number;
  maxLimit: number;
  withinMaxLimit: boolean;

  rdPct: number;
  requiredRd: number;
  currentRd: number;
  rdShortfall: number;

  sharePct: number;
  requiredShare: number;
  currentShare: number;
  shareShortfall: number;

  totalShortfall: number;
  netDisbursement: number;

  message?: string;

  // Loan Against RD (ELN) only
  rdBacked?: boolean;
  totalRd?: number;
  lockedRd?: number;
  freeRd?: number;
  maxLoanAmount?: number;
}

// Legacy "no date" placeholder (1900-01-01) and empty values show as N/A
const formatRetireDate = (value: any, empty = 'N/A'): string => {
  if (!value) return empty;
  const d = new Date(value);
  if (isNaN(d.getTime()) || d.getFullYear() <= 1901) return empty;
  return d.toLocaleDateString();
};

const LoanApplication: React.FC = () => {
  const { t } = useTranslation();
  const {
    state,
    setActiveTab,
    updateLoanDetails,
    updateNomineeDetails,
  } = useLoanApplication();

  // State for selected member data
  const [selectedMember, setSelectedMember] = React.useState<any>(null);
  const [memberLoanCases, setMemberLoanCases] = React.useState<any[]>([]);
  const [isLoadingLoanCases, setIsLoadingLoanCases] = React.useState(false);
  const [, setLookupTarget] = React.useState<'memberNo' | 'surety1' | 'surety2'>('memberNo');

  // Surety rows managed as local state (simpler, guaranteed re-render)
  const [suretyRows, setSuretyRows] = React.useState([
    { mbNo: '', name: '', netSalary: '', dateOfRetire: '', officeName: '', address: '' },
    { mbNo: '', name: '', netSalary: '', dateOfRetire: '', officeName: '', address: '' },
  ]);

  const latestLoanAmountRef = React.useRef<string>('');
  latestLoanAmountRef.current = state.loanDetails.loanAmount;

  // --- Loan Eligibility State ---
  const [eligibilityStatus, setEligibilityStatus] = React.useState<LoanEligibilityStatus | null>(null);
  const [isCheckingEligibility, setIsCheckingEligibility] = React.useState(false);
  const eligibilityDebounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  // The application is dated by this window's Date setting (Day End > Date settings: the working date by default, as in
  // legacy). The date shown is the one the server will use; it can not be edited here and the server ignores any date sent.
  const applicationDateRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    let alive = true;
    apiService.getPostingDate('LOAN_APP').then((res: any) => {
      const d = res?.data?.date ?? res?.data?.data?.date;
      if (alive && res?.success && typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
        applicationDateRef.current = d;
        updateLoanDetails('applDate', d as any);
      }
    }).catch(() => undefined);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ES-1243: choosing Emergency / Regular pre-fills the Loan Amount with the room left under the type's Max Amount
  // (Business Rules card). Once per member + type: an amount the user typed, or cleared, is never overwritten.
  const prefilledKeyRef = React.useRef<string>('');
  React.useEffect(() => {
    const memberNo = state.loanDetails.memberNo;
    const typeCode = (state.loanDetails.loanType || '').toUpperCase();
    if (!memberNo || !['RLN', 'ALN'].includes(typeCode)) {
      prefilledKeyRef.current = '';
      return;
    }
    const key = `${memberNo}|${typeCode}`;
    if (prefilledKeyRef.current === key) return;
    let stale = false;
    (async () => {
      try {
        const base = await getApiBaseUrl();
        const token = localStorage.getItem('accessToken');
        const resp = await fetch(`${base}/loans/eligibility/${memberNo}?amount=0&loanType=${typeCode}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!resp.ok || stale) return;
        const result = await resp.json();
        const def = defaultLoanAmountFromEligibility(result.data || result);
        prefilledKeyRef.current = key;
        if (def && !stale && !(parseFloat(latestLoanAmountRef.current) > 0)) {
          updateLoanDetails('loanAmount', def as any);
        }
      } catch (err) {
        console.error('Failed to load the default loan amount:', err);
      }
    })();
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.loanDetails.memberNo, state.loanDetails.loanType]);

  React.useEffect(() => {
    const amount = parseFloat(state.loanDetails.loanAmount) || 0;
    const memberNo = state.loanDetails.memberNo;
    const loanType = state.loanDetails.loanType;

    // Loan Against RD (ELN) is limited by the member's own RD, so its figures are
    // read as soon as a member is chosen (amount may still be empty) to show the
    // largest loan allowed. Regular and Emergency loans are checked once an amount
    // is entered, so the RD / Share shortfall is shown before saving.
    const typeCode = (loanType || '').toUpperCase();
    const isEln = typeCode === 'ELN';
    if (!memberNo || !['RLN', 'ALN', 'ELN'].includes(typeCode) || (!isEln && amount <= 0)) {
      setEligibilityStatus(null);
      setIsCheckingEligibility(false);
      return;
    }

    if (eligibilityDebounceRef.current) clearTimeout(eligibilityDebounceRef.current);

    // A slow answer for an older amount must never replace the answer for the amount now typed: when the inputs change
    // (or the window closes) this run is marked stale and its answer is dropped.
    let stale = false;

    setIsCheckingEligibility(true);
    eligibilityDebounceRef.current = setTimeout(async () => {
      try {
        const base = await getApiBaseUrl();
        const token = localStorage.getItem('accessToken');
        const resp = await fetch(`${base}/loans/eligibility/${memberNo}?amount=${amount}&loanType=${loanType}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (resp.ok) {
          const result = await resp.json();
          const data = result.data || result;
          if (!stale) setEligibilityStatus(data);
        } else if (!stale) {
          setEligibilityStatus(null);
        }
      } catch (err) {
        console.error('Failed to check loan eligibility:', err);
        if (!stale) setEligibilityStatus(null);
      } finally {
        if (!stale) setIsCheckingEligibility(false);
      }
    }, 500);

    return () => {
      stale = true;
      if (eligibilityDebounceRef.current) clearTimeout(eligibilityDebounceRef.current);
    };
  }, [state.loanDetails.loanAmount, state.loanDetails.memberNo, state.loanDetails.loanType]);

  // Ref updated synchronously so IPC handler always reads the latest target
  const lookupTargetRef = React.useRef<'memberNo' | 'surety1' | 'surety2'>('memberNo');

  const setLookupTargetSync = (target: 'memberNo' | 'surety1' | 'surety2') => {
    lookupTargetRef.current = target;
    setLookupTarget(target);
  };

  const updateSuretyRowLocal = (idx: number, data: Partial<typeof suretyRows[0]>) => {
    setSuretyRows(prev => {
      const next = [...prev];
      // merge of a full row and a partial patch is a full row; TS cannot see that under exactOptionalPropertyTypes
      next[idx] = { ...next[idx], ...data } as (typeof prev)[number];
      return next;
    });
  };

  // Fetch real loan balances from member_balances after member is selected
  const fetchMemberBalances = async (memberNo: string) => {
    try {
      const url = `${await getApiBaseUrl()}/loans/member/${memberNo}/balances`;
      const token = localStorage.getItem('accessToken');
      const resp = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (resp.ok) {
        const json = await resp.json();
        const b = json.data || json;
        setSelectedMember((prev: any) => prev ? {
          ...prev,
          regularLoanBal: String(b.regularLoanBal ?? 0),
          emergencyLoanBal: String(b.emergencyLoanBal ?? 0),
          shareBalance: String(b.shareBalance ?? 0),
        } : prev);
      }
    } catch (e) {
      console.warn('[LoanApp] fetchMemberBalances failed:', e);
    }
  };

  // Function to fetch member's loan cases
  const fetchMemberLoanCases = async (memberNo: string) => {
    if (!memberNo) {
      console.log('⚠️ FRONTEND: fetchMemberLoanCases called with empty memberNo');
      return;
    }

    console.log(`📤 FRONTEND: Fetching loan cases for member ${memberNo}...`);
    setIsLoadingLoanCases(true);
    try {
      const endpoint = API_ROUTES.loans.memberCases(memberNo);
      const url = `${await getApiBaseUrl()}${endpoint}`;
      console.log('Fetch URL:', url);

      const token = localStorage.getItem('accessToken');
      const response = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      console.log('Response status:', response.status);

      if (response.ok) {
        const result = await response.json();
        console.log(`✅ FRONTEND: Fetched response:`, result);

        // Extract the data array from the response
        const loanCases = result.data || result || [];
        console.log(`✅ FRONTEND: Extracted ${loanCases.length} loan cases:`, loanCases);
        setMemberLoanCases(loanCases);
      } else {
        console.error('❌ FRONTEND: Failed to fetch loan cases, status:', response.status);
        setMemberLoanCases([]);
      }
    } catch (error) {
      console.error('❌ FRONTEND: Error fetching loan cases:', error);
      setMemberLoanCases([]);
    } finally {
      setIsLoadingLoanCases(false);
    }
  };

  // Listen for member selection from lookup window
  React.useEffect(() => {
    if (window.electronAPI) {
      const handleMemberSelected = async (_event: any, memberData: any) => {
        const target = lookupTargetRef.current;
        console.log('[LoanApp] member-selected fired. target:', target, 'memberData:', memberData);

        if (target === 'surety1' || target === 'surety2') {
          const no = memberData.memberNo || memberData.mbno || '';
          const name = memberData.memberName || memberData.name || '';
          const idx = target === 'surety1' ? 0 : 1;
          console.log('[LoanApp] Surety branch hit. idx:', idx, 'no:', no, 'name:', name);

          // Immediately show MB No + Name from lookup data
          updateLoanDetails(target as any, no);
          updateLoanDetails(`${target}Name` as any, name);
          updateSuretyRowLocal(idx, {
            mbNo: no,
            name,
            officeName: memberData.officeName || '',
          });

          // Enrich with full details from API in background
          try {
            const endpoint = API_ROUTES.members.details(no);
            const token = localStorage.getItem('accessToken');
            const resp = await fetch(`${await getApiBaseUrl()}${endpoint}`, {
              headers: token ? { Authorization: `Bearer ${token}` } : {},
            });
            if (resp.ok) {
              const result = await resp.json();
              const d = result.data || result;
              const fullName = d.fullname || `${d.f_name || ''} ${d.m_name || ''} ${d.l_name || ''}`.trim() || name;
              updateLoanDetails(`${target}Name` as any, fullName);
              updateSuretyRowLocal(idx, {
                mbNo: no,
                name: fullName,
                netSalary: d.basic_pay || '',
                dateOfRetire: formatRetireDate(d.dor, ''),
                officeName: d.office_name || memberData.officeName || '',
                address: d.present_address || d.permanent_address || '',
              });
            }
          } catch (e) {
            console.warn('[LoanApp] Surety enrichment fetch failed:', e);
          }
          return;
        }

        try {
          // Fetch detailed member information
          console.log(`🔍 Fetching detailed member info for: ${memberData.memberNo}`);
          const endpoint = API_ROUTES.members.details(memberData.memberNo);
          const token = localStorage.getItem('accessToken');
          const response = await fetch(`${await getApiBaseUrl()}${endpoint}`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });

          if (response.ok) {
            const result = await response.json();
            console.log('✅ Member details response:', result);

            // Extract member details from wrapped response
            const memberDetails = result.data || result;

            if (memberDetails && memberDetails.mbno) {
              // Map the detailed member data to the expected format
              const enrichedMemberData = {
                memberNo: memberDetails.mbno,
                name: memberDetails.fullname || `${memberDetails.f_name || ''} ${memberDetails.m_name || ''} ${memberDetails.l_name || ''}`.trim(),
                officeNo: memberDetails.officeno,
                wingNo: memberDetails.wingno,
                officeName: memberDetails.office_name,
                basicPay: memberDetails.basic_pay || '0',
                dateOfRetire: formatRetireDate(memberDetails.dor),
                shareBalance: '0', // Will be fetched separately if needed
                regularLoanBal: '0', // Will be fetched separately if needed
                emergencyLoanBal: '0', // Will be fetched separately if needed
                designation: memberDetails.desig,
                pfNo: memberDetails.pfno,
                presentAddress: memberDetails.present_address,
                permanentAddress: memberDetails.permanent_address,
                age: memberDetails.age,
                dob: memberDetails.dob,
                nomineeName: memberDetails.nominee_name,
                nomineeAddress: memberDetails.nominee_address,
                nomineeRelation: memberDetails.nominee_relation,
                isActive: memberDetails.isactive === 'Y',
                isRetired: memberDetails.flg_retire === 'Y'
              };

              console.log('✅ Enriched member data:', enrichedMemberData);

              // Store the enriched member data
              setSelectedMember(enrichedMemberData);

              // Update the member number in loan details
              updateLoanDetails('memberNo', enrichedMemberData.memberNo);

              // Fetch real loan balances (member_balances) and loan cases in parallel
              fetchMemberBalances(enrichedMemberData.memberNo);
              fetchMemberLoanCases(enrichedMemberData.memberNo);

              // Auto-populate Nominee Details if available
              if (enrichedMemberData.nomineeName) {
                console.log('✅ Auto-populating nominee details');
                // We update the first nominee row (index 0)
                updateNomineeDetails(0, 'name', enrichedMemberData.nomineeName);
                if (enrichedMemberData.nomineeAddress) {
                  updateNomineeDetails(0, 'address', enrichedMemberData.nomineeAddress);
                }
                if (enrichedMemberData.nomineeRelation) {
                  updateNomineeDetails(0, 'relation', enrichedMemberData.nomineeRelation);
                }
                // Age is not typically in member master, so we leave it for manual entry or calculate if DOB available (future improvement)
              }
            } else {
              console.warn('⚠️ Member details not found, using basic lookup data');
              // Fallback to basic lookup data
              setSelectedMember({
                memberNo: memberData.memberNo,
                name: memberData.memberName,
                officeNo: memberData.officeNo,
                wingNo: memberData.wingNo,
                officeName: memberData.officeName,
                basicPay: '0',
                dateOfRetire: 'N/A',
                shareBalance: '0',
                regularLoanBal: '0',
                emergencyLoanBal: '0'
              });
              updateLoanDetails('memberNo', memberData.memberNo);
              fetchMemberLoanCases(memberData.memberNo);
            }
          } else {
            console.error('❌ Failed to fetch member details:', response.status);
            // Fallback to basic lookup data
            setSelectedMember({
              memberNo: memberData.memberNo,
              name: memberData.memberName,
              officeNo: memberData.officeNo,
              wingNo: memberData.wingNo,
              officeName: memberData.officeName,
              basicPay: '0',
              dateOfRetire: 'N/A',
              shareBalance: '0',
              regularLoanBal: '0',
              emergencyLoanBal: '0'
            });
            updateLoanDetails('memberNo', memberData.memberNo);
            fetchMemberLoanCases(memberData.memberNo);
          }
        } catch (error) {
          console.error('❌ Error fetching member details:', error);
          // Fallback to basic lookup data
          setSelectedMember({
            memberNo: memberData.memberNo,
            name: memberData.memberName,
            officeNo: memberData.officeNo,
            wingNo: memberData.wingNo,
            officeName: memberData.officeName,
            basicPay: '0',
            dateOfRetire: 'N/A',
            shareBalance: '0',
            regularLoanBal: '0',
            emergencyLoanBal: '0'
          });
          updateLoanDetails('memberNo', memberData.memberNo);
          fetchMemberLoanCases(memberData.memberNo);
        }
      };

      // Subscribe to member-selected events
      window.electronAPI.ipcRenderer?.on('member-selected', handleMemberSelected);

      // Cleanup on unmount
      return () => {
        window.electronAPI.ipcRenderer?.removeListener?.('member-selected', handleMemberSelected);
      };
    }
  }, [updateLoanDetails]);

  // Type assertions for the update functions to match expected prop types
  const handleLoanDetailsChange = (field: string | number | symbol, value: string) => {
    updateLoanDetails(field as keyof LoanDetails, value);
  };

  const handleNomineeDetailsChange = (details: NomineeDetail[]) => {
    // Update nominee details through the hook
    details.forEach((detail, index) => {
      Object.entries(detail).forEach(([key, value]) => {
        if (key !== 'id') {
          updateNomineeDetails(index, key as keyof NomineeDetail, value as string);
        }
      });
    });
  };

  const resetAll = () => {
    updateLoanDetails('memberNo', '');
    updateLoanDetails('loanType', '');
    updateLoanDetails('loanCaseNo', '');
    updateLoanDetails('loanAmount', '');
    updateLoanDetails('formNumber', '');
    updateLoanDetails('reason', '');
    updateLoanDetails('applDate', (applicationDateRef.current ?? localISODate()) as any);
    setSelectedMember(null);
    setMemberLoanCases([]);
    setEligibilityStatus(null);
    setIsCheckingEligibility(false);
    setSuretyRows([
      { mbNo: '', name: '', netSalary: '', dateOfRetire: '', officeName: '', address: '' },
      { mbNo: '', name: '', netSalary: '', dateOfRetire: '', officeName: '', address: '' },
    ]);
  };

  // State for loading
  const [isSaving, setIsSaving] = React.useState(false);
  // ES-800: a retired member can only be given a loan on an override (administrator / Transaction Auth) with a reason
  const [retirePrompt, setRetirePrompt] = React.useState<{ message: string; reason: string } | null>(null);

  const handleSave = async (overrideReasonArg?: unknown) => {
    const overrideReason = typeof overrideReasonArg === 'string' ? overrideReasonArg.trim() : '';
    // Prevent duplicate submissions
    if (isSaving) {
      console.log('⚠️ Save already in progress, ignoring duplicate click');
      return;
    }

    console.log('=== FRONTEND: Save Button Clicked ===');
    console.log('Current state:', state);
    console.log('Selected member:', selectedMember);

    // Validate required fields
    if (!state.loanDetails.memberNo) {
      console.error('❌ Validation failed: No member number');
      if (window.electronAPI?.showMessageBox) {
        window.electronAPI.showMessageBox({
          type: 'warning',
          title: t('Input Validation Error'),
          message: 'Member Selection Required',
          detail: 'Please select a member before saving the application.',
          buttons: ['OK']
        });
      }
      return;
    }
    if (!state.loanDetails.loanType) {
      console.error('❌ Validation failed: No loan type');
      if (window.electronAPI?.showMessageBox) {
        window.electronAPI.showMessageBox({
          type: 'warning',
          title: t('Input Validation Error'),
          message: 'Loan Type Required',
          detail: 'Please select a valid loan type.',
          buttons: ['OK']
        });
      }
      return;
    }
    // Plain decimal only: rejects negatives, text, exponent forms (1e5), signs and more than 2 decimals
    const rawLoanAmount = String(state.loanDetails.loanAmount ?? '').trim();
    const loanAmountOk = /^\d+(\.\d{1,2})?$/.test(rawLoanAmount) && parseFloat(rawLoanAmount) > 0;
    if (!loanAmountOk) {
      console.error('❌ Validation failed: No loan amount');
      if (window.electronAPI?.showMessageBox) {
        window.electronAPI.showMessageBox({
          type: 'warning',
          title: t('Input Validation Error'),
          message: 'Loan Amount Required',
          detail: 'Please enter a valid loan amount greater than zero (digits and up to 2 decimals only).',
          buttons: ['OK']
        });
      }
      return;
    }
    if (!state.loanDetails.reason || !state.loanDetails.reason.trim()) {
      console.error('❌ Validation failed: No reason');
      if (window.electronAPI?.showMessageBox) {
        window.electronAPI.showMessageBox({
          type: 'warning',
          title: t('Input Validation Error'),
          message: 'Loan Purpose Required',
          detail: 'Please enter the reason for this loan application.',
          buttons: ['OK']
        });
      }
      return;
    }

    // Regular Loan max-limit check. An RD/Share shortfall does NOT block the
    // application — it is withheld from the disbursement instead (confirmed
    // below), so only a genuine over-limit breach stops the save here.
    if (eligibilityStatus && !eligibilityStatus.isEligible) {
      const isRd = !!eligibilityStatus.rdBacked;
      const detail = isRd
        ? (eligibilityStatus.message || 'This loan is above what the member\'s RD allows.')
        : `Total regular loan exposure exceeds the permitted maximum.\n\n` +
          `Existing Regular Outstanding : ₹${eligibilityStatus.existingOutstanding.toLocaleString('en-IN')}\n` +
          `New Loan Requested           : ₹${eligibilityStatus.loanAmount.toLocaleString('en-IN')}\n` +
          `Total Exposure               : ₹${eligibilityStatus.totalExposure.toLocaleString('en-IN')}\n` +
          `Maximum Limit                : ₹${eligibilityStatus.maxLimit.toLocaleString('en-IN')}`;

      if (window.electronAPI?.showMessageBox) {
        await window.electronAPI.showMessageBox({
          type: 'error',
          title: t('Loan Eligibility Failed'),
          message: isRd ? 'Cannot Save — Above The Loan Against RD Limit' : 'Cannot Save — Maximum Regular Loan Limit Exceeded',
          detail,
          buttons: ['OK'],
          defaultId: 0,
        });
      } else {
        alert('❌ ' + t('Eligibility Failed {{1}}', { 1: detail }));
      }
      return;
    }

    // Shortfall is allowed to proceed, but the user should know the member
    // will receive less than the sanctioned amount before they commit.
    if (eligibilityStatus && eligibilityStatus.totalShortfall > 0) {
      const detail =
        `The member is short of the RD / Share Value requirement. The shortfall will be ` +
        `withheld from the disbursement — it is NOT added to the loan.\n\n` +
        `Share : Current ₹${eligibilityStatus.currentShare.toLocaleString('en-IN')} / Required ₹${eligibilityStatus.requiredShare.toLocaleString('en-IN')}` +
        (eligibilityStatus.shareShortfall > 0 ? ` (Shortfall ₹${eligibilityStatus.shareShortfall.toLocaleString('en-IN')})` : '') +
        `\nRD    : Current ₹${eligibilityStatus.currentRd.toLocaleString('en-IN')} / Required ₹${eligibilityStatus.requiredRd.toLocaleString('en-IN')}` +
        (eligibilityStatus.rdShortfall > 0 ? ` (Shortfall ₹${eligibilityStatus.rdShortfall.toLocaleString('en-IN')})` : '') +
        `\n\nTotal Withheld : ₹${eligibilityStatus.totalShortfall.toLocaleString('en-IN')}` +
        `\nNet Payable    : ₹${eligibilityStatus.netDisbursement.toLocaleString('en-IN')}`;

      if (window.electronAPI?.showMessageBox) {
        const res = await window.electronAPI.showMessageBox({
          type: 'warning',
          title: t('RD / Share Shortfall'),
          message: 'Shortfall Will Be Withheld From Disbursement',
          detail,
          buttons: ['Continue', 'Cancel'],
          defaultId: 0,
          cancelId: 1,
        });
        if ((res as any)?.response === 1) return;
      }
    }

    console.log('✅ All validations passed');

    setIsSaving(true);

    try {
      let finalLoanCaseNo = state.loanDetails.loanCaseNo;

      // Prepare loan data for backend
      const loanApplicationData = {
        memberNo: state.loanDetails.memberNo,
        loanType: state.loanDetails.loanType,
        loanCaseNo: finalLoanCaseNo, // Can be empty - backend will generate
        loanAmount: parseFloat(rawLoanAmount).toFixed(2), // clean numeric string
        reason: state.loanDetails.reason,
        applDate: state.loanDetails.applDate,
        formNumber: state.loanDetails.formNumber,
        surety1: state.loanDetails.surety1,
        surety2: state.loanDetails.surety2,
        ...(overrideReason ? { retireOverrideReason: overrideReason } : {}),
        // Nominee details — saved to loan_nominee table
        nominees: state.nomineeDetails.filter(n => n.name && n.name.trim()),
        // No collateral rows are sent: a Loan Against RD is secured by the member's own RD,
        // which the server locks when the loan is paid out.
      };

      console.log('📤 FRONTEND: Sending loan application to backend...');
      const endpoint = API_ROUTES.loans.apply();
      console.log('URL:', `${API_BASE_URL}${endpoint}`);
      console.log('Method: POST');
      console.log('Data:', JSON.stringify(loanApplicationData, null, 2));

      // Save to backend
      const saveToken = localStorage.getItem('accessToken');
      const response = await fetch(`${await getApiBaseUrl()}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(saveToken ? { Authorization: `Bearer ${saveToken}` } : {}),
        },
        body: JSON.stringify(loanApplicationData)
      });

      console.log('📥 FRONTEND: Received response from backend');
      console.log('Response status:', response.status);
      console.log('Response ok:', response.ok);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ FRONTEND: Backend returned error');
        console.error('Error response:', errorText);

        // Parse the error to make it user-friendly
        let userMessage = 'Unable to process your loan application.';
        let details = '';

        try {
          const errorData = JSON.parse(errorText);
          const errorMsg = errorData.message || errorText;

          // ES-800: retired borrower. Offer the override (the server decides who may use it).
          if (errorData.code === 'MEMBER_RETIRED') {
            setRetirePrompt({ message: String(errorMsg), reason: '' });
            return;
          }

          // Check for specific error types
          if (errorMsg.includes('exceeds maximum limit')) {
            // Extract amounts from error message - Making regex more flexible
            const maxLimitMatch = errorMsg.match(/maximum limit of ₹?([\d,]+)/i);
            const currentBalMatch = errorMsg.match(/current.*?balance:? ₹?([\d,]+)/i);
            const appliedMatch = errorMsg.match(/applied:? ₹?([\d,]+)/i);

            // Fallback comes from the loaded eligibility data (no hardcoded figure)
            const maxLimit = maxLimitMatch
              ? maxLimitMatch[1]
              : (eligibilityStatus?.maxLimit != null ? Number(eligibilityStatus.maxLimit).toLocaleString('en-IN') : 'per Business Rules');
            const currentBal = currentBalMatch ? currentBalMatch[1] : '0';
            const appliedAmt = appliedMatch ? appliedMatch[1] : state.loanDetails.loanAmount;

            userMessage = 'Loan Amount Exceeds Limit';
            details = `The requested loan amount exceeds the maximum allowed limit for ${state.loanDetails.loanType} loans.\n\n` +
              `📊 LOAN ELIGIBILITY STATUS:\n` +
              `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
              `• Applied Amount    : ₹${appliedAmt}\n` +
              `• Current Balance   : ₹${currentBal}\n` +
              `• Maximum Limit     : ₹${maxLimit}\n` +
              `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n` +
              `💡 ACTION REQUIRED:\n` +
              `Please reduce the application amount or contact your Administrator to discuss limit adjustments.`;
          } else if (errorMsg.includes('not found')) {
            userMessage = 'Member Information Conflict';
            details = 'The selected member could not be verified in the primary records.\n\nPlease check the member number and try again.';
          } else {
            userMessage = 'Application Error';
            details = errorMsg;
          }
        } catch (e) {
          details = errorText;
        }

        // Show True Native OS Message Box for Error
        if (window.electronAPI?.showMessageBox) {
          await window.electronAPI.showMessageBox({
            type: 'error',
            title: t('Loan Application Error'),
            message: userMessage,
            detail: details,
            buttons: ['Try Again'],
            defaultId: 0,
          });
        } else {
          // Fallback if not in Electron
          alert(`❌ ${userMessage}\n\n${details}`);
        }

        return;
      }

      const result = await response.json();
      console.log('✅ FRONTEND: Backend response:', result);

      // Extract loan case number from response (handle both direct and wrapped responses)
      finalLoanCaseNo = result.loanCaseNo || result.data?.loanCaseNo || result.data;
      console.log('✅ FRONTEND: Extracted loan case number:', finalLoanCaseNo);
      console.log('Generated/Used Loan Case No:', finalLoanCaseNo);

      // Update the loan case number in state
      updateLoanDetails('loanCaseNo', finalLoanCaseNo);

      // Refresh loan cases for this member
      console.log('🔄 FRONTEND: Refreshing loan cases...');
      await fetchMemberLoanCases(state.loanDetails.memberNo);

      console.log('✅ FRONTEND: Loan application saved successfully!');

      const loanTypeLabel: Record<string, string> = { 'ALN': 'EMERGENCY LOAN', 'RLN': 'REGULAR LOAN', 'ELN': 'LOAN AGAINST RD' };
      // Show True Native OS Message Box
      if (window.electronAPI?.showMessageBox) {
        await window.electronAPI.showMessageBox({
          type: 'info',
          title: 'electron-react-ts',
          message: 'Application Saved Successfully!',
          detail: `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
            `LOAN CASE NO.         : ${finalLoanCaseNo}\n` +
            `MEMBER DETAILS        : ${state.loanDetails.memberNo} - ${selectedMember?.name || 'N/A'}\n` +
            `LOAN CATEGORY         : ${loanTypeLabel[state.loanDetails.loanType?.toUpperCase()] || state.loanDetails.loanType?.toUpperCase()}\n` +
            `NET AMOUNT            : ₹${parseFloat(state.loanDetails.loanAmount).toLocaleString()}\n` +
            `PURPOSE/REMARKS       : ${state.loanDetails.reason || 'N/A'}\n` +
            (state.loanDetails.surety1 ? `GUARANTOR             : ${state.loanDetails.surety1} - ${state.loanDetails.surety1Name || 'SURETY'}\n` : '') +
            `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
            `✓ Saved to loan_pending\n` +
            (state.loanDetails.surety1 ? `✓ Suretymaster updated\n` : '') +
            (result.nomineesSaved > 0 ? `✓ ${result.nomineesSaved} nominee(s) saved\n` : '') +
            (state.loanDetails.loanType?.toUpperCase() === 'ELN' ? `✓ RD will be locked when the loan is paid out\n` : '') +
            `✓ Pending administrative sanction`,
          buttons: ['OK'],
          defaultId: 0,
        });
      }
      // ES-800: an inactive borrower is activated when the loan is paid out; tell the user now
      if (Array.isArray(result.notices) && result.notices.length > 0 && window.electronAPI?.showMessageBox) {
        await window.electronAPI.showMessageBox({ type: 'info', title: t('Loan Application'), message: t('Please note'), detail: result.notices.join('\n\n'), buttons: ['OK'], defaultId: 0 });
      }
      setRetirePrompt(null);
      // Reset form for a fresh application
      resetAll();
    } catch (error: any) {
      console.error('❌ FRONTEND: Error saving loan application');
      console.error('Error type:', error.constructor.name);
      console.error('Error message:', error.message);
      console.error('Error stack:', error.stack);
      console.error('Full error:', error);

      // Show True Native OS Message Box for Connection Error
      if (window.electronAPI?.showMessageBox) {
        await window.electronAPI.showMessageBox({
          type: 'error',
          title: t('System Connection Error'),
          message: 'Unable to connect to the server.',
          detail: `Please check your network connection.\n\nTechnical details: ${error.message}`,
          buttons: ['Close'],
          defaultId: 0,
        });
      } else {
        alert('❌ ' + t('Connection Error Unable to connect to the server. Technical details: {{1}}', { 1: error.message }));
      }
    } finally {
      setIsSaving(false);
    }
  };

  const renderTabContent = () => {
    switch (state.activeTab) {
      case 'loan-details':
        return (
          <LoanDetailsTab
            loanDetails={state.loanDetails}
            selectedMember={selectedMember}
            memberLoanCases={memberLoanCases}
            isLoadingLoanCases={isLoadingLoanCases}
            onLoanDetailsChange={handleLoanDetailsChange}
            onLookup={(field) => setLookupTargetSync(field)}
            suretyDetails={suretyRows}
            onSuretyLookup={(idx) => {
              const target = idx === 0 ? 'surety1' : 'surety2';
              setLookupTargetSync(target);
              if (window.electronAPI?.openNewWindow) {
                window.electronAPI.openNewWindow('/common/member-lookup');
              }
            }}
            eligibilityStatus={eligibilityStatus}
            isCheckingEligibility={isCheckingEligibility}
          />
        );

      case 'nominee-details':
        return (
          <NomineeDetailsTab
            nomineeDetails={state.nomineeDetails}
            onNomineeDetailsChange={handleNomineeDetailsChange}
          />
        );

      case 'loan-against-deposit':
        return (
          <LoanAgainstRdTab
            loanType={state.loanDetails.loanType}
            memberNo={state.loanDetails.memberNo}
            loanAmount={state.loanDetails.loanAmount}
            eligibilityStatus={eligibilityStatus}
            isCheckingEligibility={isCheckingEligibility}
          />
        );

      default:
        return null;
    }
  };

  // Legacy parity: mirrors this screen's own Save button (label + disabled
  // state) in the global toolbar, same handler either way.
  usePageToolbarActions({
    onSave: handleSave,
    saveLabel: isSaving ? 'Saving...' : isCheckingEligibility ? 'Checking Eligibility...' : 'Save',
    saveEnabled: !isSaving && !isCheckingEligibility && !(eligibilityStatus != null && !eligibilityStatus.isEligible),
  });

  const saveDisabled = isSaving || isCheckingEligibility || (eligibilityStatus != null && !eligibilityStatus.isEligible);
  const saveLabel = isSaving ? 'Saving...' : isCheckingEligibility ? 'Checking Eligibility...' : 'Save';

  return (
    <div className="app-window aw-calm">
      <div className="aw-header aw-ambient">
        <div className="min-w-0">
          <h1 className="aw-title">{t('Loan Application')}</h1>
          <p className="aw-desc">{t('Enter a new loan application for a member')}</p>
        </div>
        <div className="aw-actions">
            <KovaAsk windowKey="WIN_LOAN_APPLICATION" />
          <button
            type="button"
            onClick={() => {
              if ((window as any).electronAPI?.ipcRenderer) {
                (window as any).electronAPI.ipcRenderer.send('window-close');
              } else {
                window.close();
              }
            }}
            className="aw-btn aw-btn-ghost"
          >
            {t('Cancel')}
          </button>
          <button type="button" onClick={handleSave} disabled={saveDisabled} className="aw-btn aw-btn-primary">
            {saveLabel}
          </button>
        </div>
      </div>

      {retirePrompt && (
        <div className="pop-backdrop" role="dialog" aria-modal="true" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div className="aw-card pop-panel" style={{ maxWidth: 480, width: '92%', padding: 20 }}>
            <h2 className="aw-title" style={{ fontSize: 16 }}>{t('Retired member')}</h2>
            <p className="aw-desc" style={{ margin: '8px 0 12px' }}>{retirePrompt.message}</p>
            <label className="aw-label">{t('Reason for giving the loan')}</label>
            <textarea className="aw-input" rows={3} maxLength={200} value={retirePrompt.reason}
              onChange={(e) => setRetirePrompt({ ...retirePrompt, reason: e.target.value })} />
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
              <button type="button" className="aw-btn aw-btn-secondary" onClick={() => setRetirePrompt(null)}>{t('Cancel')}</button>
              <button type="button" className="aw-btn aw-btn-primary" disabled={retirePrompt.reason.trim().length < 3 || isSaving}
                onClick={() => handleSave(retirePrompt.reason)}>{t('Give loan on override')}</button>
            </div>
          </div>
        </div>
      )}

      <TabNavigation activeTab={state.activeTab} onTabChange={setActiveTab} />

      <div className="aw-content">
        <div key={state.activeTab} className="aw-fade-in">
          {renderTabContent()}
        </div>
      </div>
    </div>
  );
};

export default LoanApplication;
