import React from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';
import { friendlyError, ApiFailure, FriendlyError } from '../../../utils/friendlyError';

/** What a report keeps when its load failed: the failed API answer, or just a sentence for a bad filter. */
export type ReportFailure = (ApiFailure & { filter?: boolean | undefined }) | string;

/** Turn whatever a report screen caught into one plain-language failure (never raw technical text). */
export function toReportError(failure: ReportFailure | null | undefined, reportName: string): (FriendlyError & { filter: boolean }) | null {
  if (!failure) return null;
  if (typeof failure === 'string') {
    // A sentence from the screen: it is shown as is, unless it is browser words.
    const fe = friendlyError({ message: failure }, `load ${reportName}`);
    const plain = fe.kind === 'network' ? fe.lines : [failure];
    return { ...fe, headline: fe.kind === 'network' ? fe.headline : `Could not load ${reportName}`, lines: plain, filter: false };
  }
  const fe = friendlyError(failure, `load ${reportName}`);
  return { ...fe, filter: !!failure.filter };
}

/**
 * "Could not load <report>: <reason> [Try again]" with the reference id in small grey text (ES-472).
 * It is a different panel from the "no data" empty state, so a failed load never looks like an empty report.
 * Bad filters (From after To, missing month) use `filter` and show the sentence without Try again.
 */
export const ReportError: React.FC<{
  failure: ReportFailure | null | undefined;
  reportName: string;
  onRetry?: (() => void) | undefined;
  retrying?: boolean | undefined;
}> = ({ failure, reportName, onRetry, retrying }) => {
  const fe = toReportError(failure, reportName);
  if (!fe) return null;
  return (
    <section className="aw-card" role="alert" data-testid="report-error" style={{ borderColor: 'var(--aw-danger)' }}>
      <div className="aw-empty" style={{ padding: 28, gap: 6 }}>
        <AlertTriangle size={28} style={{ color: 'var(--aw-danger)' }} />
        <p className="aw-strong">{fe.filter ? fe.lines[0] : fe.headline}</p>
        {!fe.filter && fe.lines.map((l, i) => <span key={i} className="aw-meta">{l}</span>)}
        {!fe.filter && onRetry && (
          <button type="button" className="aw-btn" disabled={retrying} onClick={onRetry} style={{ marginTop: 8 }}>
            <RotateCw size={13} style={{ marginRight: 6 }} />{retrying ? 'Trying again…' : 'Try again'}
          </button>
        )}
        {!fe.filter && fe.reference && (
          <span className="aw-meta" style={{ fontSize: 10.5, opacity: .7 }}>Reference: <span style={{ fontFamily: 'monospace' }}>{fe.reference}</span></span>
        )}
      </div>
    </section>
  );
};
