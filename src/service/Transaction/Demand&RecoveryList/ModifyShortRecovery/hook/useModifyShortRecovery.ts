// hook/useModifyShortRecovery.ts

import { useState, useCallback, useEffect, useRef } from 'react';
import { apiService } from '../../../../../services/api';
import { fetchWorkingDay } from '../../../../../hooks/useWorkingDay';
import {
    ModifyShortRecoveryFormData,
    ShortRecoveryRecord,
    ModifyShortRecoveryHookReturn,
    WingOption
} from '../interface/ModifyShortRecoveryInterfaces';
import { useTranslation } from 'react-i18next';
import { showDialog4 as showDialog } from '@/utils/dialog';

// BUG FIX: removed 'message' from antd — silently fails in Electron renderer windows.
// All notifications now use window.electronAPI?.showMessageBox (native OS dialog).

// Adjustments reduce only the requested shortfall amount and require confirmation.
const showConfirm = async (title: string, detail: string): Promise<boolean> => {
    if ((window as any).electronAPI?.showMessageBox) {
        const result = await (window as any).electronAPI.showMessageBox({
            type: 'question',
            title: 'electron-react-ts',
            message: title,
            detail,
            buttons: ['Adjust', 'Cancel'],
            defaultId: 0,
            cancelId: 1,
        });
        return result?.response === 0;
    }
    return window.confirm(`${title}\n\n${detail}`);
};

const MONTH_ABBR = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export const useModifyShortRecovery = (): ModifyShortRecoveryHookReturn => {
  const { t } = useTranslation();
    // ES-1007: month / year open on the Day-End working date, not the PC clock
    useEffect(() => {
        let alive = true;
        fetchWorkingDay().then((d) => {
            if (!alive || !d) return;
            const pcMonth = MONTH_ABBR[new Date().getMonth()] as string;
            const pcYear = new Date().getFullYear().toString();
            setFormData((prev) => (prev.month === pcMonth && prev.year === pcYear ? { ...prev, month: MONTH_ABBR[Number(d.slice(5, 7)) - 1] as string, year: d.slice(0, 4) } : prev));
        });
        return () => { alive = false; };
    }, []);
    const [formData, setFormData] = useState<ModifyShortRecoveryFormData>({
        wing: '',
        month: MONTH_ABBR[new Date().getMonth()] as string,
        year: new Date().getFullYear().toString(),
        selectedMemberId: '',
        adjustmentReason: ''
    });

    const [shortRecoveryList, setShortRecoveryList] = useState<ShortRecoveryRecord[]>([]);
    const [selectedRecord, setSelectedRecord] = useState<ShortRecoveryRecord | null>(null);
    // BUG FIX: "Select Wing" was a hardcoded 3-item fake list (Wing A/B/C) that
    // never matched any real wingno, so the backend's wing filter — silently
    // ignored server-side until this fix — could never actually scope anything
    // even after it started being applied. Loaded from the same endpoint
    // already proven working elsewhere (member-funds/wings).
    const [wings, setWings] = useState<WingOption[]>([]);

    useEffect(() => {
        apiService.get('/admin/member-funds/wings')
            .then(response => {
                const raw = Array.isArray(response.data) ? response.data : [];
                setWings(raw.map((w: any) => ({ id: String(w.id), name: w.name || `Wing ${w.id}` })));
            })
            .catch(err => console.error('[ModifyShortRecovery] Failed to load wings:', err));
    }, []);

    const fetchSeq = useRef(0);
    const savingRef = useRef(false);

    const fetchRecoveries = useCallback(async () => {
        const seq = ++fetchSeq.current;
        try {
            const response = await apiService.getShortRecoveries({
                month: formData.month,
                year: formData.year,
                wing: formData.wing
            });
            if (seq !== fetchSeq.current) return;
            if (response.success && Array.isArray(response.data)) {
                setShortRecoveryList(response.data);
            } else {
                setShortRecoveryList([]);
            }
        } catch (error: any) {
            if (seq !== fetchSeq.current) return;
            console.error(error);
            setShortRecoveryList([]);
            await showDialog('error', 'electron-react-ts', t('Failed to Fetch Recoveries'), t('Could not retrieve short recovery records. Technical: {{1}}', { 1: error.message }));
        }
    }, [formData.month, formData.year, formData.wing]);

    useEffect(() => {
        // The list/selection belong to the month/year/wing they were loaded for
        setSelectedRecord(null);
        setFormData(prev => (prev.selectedMemberId ? { ...prev, selectedMemberId: '' } : prev));
        fetchRecoveries();
    }, [fetchRecoveries]);

    const updateField = useCallback((field: keyof ModifyShortRecoveryFormData, value: any) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    }, []);

    const handleSelectRecord = useCallback((record: ShortRecoveryRecord) => {
        setSelectedRecord(record);
        setFormData(prev => ({ ...prev, selectedMemberId: record.memberNo }));
    }, []);

    const runSaveAdjustment = useCallback(async () => {
        if (!selectedRecord) {
            await showDialog('warning', 'electron-react-ts', t('No Record Selected'), t('Please select a member record from the list before saving an adjustment.'));
            return;
        }
        // BUG FIX: adjustmentReason is required — backend saves it but was never validated on frontend;
        // an empty reason creates an adjustment record with no audit trail.
        if (!formData.adjustmentReason || formData.adjustmentReason.trim() === '') {
            await showDialog('warning', 'electron-react-ts', t('Reason Required'), t('Please enter an adjustment reason before proceeding. This is required for the audit trail.'));
            return;
        }
        const demandId = String(selectedRecord.id || '').trim();
        if (!/^\d{4}-\d{1,2}-\d+$/.test(demandId)) {
            await showDialog('error', 'electron-react-ts', t('Invalid Record'), t('The selected record has an invalid ID. Please refresh the list and try again.'));
            return;
        }

        // Reducing a member's shortfall changes financial data — confirm before executing.
        const confirmed = await showConfirm(
            'Confirm Short Recovery Adjustment',
            `Member No     : ${selectedRecord.memberNo}\n` +
            `Member Name   : ${selectedRecord.memberName || '—'}\n` +
            `Shortfall Amt : ₹${Number(selectedRecord.shortfallAmount).toLocaleString('en-IN')}\n` +
            `Reason        : ${formData.adjustmentReason}\n\n` +
            `This will reduce the shortfall by the adjustment amount. Continue?`
        );
        if (!confirmed) return;

        try {
            const response = await apiService.adjustShortRecovery({
                demandId,
                reason: formData.adjustmentReason.trim(),
                amount: selectedRecord.shortfallAmount
            });

            if (response.success) {
                await showDialog(
                    'info',
                    'electron-react-ts',
                    t('Recovery Adjusted Successfully!'),
                    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                    `MEMBER NO     : ${selectedRecord.memberNo}\n` +
                    `SHORTFALL AMT : ₹${Number(selectedRecord.shortfallAmount).toLocaleString('en-IN')}\n` +
                    `REASON        : ${formData.adjustmentReason}\n` +
                    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                    `✓ Demand shortfall adjusted\n` +
                    `✓ Adjustment record saved`
                );
                // Remove the adjusted record from local list
                setShortRecoveryList(prev => prev.filter(item => item.id !== selectedRecord.id));
                setSelectedRecord(null);
                setFormData(prev => ({ ...prev, adjustmentReason: '' }));
            } else {
                await showDialog('error', 'electron-react-ts', t('Adjustment Failed'), response.message || t('The server could not complete the adjustment. Please try again.'));
            }
        } catch (error: any) {
            await showDialog('error', 'electron-react-ts', t('Unable to Connect to Server'), t('Technical details: {{1}}', { 1: error.message }));
        }
    }, [selectedRecord, formData.adjustmentReason]);

    // Double-click guard: held for the whole flow (validation, confirm dialog and the request)
    const handleSaveAdjustment = useCallback(async () => {
        if (savingRef.current) return;
        savingRef.current = true;
        try {
            await runSaveAdjustment();
        } finally {
            savingRef.current = false;
        }
    }, [runSaveAdjustment]);

    const handleRefresh = useCallback(() => {
        fetchRecoveries();
        setSelectedRecord(null);
    }, [fetchRecoveries]);

    const handleExit = useCallback(() => {
        if ((window as any).electron?.ipcRenderer) {
            (window as any).electron.ipcRenderer.send('window-close');
        }
    }, []);

    return {
        formData,
        updateField,
        shortRecoveryList,
        selectedRecord,
        handleSelectRecord,
        handleSaveAdjustment,
        handleRefresh,
        handleExit,
        wings,
    };
};
