// hook/useUpdationLedgerPosting.ts

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { fetchWorkingDay, workingBaseDate } from '@/hooks/useWorkingDay';
import {
    PostingFormData,
    MemberDemandGroup,
    BranchOption,
    UpdationLedgerPostingHookReturn,
} from '../interface/UpdationLedgerPostingInterfaces';
import { getApiBaseUrl } from '../../../../../services/serverConfig';
import { useTranslation } from 'react-i18next';
import { showDialog4 as showDialog } from '@/utils/dialog';

const showConfirm = async (title: string, detail: string): Promise<boolean> => {
    if ((window as any).electronAPI?.showMessageBox) {
        const result = await (window as any).electronAPI.showMessageBox({
            type: 'question', title: 'electron-react-ts', message: title, detail,
            buttons: ['Post', 'Cancel'], defaultId: 0, cancelId: 1,
        });
        return result?.response === 0;
    }
    return window.confirm(`${title}\n\n${detail}`);
};

const MONTH_ABBR = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export const useUpdationLedgerPosting = (): UpdationLedgerPostingHookReturn => {
  const { t } = useTranslation();
    const [formData, setFormData] = useState<PostingFormData>({
        month: MONTH_ABBR[workingBaseDate().getMonth()] as string,
        year: String(workingBaseDate().getFullYear()),
        branch: '',
        fromMember: '',
        toMember: '',
        modeOfReceipt: 'CASH',
        totalOfficeAmount: '',
    });

    // ES-1007: the window opens on the month of the Day-End working date, unless the person already chose another month
    const openedOn = useRef(`${formData.month}-${formData.year}`);
    useEffect(() => {
        let alive = true;
        fetchWorkingDay().then(day => {
            if (!alive || !day) return;
            const month = MONTH_ABBR[Number(day.slice(5, 7)) - 1] as string;
            setFormData(prev => (`${prev.month}-${prev.year}` === openedOn.current ? { ...prev, month, year: day.slice(0, 4) } : prev));
        });
        return () => { alive = false; };
    }, []);

    const [memberGroups, setMemberGroups] = useState<MemberDemandGroup[]>([]);
    const [branches, setBranches] = useState<BranchOption[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [isPosting, setIsPosting] = useState(false);

    useEffect(() => {
        (async () => {
            try {
                const base = await getApiBaseUrl();
                const token = localStorage.getItem('accessToken');
                const resp = await fetch(`${base}/admin/offices`, {
                    headers: token ? { Authorization: `Bearer ${token}` } : {},
                });
                if (resp.ok) {
                    const result = await resp.json();
                    const offices = Array.isArray(result) ? result : (result.data || []);
                    setBranches(offices.map((o: any) => ({
                        officeno: o.officeno || o.officeId,
                        office_name: o.office_name || o.officeName || '',
                        division: o.division || '',
                    })));
                }
            } catch (e) {
                console.error('Failed to fetch branches:', e);
            }
        })();
    }, []);

    const grandTotalSend = useMemo(() => memberGroups.reduce((s, g) => s + g.totalSend, 0), [memberGroups]);
    const grandTotalReceived = useMemo(() => memberGroups.reduce((s, g) => s + g.totalReceived, 0), [memberGroups]);
    const grandTotalShort = useMemo(() => memberGroups.reduce((s, g) => s + g.totalShort, 0), [memberGroups]);

    const updateField = useCallback((field: keyof PostingFormData, value: any) => {
        setFormData(prev => ({ ...prev, [field]: value }));
        // The loaded preview belongs to the period/branch/range it was loaded for - drop it when those change
        if (field === 'month' || field === 'year' || field === 'branch' || field === 'fromMember' || field === 'toMember') {
            setMemberGroups([]);
        }
    }, []);

    const handleLoad = useCallback(async () => {
        if (!formData.month || !formData.year) {
            await showDialog('warning', 'electron-react-ts', t('Missing Fields'), t('Please select Month and Year.'));
            return;
        }

        setIsLoading(true);
        setMemberGroups([]);

        try {
            const base = await getApiBaseUrl();
            const token = localStorage.getItem('accessToken');
            const params = new URLSearchParams({
                month: formData.month,
                year: formData.year,
                branch: formData.branch,
            });
            // ES-970: the From / To member range was never honoured by the server (the post covers the whole month and branch); the fields were removed

            const resp = await fetch(`${base}/transactions/ledger-posting/summary?${params}`, {
                headers: token ? { Authorization: `Bearer ${token}` } : {},
            });

            if (!resp.ok) throw new Error(await resp.text());

            const result = await resp.json();
            const groups: MemberDemandGroup[] = result.data || result || [];
            setMemberGroups(groups);

            if (groups.length === 0) {
                await showDialog('info', 'electron-react-ts', t('No Pending Demands'),
                    t('No unposted demand records found for this period/branch. Make sure you have imported and saved demand data first.'));
            }
        } catch (err: any) {
            console.error('Load failed:', err);
            await showDialog('error', 'electron-react-ts', t('Load Failed'), err.message || t('Unknown error'));
        } finally {
            setIsLoading(false);
        }
    }, [formData]);

    const handlePosting = useCallback(async () => {
        if (memberGroups.length === 0) {
            await showDialog('warning', 'electron-react-ts', t('No Data'), t('Please load demand data first.'));
            return;
        }

        if (Math.round(grandTotalSend * 100) !== Math.round(grandTotalReceived * 100)) {
            await showDialog('error', 'electron-react-ts', t('Totals Do Not Match'),
                `Demand Send (₹${grandTotalSend.toLocaleString('en-IN')}) ≠ Demand Received (₹${grandTotalReceived.toLocaleString('en-IN')}).\n\n` +
                `Both totals must be equal before posting.`);
            return;
        }

        const confirmed = await showConfirm(
            'Post to Ledger?',
            `This will post ${memberGroups.length} member demands to the General Ledger.\n\n` +
            `Total Amount: ₹${grandTotalSend.toLocaleString('en-IN')}\n` +
            `Mode: ${formData.modeOfReceipt}\n\n` +
            `This action cannot be undone.`
        );
        if (!confirmed) return;

        setIsPosting(true);
        try {
            const base = await getApiBaseUrl();
            const token = localStorage.getItem('accessToken');
            const resp = await fetch(`${base}/transactions/ledger-posting/post`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({
                    month: formData.month,
                    year: formData.year,
                    branch: formData.branch,
                    modeOfReceipt: formData.modeOfReceipt,
                    totalOfficeAmount: grandTotalSend,
                }),
            });

            if (!resp.ok) throw new Error(await resp.text());

            const result = await resp.json();
            const data = result.data || result;
            // ES-763: never show "Successful" for a reply that says it was not
            if (data?.success === false) throw new Error(data.message || 'Ledger posting was refused.');

            await showDialog('info', 'electron-react-ts', t('Ledger Posting Successful!'),
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `VOUCHER NO    : ${data.voucherNo || '—'}\n` +
                `MEMBERS       : ${data.recordCount || memberGroups.length}\n` +
                `TOTAL POSTED  : ₹${(data.totalPosted || grandTotalSend).toLocaleString('en-IN')}\n` +
                `MODE          : ${formData.modeOfReceipt}\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `✓ Posted to ledger\n` +
                `✓ Member balances updated\n` +
                `✓ Demand marked as posted`
            );
            setMemberGroups([]);
        } catch (err: any) {
            console.error('Posting failed:', err);
            let msg = err.message || 'Unknown error';
            try { msg = JSON.parse(msg)?.message || msg; } catch {}
            await showDialog('error', 'electron-react-ts', t('Posting Failed'), msg);
        } finally {
            setIsPosting(false);
        }
    }, [formData, memberGroups, grandTotalSend, grandTotalReceived]);

    const handleReset = useCallback(() => {
        setMemberGroups([]);
        setFormData(prev => ({ ...prev, fromMember: '', toMember: '', totalOfficeAmount: '' }));
    }, []);

    const handleExit = useCallback(() => {
        if ((window as any).electron?.ipcRenderer) {
            (window as any).electron.ipcRenderer.send('window-close');
        }
    }, []);

    return {
        formData, memberGroups, branches,
        isLoading, isPosting,
        grandTotalSend, grandTotalReceived, grandTotalShort,
        updateField, handleLoad, handlePosting, handleReset, handleExit,
    };
};
