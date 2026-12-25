import React, { useCallback, useEffect, useState } from 'react';
import { Activity, Award, BadgeCheck, FileText, LayoutDashboard, Megaphone, MessageCircle, Phone, Search, ShieldAlert, SlidersHorizontal, Smartphone, UserPen, UserRound, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import ActivationRequestsPanel from './ActivationRequestsPanel';
import MemberAccessPanel from './MemberAccessPanel';
import PhoneQualityPanel from './PhoneQualityPanel';
import BroadcastsPanel from './BroadcastsPanel';
import ContentPanel from './ContentPanel';
import DashboardPanel from './DashboardPanel';
import HealthPanel from './HealthPanel';
import FeaturesPanel from './FeaturesPanel';
import SecurityAuditPanel from './SecurityAuditPanel';
import QuestionsPanel from './QuestionsPanel';
import CertificatesPanel from './CertificatesPanel';
import ChangesPanel from './ChangesPanel';
import { CertificateCounts, ChangeCounts, HealthData, mobileAdminApi, QuestionCounts } from '../api/mobileAdminApi';
import KovaAsk from '../../../Utility/KovaAI/components/KovaAsk';
import './mcc.css';

export type TabId = 'members' | 'requests' | 'questions' | 'certificates' | 'changes' | 'phones' | 'dashboard' | 'broadcasts' | 'features' | 'content' | 'audit' | 'health';

const closeWindow = () => {
  const api = (window as any).electronAPI;
  if (api?.ipcRenderer?.send) api.ipcRenderer.send('window-close');
  else window.close();
};

/**
 * Mobile Control Center (PRD section 14): where staff run the Fibe Mobile member app. Administrator levels only
 * (menu right MOBILE_CONTROL_CENTER).
 */
const MobileControlCenter: React.FC = () => {
  const { t } = useTranslation();
  const [tab, setTab] = useState<TabId>('dashboard');
  const [questions, setQuestions] = useState<QuestionCounts | null>(null);
  const [certificates, setCertificates] = useState<CertificateCounts | null>(null);
  const [changes, setChanges] = useState<ChangeCounts | null>(null);
  const [waiting, setWaiting] = useState(0);
  const [health, setHealth] = useState<HealthData | null | false>(null);
  const [find, setFind] = useState('');
  const [search, setSearch] = useState<{ q: string; n: number } | null>(null);

  // the numbers beside the menu and the server line, refreshed when the screen changes
  useEffect(() => {
    mobileAdminApi.questionCounts().then(setQuestions).catch(() => undefined);
    mobileAdminApi.certificateCounts().then(setCertificates).catch(() => undefined);
    mobileAdminApi.changeCounts().then(setChanges).catch(() => undefined);
    mobileAdminApi.listRequests('NEW').then((r) => setWaiting(r.length)).catch(() => undefined);
    mobileAdminApi.health().then(setHealth).catch(() => setHealth(false));
  }, [tab]);

  const changesToDo = (changes?.sent ?? 0) + (changes?.calledBack ?? 0);

  const go = useCallback((id: TabId) => setTab(id), []);

  const nav: Array<{ id: TabId; label: string; title: string; sub: string; icon: React.ElementType; group?: string; count?: number | undefined }> = [
    { id: 'dashboard', label: t('Today'), title: t('Today'), sub: t('What needs you, and how the app is doing'), icon: LayoutDashboard },
    { id: 'members', label: t('Members'), title: t('Members'), sub: t('Activate, reset or block one member'), icon: UserRound, group: t('Members') },
    { id: 'requests', label: t('Requests'), title: t('Activation requests'), sub: t('Call back, check, then give a code'), icon: BadgeCheck, count: waiting },
    { id: 'questions', label: t('Questions'), title: t('Questions'), sub: t('Members ask, the office answers'), icon: MessageCircle, count: questions?.waiting },
    { id: 'certificates', label: t('Certificates'), title: t('Certificates'), sub: t('Print, sign, scan, then give it to the member'), icon: Award, count: certificates?.inReview },
    { id: 'changes', label: t('Changes'), title: t('Changes of details'), sub: t('Call back, approve, then it changes'), icon: UserPen, count: changesToDo },
    { id: 'phones', label: t('Phone numbers'), title: t('Phone numbers'), sub: t('Only a good number can be called back'), icon: Phone },
    { id: 'broadcasts', label: t('Messages'), title: t('Messages'), sub: t('Tell members something in the app'), icon: Megaphone, group: t('The app') },
    { id: 'content', label: t('Content'), title: t('Content'), sub: t('What members read in the app'), icon: FileText },
    { id: 'features', label: t('App controls'), title: t('App controls'), sub: t('Features, versions and maintenance'), icon: SlidersHorizontal },
    { id: 'audit', label: t('Security'), title: t('Security and audit'), sub: t('Sign-ins, blocks and the audit trail'), icon: ShieldAlert, group: t('Safety') },
    { id: 'health', label: t('Server health'), title: t('Server health'), sub: t('The server members depend on'), icon: Activity },
  ];
  const current = nav.find((x) => x.id === tab)!;

  // where the sliding highlight sits: each item is 38px, each group heading 30px
  let top = 0;
  let indicator = 0;
  nav.forEach((x) => {
    if (x.group) top += 30;
    if (x.id === tab) indicator = top;
    top += 38;
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (find.trim().length < 2) return;
    setSearch({ q: find.trim(), n: Date.now() });
    setTab('members');
  };

  const serverOk = health !== false && (!health || health.database.ok);

  return (
    <div className="app-window aw-calm mcc">
      <nav className="mcc-rail" aria-label={t('Mobile Control Center')}>
        <div className="mcc-brand">
          <span className="mcc-av"><Smartphone size={18} /></span>
          <div><strong>{t('Mobile Control')}</strong><span className="aw-meta">{t('Fibe member app')}</span></div>
        </div>
        <div className="mcc-nav-wrap" role="tablist" aria-orientation="vertical">
          <span className="mcc-ind" style={{ top: indicator }} aria-hidden="true" />
          {nav.map((x) => (
            <React.Fragment key={x.id}>
              {x.group && <div className="mcc-group" role="presentation">{x.group}</div>}
              <button type="button" role="tab" aria-selected={tab === x.id} className="mcc-nav" onClick={() => setTab(x.id)}>
                <x.icon size={16} /> {x.label}
                {!!x.count && <span className="mcc-badge" title={t('Waiting')}>{x.count}</span>}
              </button>
            </React.Fragment>
          ))}
        </div>
        <button type="button" className="mcc-row mcc-server" onClick={() => setTab('health')}>
          <span className={`mcc-pulse${serverOk ? '' : ' bad'}`} />
          <span className="mcc-grow">
            <strong>{serverOk ? t('Server is well') : t('Server needs a look')}</strong>
            {health && health.office && <span className="aw-meta">{health.office.isOpenNow ? `${t('Office open until')} ${health.office.close}` : t('Office closed')}</span>}
          </span>
        </button>
      </nav>

      <div className="mcc-main">
        <header className="mcc-top">
          <div>
            <h1>{current.title}</h1>
            <p className="aw-meta" style={{ margin: 0 }}>{current.sub}</p>
          </div>
          <form className="aw-input-wrap has-icon" role="search" onSubmit={submit}>
            <Search size={14} />
            <input className="aw-input" value={find} onChange={(e) => setFind(e.target.value)} aria-label={t('Find a member')} placeholder={t('Find any member, then press Enter')} />
          </form>
          <KovaAsk windowKey="WIN_MOBILE_CONTROL_CENTER" />
          <button type="button" onClick={closeWindow} className="aw-btn aw-btn-ghost"><X size={13} /> {t('Close')}</button>
        </header>

        <div className="aw-content" key={tab} role="tabpanel">
          {tab === 'dashboard' && <DashboardPanel onOpen={go} questionsWaiting={questions?.waiting ?? 0} certificatesWaiting={certificates?.inReview ?? 0} changesWaiting={changesToDo} />}
          {tab === 'members' && <MemberAccessPanel search={search} />}
          {tab === 'requests' && <ActivationRequestsPanel />}
          {tab === 'questions' && <QuestionsPanel onCounts={setQuestions} />}
          {tab === 'certificates' && <CertificatesPanel onCounts={setCertificates} />}
          {tab === 'changes' && <ChangesPanel onCounts={setChanges} />}
          {tab === 'phones' && <PhoneQualityPanel />}
          {tab === 'broadcasts' && <BroadcastsPanel />}
          {tab === 'content' && <ContentPanel />}
          {tab === 'features' && <FeaturesPanel />}
          {tab === 'audit' && <SecurityAuditPanel />}
          {tab === 'health' && <HealthPanel onEditHours={() => setTab('content')} />}
        </div>
      </div>
    </div>
  );
};

export default MobileControlCenter;
