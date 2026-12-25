import React from 'react';
import { useTranslation } from 'react-i18next';
import type { AccessStatus, CertificateStatus, ChangeStatus, PhoneStatus, QuestionStatus, QuestionTopic } from '../api/mobileAdminApi';

const tone = (c: string): React.CSSProperties => ({ color: c, background: `color-mix(in srgb, ${c} 12%, transparent)` });

const ACCESS_TONE: Record<AccessStatus, string> = {
  ACTIVE: 'var(--aw-success)',
  LOCKED: 'var(--aw-danger)',
  BLOCKED: 'var(--aw-danger)',
  REQUEST_PENDING: 'var(--aw-warning)',
  NOT_ACTIVATED: 'var(--aw-muted)',
  DEACTIVATED: 'var(--aw-muted)',
};

export const AccessPill: React.FC<{ status: AccessStatus }> = ({ status }) => {
  const { t } = useTranslation();
  const label: Record<AccessStatus, string> = {
    ACTIVE: t('Active'),
    LOCKED: t('Locked'),
    BLOCKED: t('Blocked'),
    REQUEST_PENDING: t('Request pending'),
    NOT_ACTIVATED: t('Not activated'),
    DEACTIVATED: t('Deactivated'),
  };
  return <span className="aw-pill" style={tone(ACCESS_TONE[status] ?? 'var(--aw-muted)')}>{label[status] ?? status}</span>;
};

export const PhonePill: React.FC<{ status: PhoneStatus; shared?: number }> = ({ status, shared }) => {
  const { t } = useTranslation();
  const map: Record<PhoneStatus, { text: string; color: string }> = {
    OK: { text: t('Phone OK'), color: 'var(--aw-success)' },
    MISSING: { text: t('No phone'), color: 'var(--aw-danger)' },
    INVALID: { text: t('Phone invalid'), color: 'var(--aw-danger)' },
    SHARED: { text: shared ? `${t('Shared by')} ${shared}` : t('Shared phone'), color: 'var(--aw-warning)' },
  };
  const m = map[status] ?? map.OK;
  return <span className="aw-pill" style={tone(m.color)}>{m.text}</span>;
};

export const QuestionPill: React.FC<{ status: QuestionStatus }> = ({ status }) => {
  const { t } = useTranslation();
  const map: Record<QuestionStatus, { text: string; color: string }> = {
    SENT: { text: t('New'), color: 'var(--aw-danger)' },
    READ: { text: t('Read'), color: 'var(--aw-warning)' },
    ANSWERED: { text: t('Answered'), color: 'var(--aw-success)' },
  };
  return <span className="aw-pill" style={tone(map[status].color)}>{map[status].text}</span>;
};

export const CertificatePill: React.FC<{ status: CertificateStatus }> = ({ status }) => {
  const { t } = useTranslation();
  const map: Record<CertificateStatus, { text: string; color: string }> = {
    IN_REVIEW: { text: t('In review'), color: 'var(--aw-warning)' },
    READY: { text: t('Ready'), color: 'var(--aw-success)' },
    REFUSED: { text: t('Refused'), color: 'var(--aw-danger)' },
  };
  return <span className="aw-pill" style={tone(map[status].color)}>{map[status].text}</span>;
};

export const ChangePill: React.FC<{ status: ChangeStatus }> = ({ status }) => {
  const { t } = useTranslation();
  const map: Record<ChangeStatus, { text: string; color: string }> = {
    SENT: { text: t('To call'), color: 'var(--aw-danger)' },
    CALLED_BACK: { text: t('To approve'), color: 'var(--aw-warning)' },
    WAITING: { text: t('Waiting time'), color: 'var(--aw-accent)' },
    CHANGED: { text: t('Changed'), color: 'var(--aw-success)' },
    REFUSED: { text: t('Refused'), color: 'var(--aw-danger)' },
    STOPPED: { text: t('Stopped'), color: 'var(--aw-muted)' },
  };
  return <span className="aw-pill" style={tone(map[status].color)}>{map[status].text}</span>;
};

export const useTopicLabel = () => {
  const { t } = useTranslation();
  const map: Record<QuestionTopic, string> = { loans: t('Loans'), savings: t('Savings'), deposit: 'RD/CD', shares: t('Shares'), other: t('Other') };
  return (topic: QuestionTopic) => map[topic] ?? topic;
};

export const MatchChip: React.FC<{ ok: boolean; label: string }> = ({ ok, label }) => (
  <span className="aw-pill" style={tone(ok ? 'var(--aw-success)' : 'var(--aw-danger)')}>{ok ? '✓' : '✗'} {label}</span>
);
