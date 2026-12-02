import React, { useId, useState } from 'react';
import { AlertCircle, AlertTriangle, ChevronDown, Eye, EyeOff, Info, Loader2 } from 'lucide-react';
import './calc.css';

/**
 * The small set of parts both calculator windows are built from. Long text never sits on the screen by default: it hides
 * behind an eye button (an explainer next to a label, or a whole block such as "How this is worked out").
 */

const ICON = { size: 16, strokeWidth: 1.5 } as const;

/** The eye. Shows a short text when pressed. `open` and `onToggle` belong to the caller. */
export const EyeButton: React.FC<{ open: boolean; onToggle: () => void; controls?: string | undefined; label?: string | undefined }> = ({ open, onToggle, controls, label = 'explanation' }) => (
  <button type="button" className="cx-eye" aria-expanded={open} aria-controls={controls} aria-label={`${open ? 'Hide' : 'Show'} ${label}`} data-tip={open ? 'Hide' : 'Explain'} data-tip-pos="bottom-end" onClick={onToggle}>
    {open ? <EyeOff {...ICON} /> : <Eye {...ICON} />}
  </button>
);

/** A label with an optional eye; the explanation opens under the control. */
export const Field: React.FC<{
  id?: string | undefined; label: string; explain?: React.ReactNode | undefined; error?: string | null | undefined; children: React.ReactNode;
}> = ({ id, label, explain, error, children }) => {
  const [open, setOpen] = useState(false);
  const note = useId();
  return (
    <div className="cx-field">
      <div className="cx-label-row">
        {id ? <label className="cx-label" htmlFor={id}>{label}</label> : <span className="cx-label">{label}</span>}
        {explain ? <EyeButton open={open} onToggle={() => setOpen((o) => !o)} controls={note} label={`explanation of ${label}`} /> : null}
      </div>
      {children}
      {explain && open ? <p id={note} className="cx-note">{explain}</p> : null}
      {error ? <p className="cx-error" role="alert">{error}</p> : null}
    </div>
  );
};

/** A label with an eye and nothing to type: a line of text that opens a longer one. */
export const Explainer: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => {
  const [open, setOpen] = useState(false);
  const note = useId();
  return (
    <div className="cx-field">
      <div className="cx-label-row">
        <span className="cx-label">{label}</span>
        <EyeButton open={open} onToggle={() => setOpen((o) => !o)} controls={note} label={`explanation of ${label}`} />
      </div>
      {open ? <p id={note} className="cx-note">{children}</p> : null}
    </div>
  );
};

/** One number box. `kind` keeps the typing clean; the parent holds the text. */
export const NumberBox: React.FC<{
  id: string; label: string; value: string; onChange: (v: string) => void; kind?: 'int' | 'decimal' | undefined;
  prefix?: string | undefined; suffix?: string | undefined; explain?: React.ReactNode | undefined; disabled?: boolean | undefined; placeholder?: string | undefined;
  clean: (kind: 'int' | 'decimal', v: string) => string;
}> = ({ id, label, value, onChange, kind = 'decimal', prefix, suffix, explain, disabled, placeholder, clean }) => (
  <Field id={id} label={label} explain={explain}>
    <div className={`cx-input-wrap ${prefix ? 'has-start' : ''} ${suffix ? 'has-end' : ''}`}>
      {prefix ? <span className="cx-affix cx-affix-start" aria-hidden="true">{prefix}</span> : null}
      <input
        id={id} type="text" inputMode={kind === 'int' ? 'numeric' : 'decimal'} autoComplete="off" className="aw-input"
        value={value} placeholder={placeholder} disabled={disabled} onChange={(e) => onChange(clean(kind, e.target.value))}
      />
      {suffix ? <span className="cx-affix cx-affix-end" aria-hidden="true">{suffix}</span> : null}
    </div>
  </Field>
);

/** A choice of a few, as one row of buttons. */
export function Seg<T extends string>({ label, ariaLabel, value, options, onChange, explain }: {
  label?: string | undefined; ariaLabel?: string | undefined; value: T; options: Array<{ value: T; label: string; tip?: string | undefined; tone?: 'ok' | 'info' | 'warn' | 'bad' | undefined }>; onChange: (v: T) => void; explain?: React.ReactNode | undefined;
}) {
  const inner = (
    <div className="cx-seg" role="radiogroup" aria-label={ariaLabel ?? label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} data-tip={o.tip} data-tone={o.tone} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
  return label ? <Field label={label} explain={explain}>{inner}</Field> : inner;
}

/** Tabs of one window: same look as Seg, but the role is tab. */
export function TabSeg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void }) {
  return (
    <div className="cx-seg" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

/** A heading of a group of fields. */
export const Group: React.FC<{ title?: string | undefined; children: React.ReactNode }> = ({ title, children }) => (
  <div className="cx-group">{title ? <h3 className="cx-group-title">{title}</h3> : null}{children}</div>
);

/** Optional inputs, closed until asked for. */
export const More: React.FC<{ title: string; children: React.ReactNode; defaultOpen?: boolean | undefined }> = ({ title, children, defaultOpen = false }) => {
  const [open, setOpen] = useState(defaultOpen);
  const body = useId();
  return (
    <div className="cx-more cx-group">
      <button type="button" className="cx-more-btn" aria-expanded={open} aria-controls={body} onClick={() => setOpen((o) => !o)}>
        <span>{title}</span><ChevronDown {...ICON} />
      </button>
      {open ? <div id={body} className="cx-group">{children}</div> : null}
    </div>
  );
};

/** The answer. One figure, one line under it. */
export const Hero: React.FC<{ label: string; value: string; sub?: React.ReactNode | undefined; pending?: boolean | undefined }> = ({ label, value, sub, pending }) => (
  <section className={`cx-hero ${pending ? 'is-pending' : ''}`} aria-live="polite">
    <p className="cx-hero-label">{label}</p>
    <p className="cx-hero-value">{value}</p>
    {sub ? <p className="cx-hero-sub">{sub}</p> : null}
  </section>
);

/** A few supporting figures in one ruled box. */
export const Facts: React.FC<{ items: Array<{ label: string; value: string; sub?: string | undefined }> }> = ({ items }) => (
  <dl className="cx-facts">
    {items.map((f) => (
      <div key={f.label} className="cx-fact"><dt>{f.label}</dt><dd>{f.value}</dd>{f.sub ? <small>{f.sub}</small> : null}</div>
    ))}
  </dl>
);

/** Two parts of a whole. The part that matters (the second) takes the accent; the first stays neutral. */
export const SplitBar: React.FC<{ a: { label: string; value: number; text: string }; b: { label: string; value: number; text: string }; ariaLabel: string }> = ({ a, b, ariaLabel }) => {
  const total = a.value + b.value;
  const pa = total > 0 ? (a.value / total) * 100 : 0;
  return (
    <div>
      <div className="cx-bar" role="img" aria-label={ariaLabel}>
        <span className="cx-bar-a" style={{ width: `${pa}%` }} />
        <span className="cx-bar-b" style={{ width: `${100 - pa}%` }} />
      </div>
      <div className="cx-bar-legend">
        <span><i className="cx-dot cx-dot-a" />{a.label} {a.text}</span>
        <span><i className="cx-dot" />{b.label} {b.text}</span>
      </div>
    </div>
  );
};

/** A quiet message. */
export const Notice: React.FC<{ tone?: 'warn' | 'error' | 'info'; children: React.ReactNode }> = ({ tone = 'warn', children }) => (
  <div className={`cx-notice ${tone === 'error' ? 'is-error' : tone === 'info' ? 'is-info' : ''}`} role={tone === 'error' ? 'alert' : 'status'}>
    {tone === 'error' ? <AlertCircle {...ICON} /> : tone === 'info' ? <Info {...ICON} /> : <AlertTriangle {...ICON} />}
    <div>{children}</div>
  </div>
);

/** Long text or a long table, closed until the eye is pressed. */
export const Reveal: React.FC<{ title: string; meta?: string | undefined; children: React.ReactNode; defaultOpen?: boolean | undefined }> = ({ title, meta, children, defaultOpen = false }) => {
  const [open, setOpen] = useState(defaultOpen);
  const body = useId();
  return (
    <section className="cx-reveal">
      <button type="button" className="cx-reveal-btn" aria-expanded={open} aria-controls={body} onClick={() => setOpen((o) => !o)}>
        {open ? <EyeOff {...ICON} /> : <Eye {...ICON} />}
        <span>{title}</span>
        {meta ? <span className="cx-reveal-meta">{meta}</span> : null}
      </button>
      {open ? <div id={body} className="cx-reveal-body">{children}</div> : null}
    </section>
  );
};

/** A numbered list of how a figure was worked out. */
export const Steps: React.FC<{ steps: string[] }> = ({ steps }) => (
  <ol className="cx-steps">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
);

export interface Col<T> { key: string; label: string; num?: boolean; muted?: boolean; strong?: boolean; render?: (row: T, index: number) => React.ReactNode }

/** A table of figures: header stays in view, numbers are right aligned and equal width. */
export function DataTable<T>({ cols, rows, foot, label }: { cols: Array<Col<T>>; rows: T[]; foot?: Array<React.ReactNode> | undefined; label: string }) {
  return (
    <div className="cx-table-wrap" tabIndex={0} role="region" aria-label={label}>
      <table className="cx-table">
        <thead><tr>{cols.map((c) => <th key={c.key} className={c.num ? 'is-num' : ''}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {cols.map((c) => (
                <td key={c.key} className={`${c.num ? 'is-num' : ''} ${c.muted ? 'is-muted' : ''} ${c.strong ? 'is-strong' : ''}`}>
                  {c.render ? c.render(r, i) : String((r as Record<string, unknown>)[c.key] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {foot ? <tfoot><tr>{foot.map((f, i) => <td key={i} className={cols[i]?.num ? 'is-num' : ''}>{f}</td>)}</tr></tfoot> : null}
      </table>
    </div>
  );
}

/** Before the first answer. */
export const Waiting: React.FC<{ icon: React.ReactNode; text: string }> = ({ icon, text }) => (
  <div className="cx-empty">{icon}<p>{text}</p></div>
);

/** The calculation state: a small spinner while the server works, a notice for a refused input. */
export const Status: React.FC<{ loading: boolean; error: string | null; fieldErrors?: Array<{ field?: string | undefined; message: string }> | undefined }> = ({ loading, error, fieldErrors }) => (
  <>
    {loading ? <span className="cx-status" role="status"><Loader2 size={14} strokeWidth={1.5} className="aw-spin" /> Calculating</span> : null}
    {error ? (
      <Notice tone="error">
        <div>{error}</div>
        {fieldErrors && fieldErrors.length > 0 ? <ul>{fieldErrors.map((f, i) => <li key={i}>{f.message}</li>)}</ul> : null}
      </Notice>
    ) : null}
  </>
);
