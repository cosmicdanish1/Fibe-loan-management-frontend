/** Plain facts drawn from the list of backups. Nothing here calls the server. */

export interface BackupLike { fileName: string; fileSize: number; createdAt: string }

export type BackupSource = 'auto' | 'manual' | 'dayend' | 'prerestore';

/** Who made it, from the file name the server gives it. */
export const sourceOf = (fileName: string): BackupSource => {
  const n = fileName.toLowerCase();
  if (n.startsWith('auto_')) return 'auto';
  if (n.startsWith('dayend_')) return 'dayend';
  if (n.startsWith('pre_restore_') || n.startsWith('pre-reset') || n.startsWith('pre_reset')) return 'prerestore';
  return 'manual';
};

export const isEncrypted = (fileName: string): boolean => fileName.toLowerCase().endsWith('.safe');

/** "3 hours ago", "2 days ago". Anything in the future reads as "just now". */
export const ageText = (iso: string, now: number = Date.now()): string => {
  const ts = new Date(iso).getTime();
  if (isNaN(ts)) return '—';
  const mins = Math.floor((now - ts) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} ${hrs === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.floor(hrs / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
};

export type Health = 'ok' | 'stale' | 'none' | 'down';

/**
 * Is the society's data protected? Down = the database cannot be reached; none = no backup at all;
 * stale = the newest one is older than the allowed age (36 hours: the nightly one may be late, a missed night is not);
 * ok = a recent backup exists.
 */
export const healthOf = (list: BackupLike[], connected: boolean | null, now: number = Date.now(), maxAgeHours = 36): Health => {
  if (connected === false) return 'down';
  if (list.length === 0) return 'none';
  const newest = Math.max(...list.map((b) => new Date(b.createdAt).getTime()).filter((n) => !isNaN(n)));
  if (!isFinite(newest)) return 'none';
  return now - newest > maxAgeHours * 3_600_000 ? 'stale' : 'ok';
};

export const newestOf = <T extends BackupLike>(list: T[]): T | null =>
  list.reduce<T | null>((a, b) => (!a || new Date(b.createdAt).getTime() > new Date(a.createdAt).getTime() ? b : a), null);

export const totalSize = (list: BackupLike[]): number => list.reduce((s, b) => s + (Number(b.fileSize) || 0), 0);

export type SourceFilter = 'all' | BackupSource;

export const countBySource = (list: BackupLike[]): Record<SourceFilter, number> => {
  const c: Record<SourceFilter, number> = { all: list.length, auto: 0, manual: 0, dayend: 0, prerestore: 0 };
  for (const b of list) c[sourceOf(b.fileName)] += 1;
  return c;
};

export const filterList = <T extends BackupLike>(list: T[], source: SourceFilter, query: string): T[] => {
  const q = query.trim().toLowerCase();
  return list.filter((b) => (source === 'all' || sourceOf(b.fileName) === source) && (!q || b.fileName.toLowerCase().includes(q)));
};

/** The last `n` backups, oldest first, for a size picture. */
export const sizeSeries = <T extends BackupLike>(list: T[], n = 20): T[] =>
  [...list].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()).slice(-n);
