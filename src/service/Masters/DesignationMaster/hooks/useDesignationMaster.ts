import { useState, useCallback, useEffect } from 'react';
import { isFailure, toastError } from '@/utils/dialog';
import type { DesignationData, DesignationHookReturn, DesignationRow, Notice } from '../interfaces/interface';
import { apiService } from '../../../../services/api';
import { designationProblems, hasCode } from '../utils/designationRules';
import { useTranslation } from 'react-i18next';

const EMPTY: DesignationData = { code: '', name: '', level: '' };

// Ask a yes / no question in the app's dialog (browser confirm when there is none). The legacy asks "Do You Want to Save Record ?".
const ask = async (title: string, message: string, yes: string): Promise<boolean> => {
  const eAPI = (window as any).electronAPI;
  if (eAPI?.showMessageBox) {
    const res = await eAPI.showMessageBox({ type: 'question', title, message, buttons: [yes, 'No'], defaultId: 0, cancelId: 1 });
    return res?.response === 0;
  }
  return window.confirm(message);
};

export const useDesignationMaster = (): DesignationHookReturn => {
  const { t } = useTranslation();
  const [formData, setFormData] = useState<DesignationData>(EMPTY);
  const [designations, setDesignations] = useState<DesignationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [query, setQuery] = useState('');

  const fetchDesignations = useCallback(async () => {
    try {
      const response = await apiService.getDesignations();
      if (isFailure(response)) toastError(response, 'load the designations');
      if (response.success && response.data) {
        const raw = Array.isArray(response.data) ? response.data : [];
        setDesignations(raw.map((d: any) => ({
          code: String(d.code ?? d.designationcode ?? ''),
          name: String(d.name ?? d.designationName ?? d.designationname ?? ''),
          level: d.level != null ? String(d.level) : (d.designationlevel != null ? String(d.designationlevel) : ''),
          memberCount: Number(d.memberCount ?? 0),
        })));
      }
    } catch (error) {
      console.error('Failed to fetch designations:', error);
      setNotice({ type: 'error', text: t('Could not load the designation list. Please refresh and try again.') });
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => { fetchDesignations(); }, [fetchDesignations]);

  // Existence is derived from the loaded list, so the status chip and the save mode always agree.
  const isExisting = hasCode(designations, formData.code);

  const handleChange = useCallback((field: keyof DesignationData, value: string) => {
    setNotice(null);
    // The level is a whole number; code and name are free text.
    const v = field === 'level' ? value.replace(/[^0-9]/g, '') : value;
    setFormData(prev => ({ ...prev, [field]: v }));
  }, []);

  const editDesignation = useCallback((d: DesignationData) => {
    setNotice(null);
    setFormData({ code: d.code, name: d.name, level: d.level });
  }, []);

  const loadByCode = useCallback((code: string) => {
    const c = String(code ?? '').trim();
    const found = designations.find(d => d.code === c);
    if (found) editDesignation(found);
  }, [designations, editDesignation]);

  const handleSave = useCallback(async () => {
    const problems = designationProblems(formData.code, formData.name, formData.level);
    if (problems.length > 0) {
      setNotice({ type: 'error', text: problems.map(p => t(p)).join('. ') });
      return;
    }
    const code = formData.code.trim();
    const name = formData.name.trim();
    const exists = hasCode(designations, code);
    if (!(await ask(t('Save designation'), t('Do you want to save this record?'), t('Yes')))) return;

    setSaving(true);
    try {
      const level = formData.level.trim() ? parseInt(formData.level, 10) : undefined;
      const response = exists
        ? await apiService.updateDesignation(code, { code, name, level })
        : await apiService.createDesignation({ code, name, level });
      if (response.success) {
        setNotice({ type: 'success', text: exists ? t('Designation {{1}} updated', { 1: code }) : t('Designation {{1}} saved', { 1: code }) });
        setFormData(EMPTY);
        await fetchDesignations();
      } else {
        setNotice({ type: 'error', text: response.message || t('The designation could not be saved.') });
      }
    } catch (error: any) {
      setNotice({ type: 'error', text: t('Unable to reach the server: {{1}}', { 1: error?.message ?? '' }) });
    } finally {
      setSaving(false);
    }
  }, [formData, designations, fetchDesignations, t]);

  const deleteDesignation = useCallback(async (code: string) => {
    const d = designations.find(x => x.code === code);
    if (!(await ask(t('Delete designation'), t('Delete designation "{{1}}"? This cannot be undone.', { 1: d?.name || code }), t('Delete')))) return;
    try {
      const response = await apiService.deleteDesignation(code);
      if (response.success) {
        setNotice({ type: 'success', text: t('Designation {{1}} deleted', { 1: code }) });
        if (formData.code === code) setFormData(EMPTY);
        await fetchDesignations();
      } else {
        setNotice({ type: 'error', text: response.message || t('The designation could not be deleted.') });
      }
    } catch (error: any) {
      setNotice({ type: 'error', text: t('Unable to reach the server: {{1}}', { 1: error?.message ?? '' }) });
    }
  }, [designations, formData.code, fetchDesignations, t]);

  const handleCancel = useCallback(() => { setFormData(EMPTY); setNotice(null); }, []);

  const handleExit = useCallback(() => {
    if (window.electron?.ipcRenderer) window.electron.ipcRenderer.send('window-close');
  }, []);

  return {
    formData, designations, isExisting, loading, saving,
    notice, dismissNotice: () => setNotice(null),
    query, setQuery,
    handleChange, loadByCode, editDesignation, deleteDesignation,
    handleSave, handleCancel, handleExit,
  };
};
