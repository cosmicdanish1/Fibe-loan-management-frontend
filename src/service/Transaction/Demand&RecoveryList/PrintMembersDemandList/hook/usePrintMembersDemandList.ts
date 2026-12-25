// hook/usePrintMembersDemandList.ts

import { useState, useCallback, useEffect } from 'react';
import { apiService } from '../../../../../services/api';
import {
    DemandPrintFormData,
    PrintMembersDemandListHookReturn,
    DivisionOption,
    BranchOption
} from '../interface/PrintMembersDemandListInterfaces';
import { useTranslation } from 'react-i18next';
import { showDialog4 as showDialog } from '@/utils/dialog';
import { fetchWorkingDay, workingBaseDate } from '@/hooks/useWorkingDay';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

// BUG FIX: removed 'message' from antd — silently fails in Electron renderer windows.
// All notifications now use window.electronAPI?.showMessageBox (native OS dialog).

// ES-972: the list is rendered in the legacy monospace print layout and honours the Print Balance / Emp No / Prev. Balance options.
const money = (n: any) => (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const buildDemandListText = (rows: any[], f: DemandPrintFormData): string => {
    const cols: { head: string; width: number; right?: boolean; get: (r: any) => string }[] = [
        { head: 'Mem.No', width: 10, get: r => String(r.memberNo ?? '') },
        ...(f.printEmpNo ? [{ head: 'Emp.No', width: 10, get: (r: any) => String(r.empNo ?? '') }] : []),
        { head: 'Name', width: 30, get: r => String(r.memberName ?? '') },
        { head: 'Loan', width: 8, get: r => String(r.loanCaseNo ?? '') },
        { head: 'Instalment', width: 13, right: true, get: r => money(r.rlnInstallmentAmount) },
        { head: 'Interest', width: 12, right: true, get: r => money(r.rlnInterest) },
        { head: 'Total Demand', width: 14, right: true, get: r => money(r.totalDemand) },
        ...(f.printPrevBalance ? [{ head: 'Prev.Balance', width: 13, right: true, get: (r: any) => money(r.prevBalance) }] : []),
        ...(f.printBalance ? [{ head: 'Balance', width: 13, right: true, get: (r: any) => money(r.balance) }] : []),
    ];
    const cell = (c: typeof cols[number], v: string) => {
        const t = v.length > c.width ? v.slice(0, c.width) : v;
        return c.right ? t.padStart(c.width) : t.padEnd(c.width);
    };
    const line = (fn: (c: typeof cols[number]) => string) => cols.map(fn).join(' ');
    const sep = '-'.repeat(cols.reduce((n, c) => n + c.width, 0) + cols.length - 1);
    const total = rows.reduce((n, r) => n + (Number(r.totalDemand) || 0), 0);
    return [
        'MEMBERS DEMAND LIST',
        `Division: ${f.division}${f.branch ? '   Office: ' + f.branch : ''}   Month: ${f.month} ${f.year}   Sorted by: ${f.sortBy}`,
        sep,
        line(c => cell(c, c.head)),
        sep,
        ...rows.map(r => line(c => cell(c, c.get(r)))),
        sep,
        `Members/records: ${rows.length}     Total demand: ${money(total)}`,
    ].join('\n');
};

const printText = (text: string) => {
    const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const doc = `<html><head><title>Members Demand List</title><style>@page{size:landscape;margin:10mm}body{font-family:'Courier New',monospace;font-size:9pt;white-space:pre;background:white;color:#000}</style></head><body>${escaped}</body></html>`;
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    document.body.appendChild(iframe);
    iframe.contentDocument!.open();
    iframe.contentDocument!.write(doc);
    iframe.contentDocument!.close();
    setTimeout(() => iframe.contentWindow!.print(), 100);
    setTimeout(() => document.body.removeChild(iframe), 60000);
};

const downloadCsv = (rows: any[], f: DemandPrintFormData) => {
    const q = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Member No', ...(f.printEmpNo ? ['Emp No'] : []), 'Name', 'Loan Case', 'Instalment', 'Interest', 'Total Demand',
        ...(f.printPrevBalance ? ['Prev Balance'] : []), ...(f.printBalance ? ['Balance'] : []), 'Status'];
    const body = rows.map(r => [r.memberNo, ...(f.printEmpNo ? [r.empNo] : []), r.memberName, r.loanCaseNo, r.rlnInstallmentAmount, r.rlnInterest, r.totalDemand,
        ...(f.printPrevBalance ? [r.prevBalance] : []), ...(f.printBalance ? [r.balance] : []), r.status]);
    const csv = [head, ...body].map(l => l.map(q).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `members-demand-list-${f.month}-${f.year}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const usePrintMembersDemandList = (): PrintMembersDemandListHookReturn => {
  const { t } = useTranslation();
    const [formData, setFormData] = useState<DemandPrintFormData>({
        division: '',
        branch: '',
        month: 'APR',
        year: new Date().getFullYear().toString(),
        sortBy: 'Member No.',
        outputType: 'Screen',
        printBalance: false,
        printEmpNo: false,
        printPrevBalance: false
    });

    // BUG FIX: Division/RO and Branch were both hardcoded fake dropdown lists
    // (DIV-01/RO-01/RO-02, BR-01/BR-02) that never matched any real division
    // (wingno) or office code, so the required Division filter — silently
    // ignored server-side until this fix — could never actually scope
    // anything even after the backend started respecting it. Loaded from the
    // same endpoints already proven working elsewhere (member-funds/wings,
    // admin/offices).
    const [divisions, setDivisions] = useState<DivisionOption[]>([]);
    const [branches, setBranches] = useState<BranchOption[]>([]);

    useEffect(() => {
        apiService.get('/admin/member-funds/wings')
            .then(response => {
                const raw = Array.isArray(response.data) ? response.data : [];
                setDivisions(raw.map((w: any) => ({ id: String(w.id), name: w.name || `Wing ${w.id}` })));
            })
            .catch(err => console.error('[PrintMembersDemandList] Failed to load divisions:', err));

        apiService.getOffices()
            .then(response => {
                const raw = Array.isArray(response.data) ? response.data : [];
                setBranches(raw.map((o: any) => ({
                    officeId: String(o.officeId ?? o.officeno ?? ''),
                    officeName: o.officeName || o.office_name || `Office ${o.officeId}`,
                })));
            })
            .catch(err => console.error('[PrintMembersDemandList] Failed to load branches:', err));
    }, []);

    const [busy, setBusy] = useState<'print' | 'export' | null>(null);
    const [preview, setPreview] = useState<string | null>(null);

    // ES-972: the window opens on the month of the Day-End working date, unless the person already chose one
    useEffect(() => {
        let alive = true;
        fetchWorkingDay().then(day => {
            if (!alive || !day) return;
            const month = MONTHS[Number(day.slice(5, 7)) - 1] as string;
            setFormData(prev => (prev.division ? prev : { ...prev, month, year: day.slice(0, 4) }));
        });
        return () => { alive = false; };
    }, []);

    const updateField = useCallback((field: keyof DemandPrintFormData, value: any) => {
        setPreview(null); // the list on screen belongs to the old choice
        setFormData(prev => ({ ...prev, [field]: value }));
    }, []);

    const validateForm = async (): Promise<boolean> => {
        if (!formData.division) {
            await showDialog('warning', 'electron-react-ts', t('Division Required'), t('Please select a Division/RO before fetching the demand list.'));
            return false;
        }
        // BUG FIX: validate year — empty year sends NaN to backend, silently returning no records
        const yearNum = parseInt(formData.year);
        if (!formData.year || isNaN(yearNum) || yearNum < 2000 || yearNum > 2100) {
            await showDialog('warning', 'electron-react-ts', t('Invalid Year'), t('Please enter a valid 4-digit year (e.g. 2025).'));
            return false;
        }
        return true;
    };

    const handlePrint = useCallback(async () => {
        if (!(await validateForm())) return;

        setBusy('print');
        try {
            const response = await apiService.getMembersDemandList(formData);
            setBusy(null); // before any message box, which waits for the person
            if (!response.success) throw new Error(response.message || response.error || 'The server did not answer.');

            if (response.data && response.data.length > 0) {
                const text = buildDemandListText(response.data, formData);
                setPreview(text);
                if (formData.outputType === 'Printer') printText(text);
            } else {
                await showDialog('info', 'electron-react-ts', t('No Records Found'), t('No demand records found for {{1}} — {{2}} {{3}}.', { 1: formData.division, 2: formData.month, 3: formData.year }));
            }
        } catch (error: any) {
            console.error(error);
            await showDialog('error', 'electron-react-ts', t('Report Generation Failed'), t('Could not generate the demand list. Technical: {{1}}', { 1: error.message }));
        } finally {
            setBusy(null);
        }
    }, [formData]);

    const handleExport = useCallback(async () => {
        if (!(await validateForm())) return;

        setBusy('export');
        try {
            const response = await apiService.getMembersDemandList(formData);
            setBusy(null); // before any message box, which waits for the person
            if (!response.success) throw new Error(response.message || response.error || 'The server did not answer.');

            if (response.data && response.data.length > 0) {
                downloadCsv(response.data, formData);
            } else {
                await showDialog('info', 'electron-react-ts', t('No Data to Export'), t('No demand records found for {{1}} — {{2}} {{3}}.', { 1: formData.division, 2: formData.month, 3: formData.year }));
            }
        } catch (error: any) {
            console.error(error);
            await showDialog('error', 'electron-react-ts', t('Export Failed'), t('Could not export the demand list. Technical: {{1}}', { 1: error.message }));
        } finally {
            setBusy(null);
        }
    }, [formData]);

    const handleReset = useCallback(() => {
        const day = workingBaseDate();
        setPreview(null);
        setFormData({
            division: '',
            branch: '',
            month: MONTHS[day.getMonth()] as string,
            year: String(day.getFullYear()),
            sortBy: 'Member No.',
            outputType: 'Screen',
            printBalance: false,
            printEmpNo: false,
            printPrevBalance: false
        });
    }, []);

    const handleExit = useCallback(() => {
        if ((window as any).electron?.ipcRenderer) {
            (window as any).electron.ipcRenderer.send('window-close');
        }
    }, []);

    return {
        formData,
        updateField,
        handlePrint,
        handleExport,
        busy,
        preview,
        handleReset,
        handleExit,
        divisions,
        branches,
    };
};
