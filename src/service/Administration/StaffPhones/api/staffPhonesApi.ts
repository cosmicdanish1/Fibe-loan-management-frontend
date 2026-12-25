import { apiService } from '../../../../services/api';

// Desktop side of the staff calculator app (backend: /staff-phones/*, right "Staff Phones").

export interface StaffPhoneRow {
  id: number;
  userId: number;
  username: string;
  name: string;
  appVersion: string | null;
  approvedBy: string;
  approvedAt: string;
  lastUsedAt: string | null;
  blockedAt: string | null;
  blockedBy: string | null;
}
export interface StaffUser { id: number; username: string }
export interface PhoneCode { code: string; expiresAt: string; userId: number; username: string; hasRight: boolean }

export interface Connection {
  enabled: boolean;
  listening: boolean;
  port: number;
  problem: string | null;
  addresses: string[];
  replacing: boolean;
  request: { serverId: string | null; society: string | null; csr: string; fingerprint: string } | null;
  certificate: { validTo: string; daysLeft: number; addressMatches: boolean } | null;
}

export interface ViewFilter { userId?: string; memberNo?: string; from?: string; to?: string }
export interface ViewRow { id: string; viewedAt: string; username: string; phoneName: string; memberNo: string; memberName: string }
export interface ViewPage { rows: ViewRow[]; total: number; page: number; limit: number; keptDays: number }

async function call<T>(p: Promise<unknown>, fallback: string): Promise<T> {
  const raw = (await p) as any;
  if (!raw || raw.success === false) throw new Error(raw?.message || raw?.error || fallback);
  return (raw.data !== undefined ? raw.data : raw) as T;
}

const base = '/staff-phones';

export const staffPhonesApi = {
  list: () => call<StaffPhoneRow[]>(apiService.get(base), 'Could not load the phones'),
  users: () => call<StaffUser[]>(apiService.get(`${base}/users`), 'Could not load the users'),
  createCode: (userId: number) => call<PhoneCode>(apiService.post(`${base}/codes`, { userId }), 'Could not make a code'),
  block: (id: number) => call<unknown>(apiService.post(`${base}/${id}/block`), 'Could not block the phone'),
  remove: (id: number) => call<unknown>(apiService.delete(`${base}/${id}`), 'Could not remove the phone'),
  settings: () => call<{ appLockMinutes: number }>(apiService.get(`${base}/settings`), 'Could not load the app settings'),
  saveSettings: (appLockMinutes: number) => call<{ appLockMinutes: number }>(apiService.put(`${base}/settings`, { appLockMinutes }), 'Could not save the setting'),
  connection: () => call<Connection>(apiService.get(`${base}/certificate`), 'Could not load the connection'),
  makeRequest: (society: string, serverId: string) => call<Connection>(apiService.post(`${base}/certificate/request`, { society, serverId }), 'Could not make the request'),
  install: (certificate: string) => call<Connection>(apiService.post(`${base}/certificate/install`, { certificate }), 'Could not install the certificate'),
  history: (f: ViewFilter, page: number) => call<ViewPage>(apiService.get(`${base}/history`, { params: { ...f, page } }), 'Could not load the history'),
};
