import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

// Settings > Quick Search (ES-736): turn the Ctrl+Space box on/off, change its key, choose where it works.
// The shortcut lives in the Electron main process; this screen only asks it to change and shows what happened.

const S = {
  text: 'var(--settings-text)',
  strong: 'var(--settings-text-strong)',
  dim: 'var(--settings-dim)',
  border: 'var(--settings-border)',
  fill: 'var(--settings-fill)',
};

interface Cfg {
  enabled: boolean;
  accelerator: string;
  scope: 'global' | 'app';
  backdrop: 'screen' | 'liquid' | 'plain';
  blurStrength: number;
  dimStrength: number;
  showMembers: boolean;
  showFrequent: boolean;
}

const DEFAULTS: Cfg = {
  enabled: true, accelerator: 'Control+Space', scope: 'global',
  backdrop: 'screen', blurStrength: 10, dimStrength: 25, showMembers: true, showFrequent: true,
};
interface Status { registered: string | null; requested: string; fallback: boolean; error?: string }

const qs = () => (window as any).electronAPI?.quickSearch;

/** Turns a key press into an Electron accelerator ("Control+Alt+K"), or null while only modifiers are held. */
function acceleratorFromEvent(e: React.KeyboardEvent): string | null {
  const c = e.code;
  let key: string | null = null;
  if (c === 'Space') key = 'Space';
  else if (/^Key[A-Z]$/.test(c)) key = c.slice(3);
  else if (/^Digit[0-9]$/.test(c)) key = c.slice(5);
  else if (/^F([1-9]|1\d|2[0-4])$/.test(c)) key = c;
  if (!key) return null;
  const mods: string[] = [];
  if (e.ctrlKey) mods.push('Control');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (e.metaKey) mods.push('Super');
  return [...mods, key].join('+');
}

export const QuickSearchSettings: React.FC<{ accent: string }> = ({ accent }) => {
  const { t } = useTranslation();
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [recording, setRecording] = useState(false);
  const [message, setMessage] = useState('');
  const available = !!qs();

  const load = useCallback(async () => {
    try {
      const r = await qs()?.getConfig();
      if (r) { setCfg({ ...DEFAULTS, ...r.config }); setStatus(r.status); }
    } catch { /* not running in the desktop app */ }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const save = async (patch: Partial<Cfg>) => {
    setMessage('');
    try {
      const r = await qs().setConfig(patch);
      if (r?.config) setCfg({ ...DEFAULTS, ...r.config });
      if (r?.status) setStatus(r.status);
      if (r?.error) setMessage(r.error);
    } catch (e) {
      setMessage(String((e as Error)?.message ?? e));
    }
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (!recording) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') { setRecording(false); return; }
    const accel = acceleratorFromEvent(e);
    if (!accel) return; // still holding modifiers
    setRecording(false);
    void save({ accelerator: accel });
  };

  if (!available) {
    return <p className="fz-small" style={{ color: S.dim }}>{t('Quick Search is part of the desktop app.')}</p>;
  }
  if (!cfg) return null;

  const row: React.CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '10px 0' };
  const shown = (cfg.accelerator || '').replace('Control', 'Ctrl');

  // Plain functions that return elements (called, not used as <Tags>), so a slider is not rebuilt while it is dragged.
  const Toggle = ({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) => (
    <button
      type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled}
      onClick={() => onChange(!on)}
      className="relative shrink-0 border-0 cursor-pointer"
      style={{ width: 42, height: 24, borderRadius: 12, background: on ? accent : S.border, opacity: disabled ? 0.5 : 1 }}
    >
      <span className="absolute block rounded-full" style={{ top: 3, left: 3, transform: on ? 'translateX(18px)' : 'none', width: 18, height: 18, background: '#fff', transition: 'transform .22s var(--aw-ease)' }} />
    </button>
  );

  // Sliders move freely and save when released, so the setting is not rewritten on every pixel.
  const Slider =
    ({ value, max, unit, disabled, onChange, onCommit }: { value: number; max: number; unit: string; disabled?: boolean; onChange: (v: number) => void; onCommit: (v: number) => void }) => (
      <div className="flex items-center gap-3 shrink-0" style={{ opacity: disabled ? 0.5 : 1 }}>
        <input
          type="range" min={0} max={max} step={1} value={value} disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          onPointerUp={(e) => onCommit(Number((e.target as HTMLInputElement).value))}
          onKeyUp={(e) => onCommit(Number((e.target as HTMLInputElement).value))}
          style={{ width: 150, accentColor: accent }}
        />
        <span className="fz-tiny tabular-nums" style={{ color: S.text, width: 38, textAlign: 'right' }}>{value}{unit}</span>
      </div>
    );

  const off = !cfg.enabled;

  return (
    <div className="space-y-1">
      <div style={row}>
        <div className="min-w-0">
          <span className="fz-body font-semibold block" style={{ color: S.strong }}>{t('Quick Search')}</span>
          <span className="fz-small block mt-0.5" style={{ color: S.dim }}>
            {t('A search box you open with a shortcut. Works only while you are logged in to the app.')}
          </span>
        </div>
        <button
          type="button" role="switch" aria-checked={cfg.enabled} aria-label={t('Quick Search')}
          onClick={() => void save({ enabled: !cfg.enabled })}
          className="relative shrink-0 border-0 cursor-pointer"
          style={{ width: 42, height: 24, borderRadius: 12, background: cfg.enabled ? accent : S.border }}
        >
          <span className="absolute block rounded-full" style={{ top: 3, left: 3, transform: cfg.enabled ? 'translateX(18px)' : 'none', width: 18, height: 18, background: '#fff', transition: 'transform .22s var(--aw-ease)' }} />
        </button>
      </div>

      <div style={row}>
        <div className="min-w-0">
          <span className="fz-body font-semibold block" style={{ color: S.strong }}>{t('Shortcut')}</span>
          <span className="fz-small block mt-0.5" style={{ color: S.dim }}>
            {t('Click the box, then press the keys you want. Esc cancels.')}
          </span>
        </div>
        <button
          type="button"
          onClick={() => { setMessage(''); setRecording(true); }}
          onKeyDown={onKey}
          onBlur={() => setRecording(false)}
          disabled={!cfg.enabled}
          className="rounded-lg px-3.5 fz-tiny font-semibold cursor-pointer shrink-0"
          style={{ height: 32, minWidth: 150, border: `1px solid ${recording ? accent : S.border}`, background: S.fill, color: S.text, opacity: cfg.enabled ? 1 : 0.5 }}
        >
          {recording ? t('Press keys…') : shown}
        </button>
      </div>

      <div style={row}>
        <div className="min-w-0">
          <span className="fz-body font-semibold block" style={{ color: S.strong }}>{t('Works')}</span>
          <span className="fz-small block mt-0.5" style={{ color: S.dim }}>
            {t('Everywhere on this PC while the app is open, or only while the app is the front window.')}
          </span>
        </div>
        <select
          value={cfg.scope}
          disabled={!cfg.enabled}
          onChange={(e) => void save({ scope: e.target.value as Cfg['scope'] })}
          className="rounded-lg px-2 fz-tiny cursor-pointer shrink-0"
          style={{ height: 32, border: `1px solid ${S.border}`, background: S.fill, color: S.text }}
        >
          <option value="global">{t('Anywhere on this PC')}</option>
          <option value="app">{t('Only when the app is focused')}</option>
        </select>
      </div>

      <div style={row}>
        <div className="min-w-0">
          <span className="fz-body font-semibold block" style={{ color: S.strong }}>{t('Box style')}</span>
          <span className="fz-small block mt-0.5" style={{ color: S.dim }}>
            {t('Screen blur: the whole screen softly blurred and darkened around a solid box. Liquid glass: the same, with a see-through glass box that bends the screen behind it. Plain: a small solid panel. The first two use a half-size picture of your screen taken in the background earlier, so opening is instant; it is kept in memory only, never saved or sent, and may be slightly out of date.')}
          </span>
        </div>
        <select
          value={cfg.backdrop}
          disabled={off}
          onChange={(e) => void save({ backdrop: e.target.value as Cfg['backdrop'] })}
          className="rounded-lg px-2 fz-tiny cursor-pointer shrink-0"
          style={{ height: 32, border: `1px solid ${S.border}`, background: S.fill, color: S.text }}
        >
          <option value="screen">{t('Screen blur')}</option>
          <option value="liquid">{t('Liquid glass')}</option>
          <option value="plain">{t('Plain panel')}</option>
        </select>
      </div>

      <div style={row}>
        <div className="min-w-0">
          <span className="fz-body font-semibold block" style={{ color: S.strong }}>{t('Blur strength')}</span>
          <span className="fz-small block mt-0.5" style={{ color: S.dim }}>{t('Screen blur and Liquid glass. Stronger toward the screen edges, clear near the box.')}</span>
        </div>
        {Slider({
          value: cfg.blurStrength, max: 30, unit: 'px', disabled: off || cfg.backdrop === 'plain',
          onChange: (v) => setCfg({ ...cfg, blurStrength: v }),
          onCommit: (v) => void save({ blurStrength: v }),
        })}
      </div>

      <div style={row}>
        <div className="min-w-0">
          <span className="fz-body font-semibold block" style={{ color: S.strong }}>{t('Darkness')}</span>
          <span className="fz-small block mt-0.5" style={{ color: S.dim }}>{t('Screen blur and Liquid glass. How dark the screen edges get. Keep it low for a light touch.')}</span>
        </div>
        {Slider({
          value: cfg.dimStrength, max: 60, unit: '%', disabled: off || cfg.backdrop === 'plain',
          onChange: (v) => setCfg({ ...cfg, dimStrength: v }),
          onCommit: (v) => void save({ dimStrength: v }),
        })}
      </div>

      <div style={row}>
        <div className="min-w-0">
          <span className="fz-body font-semibold block" style={{ color: S.strong }}>{t('Search members')}</span>
          <span className="fz-small block mt-0.5" style={{ color: S.dim }}>{t('Look up members by number or name while you type.')}</span>
        </div>
        {Toggle({ on: cfg.showMembers, disabled: off, label: t('Search members'), onChange: (v) => void save({ showMembers: v }) })}
      </div>

      <div style={row}>
        <div className="min-w-0">
          <span className="fz-body font-semibold block" style={{ color: S.strong }}>{t('Show most used windows')}</span>
          <span className="fz-small block mt-0.5" style={{ color: S.dim }}>{t('When the box is empty, list the windows you open most.')}</span>
        </div>
        {Toggle({ on: cfg.showFrequent, disabled: off, label: t('Show most used windows'), onChange: (v) => void save({ showFrequent: v }) })}
      </div>

      <div style={row}>
        <span className="fz-small" style={{ color: S.dim }}>{t('Put every Quick Search setting back to its original value.')}</span>
        <button
          type="button"
          onClick={() => void save(DEFAULTS as unknown as Partial<Cfg>)}
          className="rounded-lg px-3.5 fz-tiny font-semibold cursor-pointer shrink-0"
          style={{ height: 32, border: `1px solid ${S.border}`, background: S.fill, color: S.text }}
        >
          {t('Reset Quick Search')}
        </button>
      </div>

      {cfg.enabled && status && (
        <p className="fz-small" style={{ color: status.error || (!status.registered && cfg.scope === 'global') ? '#ef4444' : S.dim }}>
          {status.error
            ? status.error
            : status.registered
              ? status.fallback
                ? t('{{wanted}} is taken by Windows or another program, so {{used}} is used instead.', { wanted: status.requested.replace('Control', 'Ctrl'), used: status.registered.replace('Control', 'Ctrl') })
                : t('Active: press {{key}} to open it.', { key: status.registered.replace('Control', 'Ctrl') })
              : cfg.scope === 'app' ? t('Active while the app is the front window.') : ''}
        </p>
      )}
      {message && <p className="fz-small" style={{ color: '#ef4444' }}>{message}</p>}
    </div>
  );
};
