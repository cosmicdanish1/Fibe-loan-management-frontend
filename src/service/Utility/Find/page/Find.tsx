import React, { useState, useCallback } from 'react';
import { RotateCcw, Search, SearchX } from 'lucide-react';
import { getApiBaseUrl } from '../../../../services/apiVersionConfig';
import { useTranslation } from 'react-i18next';
import { tLabel } from '../../../../i18n';
import { DataTable, Group, Notice, Seg, Status, Waiting } from '../../../../components/calc/CalcKit';
import KovaAsk from '../../KovaAI/components/KovaAsk';

export interface SearchResult {
  id: string;
  memberNo?: string;
  name?: string;
  wing?: string;
  division?: string;
  accountNo?: string;
  srNo?: string;
  type: 'member' | 'account' | 'transaction' | 'loan';
  title: string;
  subtitle: string;
  details: string;
}

const SEARCH_TYPE_LABELS: Record<string, string> = {
  memberNo: 'Member no',
  accountNo: 'Account no',
  memberName: 'Name',
  // Head Code / Head Name are not offered: the backend search endpoint has no head-of-account search.
};

// Maps the flat array returned by GET /search/global (backend/src/modules/search —
// items are {id, type, title, subtitle, details}) into the row shape this screen renders.
export const flattenSearchResults = (items: any): SearchResult[] => {
  if (!Array.isArray(items)) return [];
  return items
    .filter((r: any) => r && (r.type === 'member' || r.type === 'account' || r.type === 'loan'))
    .map((r: any) => {
      const id = String(r.id ?? '');
      const title = String(r.title ?? '');
      const details = String(r.details ?? '');
      if (r.type === 'member') {
        const memberNo = id.replace(/^member-/, '');
        return {
          id, memberNo: String(r.memberNo ?? memberNo), name: title, type: 'member' as const,
          wing: r.wing, division: r.division, accountNo: r.accountNo, srNo: r.srNo,
          title, subtitle: String(r.subtitle ?? ''), details,
        };
      }
      if (r.type === 'loan') {
        const caseNo = id.replace(/^loan-/, '');
        return {
          id, memberNo: r.memberNo, accountNo: String(r.accountNo ?? caseNo), name: details.split(' - ')[0] || '', type: 'loan' as const,
          title, subtitle: String(r.subtitle ?? ''), details,
        };
      }
      const accountNo = id.replace(/^account-(sb|fd)-/, '');
      return {
        id, memberNo: r.memberNo, accountNo: String(r.accountNo ?? accountNo), name: details.split(' | ')[0] || '', type: 'account' as const,
        title, subtitle: String(r.subtitle ?? ''), details,
      };
    });
};

// Native "record not found" popup — mirrors the legacy Find dialog.
// Uses Electron's native message box (consistent with the rest of the app);
// falls back to window.alert when not running inside Electron.
const showNotFoundDialog = async (term: string, typeLabel: string) => {
  const message = 'Record Not Found';
  const detail = `No record matches "${term}" for ${typeLabel}.`;
  if ((window as any).electronAPI?.showMessageBox) {
    await (window as any).electronAPI.showMessageBox({
      type: 'info', title: tLabel('Find'), message, detail, buttons: ['OK'], defaultId: 0,
    });
  } else {
    alert(`${message}\n\n${detail}`);
  }
};

const dash = (v?: string) => v || '—';

const Find: React.FC = () => {
  const { t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchType, setSearchType] = useState('memberNo');
  const [isLoading, setIsLoading] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searched, setSearched] = useState('');
  const [error, setError] = useState<string | null>(null);

  const performSearch = useCallback(async () => {
    const term = searchQuery.trim();
    if (!term) { setResults([]); return; }
    setIsLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('accessToken');
      const typeMapping: Record<string, string[]> = {
        memberNo: ['member'], memberName: ['member'], accountNo: ['account', 'loan'],
      };
      const backendTypes = typeMapping[searchType] || ['member'];
      const base = await getApiBaseUrl();
      const responses = await Promise.all(backendTypes.map(async (kind) => {
        const searchUrl = `${base}/search/global?q=${encodeURIComponent(term)}&type=${kind}&limit=100`;
        const response = await fetch(searchUrl, {
          headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        });
        if (!response.ok) throw new Error(response.status === 401 ? t('Your session has ended. Please sign in again.') : response.status === 403 ? t('You do not have the right to search.') : t('The server could not complete the search. Please try again.'));
        const body = await response.json();
        // Envelope is double-wrapped: { data: { success, data: [...] } }
        const inner = body?.data;
        if (body?.success === false || inner?.success === false) throw new Error(body?.message || 'Search failed');
        return Array.isArray(inner) ? inner : inner?.data;
      }));
      const found: SearchResult[] = flattenSearchResults(responses.flat());
      setResults(found);
      setSearched(term);
      if (found.length === 0) await showNotFoundDialog(term, SEARCH_TYPE_LABELS[searchType] || 'the selected search type');
    } catch (e: any) {
      // ES-473: "Failed to fetch" is the browser's wording for an unreachable server
      const offline = e instanceof TypeError || /failed to fetch|networkerror/i.test(String(e?.message));
      setError(offline ? t('Cannot reach the server. Check the network connection and try again.') : (e.message || t('The search did not work. Please try again.')));
      setResults([]);
      setSearched('');
    } finally {
      setIsLoading(false);
    }
  }, [searchQuery, searchType, t]);

  const clearSearch = useCallback(() => {
    setSearchQuery(''); setResults([]); setSearchType('memberNo'); setError(null); setSearched('');
  }, []);

  const types = Object.entries(SEARCH_TYPE_LABELS).map(([value, label]) => ({ value, label: t(label) }));

  return (
    <div className="app-window aw-calm calc-win">
      <div className="aw-header aw-ambient">
        <div className="min-w-0">
          <h1 className="aw-title">{t('Find')}</h1>
          <p className="aw-desc">{t('Members and accounts')}</p>
        </div>
        <div className="aw-actions">
            <KovaAsk windowKey="WIN_FIND" />
          <button type="button" onClick={clearSearch} className="aw-btn aw-btn-secondary aw-btn-sm">
            <RotateCcw size={14} strokeWidth={1.5} /> {t('Clear')}
          </button>
        </div>
      </div>

      <div className="cx-body cx-single">
        <section className="cx-panel" aria-label={t('Search')}>
          <Group>
            <Seg label={t('Find by')} value={searchType} onChange={setSearchType} options={types}
              explain={t('Member no and Name search members. Account no searches savings, deposit and loan accounts.')} />
            <div className="cx-searchbar">
              <input
                type="text" className="aw-input" value={searchQuery} autoFocus
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && searchQuery.trim() && !isLoading) performSearch(); }}
                placeholder={t('Type and press Enter')} aria-label={t('Search term')}
              />
              <button type="button" onClick={performSearch} disabled={!searchQuery.trim() || isLoading} className="aw-btn aw-btn-primary">
                <Search size={16} strokeWidth={1.5} /> {t('Find')}
              </button>
            </div>
            <Status loading={isLoading} error={error} />
          </Group>
        </section>

        {results.length > 0 ? (
          <section className="cx-result" aria-live="polite">
            <div className="cx-result-head">
              <h2 className="cx-result-title">{t('Results')}</h2>
              <span className="cx-meta">{t('{{1}} found', { 1: results.length })}</span>
            </div>
            <DataTable label={t('Results')} rows={results} cols={[
              { key: 'm', label: t('Member'), strong: true, render: (r) => dash(r.memberNo) },
              { key: 'n', label: t('Name'), render: (r) => r.name || r.title },
              { key: 'w', label: t('Wing'), muted: true, render: (r) => dash(r.wing) },
              { key: 'd', label: t('Division'), muted: true, render: (r) => dash(r.division) },
              { key: 'a', label: t('Account'), muted: true, render: (r) => dash(r.accountNo) },
              { key: 's', label: t('Sr no'), muted: true, render: (r) => dash(r.srNo) },
            ]} />
          </section>
        ) : !isLoading && !error ? (
          searched ? (
            <Notice tone="info">{t('Nothing matches "{{1}}".', { 1: searched })}</Notice>
          ) : (
            <Waiting icon={<SearchX size={24} strokeWidth={1.5} />} text={t('Choose what to look for, then type.')} />
          )
        ) : null}
      </div>
    </div>
  );
};

export default Find;
