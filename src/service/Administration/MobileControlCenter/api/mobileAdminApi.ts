import { apiService } from '../../../../services/api';

// Staff API of the Mobile Control Center (backend: /admin/mobile/*). The authenticator-code prompt for sensitive actions
// is handled centrally by apiService (services/authCodeGate.ts), so no window needs its own code-entry UI.

export type AccessStatus = 'NOT_ACTIVATED' | 'REQUEST_PENDING' | 'ACTIVE' | 'LOCKED' | 'BLOCKED' | 'DEACTIVATED';
export type PhoneStatus = 'OK' | 'MISSING' | 'INVALID' | 'SHARED';

export interface MemberRow {
  mbno: string;
  name: string;
  accessStatus: AccessStatus;
  phoneStatus: PhoneStatus;
  lastLogin: string | null;
}

export interface MemberDetail {
  member: { mbno: string; name: string; isActive: boolean; phone: string | null; phoneStatus: PhoneStatus; phoneSharedCount: number };
  access: { status: AccessStatus; failedAttempts: number; lockedUntil?: string | null; activatedAt?: string | null; blockedReason?: string | null; blockedBy?: string | null };
  devices: Array<{ id: number; platform: string | null; model: string | null; appVersion: string | null; lastSeen: string | null; revoked: boolean; since: string }>;
  codes: Array<{ issuedBy: string; issuedAt: string; expiresAt: string; usedAt: string | null; burned: boolean; wrongAttempts: number }>;
  requests: Array<{ id: number; status: string; match: RequestMatch | null; createdAt: string; handledBy: string | null; handledAt: string | null; note: string | null }>;
  recentActivity: Array<{ at: string; event: string; result: string | null; detail: Record<string, unknown> | null }>;
}

export interface RequestMatch {
  dob: boolean;
  pan: boolean;
  phone: boolean;
  phoneStatus: PhoneStatus;
  phoneSharedCount: number;
}

export interface ActivationRequestRow {
  id: number;
  mbno: string;
  name: string;
  status: 'NEW' | 'CALLED_BACK' | 'APPROVED' | 'REJECTED';
  match: RequestMatch | null;
  phone: string | null;
  createdAt: string;
  handledBy: string | null;
  handledAt: string | null;
  note: string | null;
}

export interface IssuedCode {
  code: string;
  display: string;
  expiresAt: string;
  memberName: string;
}

export interface PhoneQualitySummary {
  activeMembers: number;
  ok: number;
  missing: number;
  invalid: number;
  shared: number;
  canSelfActivate: number;
  sharedNumbers: Array<{ phone: string; members: number }>;
}
export interface PhoneQualityMember { mbno: string; name: string; phone: string | null; sharedCount: number }

export interface FeatureFlagRow { key: string; enabled: boolean; description: string | null; updatedBy: string | null; updatedAt: string }
export interface AppVersionRow { platform: 'android' | 'ios'; latestVersion: string | null; minSupportedVersion: string | null; storeUrl: string | null; message: string | null; updatedBy: string | null; updatedAt: string }
export interface FeaturesState { flags: FeatureFlagRow[]; versions: AppVersionRow[]; maintenance: { enabled: boolean; message: string } }

export interface AuditRow {
  id: number; at: string; mbno: string | null; event: string; result: string | null; method: string | null; endpoint: string | null;
  statusCode: number | null; deviceRef: string | null; ip: string | null; appVersion: string | null; platform: string | null; detail: Record<string, unknown> | null;
}
export interface AuditFilter { mbno?: string; event?: string; result?: string; ip?: string; deviceId?: string; from?: string; to?: string; limit?: number; offset?: number }
export interface Monitors {
  last24h: { loginFailed: number; loginOk: number; appCodeFailed: number; activationFailed: number; lockouts: number; tokenReuse: number };
  topFailingIps: Array<{ ip: string; failures: number; members: number }>;
  topFailingMembers: Array<{ mbno: string; failures: number }>;
  lockedAccounts: number;
  activeBlocks: number;
}
export interface BlockRow { id: number; kind: 'IP' | 'DEVICE'; value: string; reason: string | null; blockedBy: string | null; blockedAt: string }

export interface AudienceInput { audience: 'ALL' | 'WING' | 'OFFICE' | 'LIST'; wing?: string; office?: number; mbnos?: string[] }
export interface BroadcastRow {
  id: number; title: string; message: string; type: string; audience: AudienceInput['audience']; wing: string | null; office: number | null;
  members: number; seen: number; publishAt: string; createdBy: string; createdAt: string; status: 'SENT' | 'SCHEDULED' | 'CANCELLED';
}
export interface BroadcastOptions { wings: Array<{ wing: string; name: string | null }>; offices: Array<{ office: number; name: string | null }>; dailyLimit: number }

export type ContentKey = 'faq' | 'contacts' | 'terms' | 'privacy';
export interface FaqItem { question: string; answer: string }
export interface OfficeHours { open: string; close: string; days: number[] }
export interface ContentState {
  office: OfficeHours;
  documents: Array<{ key: ContentKey; version: number | null; value: any; history: Array<{ version: number; updatedBy: string | null; updatedAt: string }> }>;
}

export type QuestionStatus = 'SENT' | 'READ' | 'ANSWERED';
export type QuestionTopic = 'loans' | 'savings' | 'deposit' | 'shares' | 'other';
export interface QuestionCounts { sent: number; read: number; answered: number; waiting: number }
export interface QuestionRow {
  id: string; mbno: string; name: string; topic: QuestionTopic; status: QuestionStatus; text: string; sentAt: string; readAt: string | null; answeredAt: string | null;
  lastMessageAt: string; openedBy: string | null; answeredBy: string | null; seenByMember: boolean;
}
export interface QuestionDetail extends QuestionRow { messages: Array<{ id: string; from: 'member' | 'office'; text: string; sentAt: string; by: string | null }> }

export type CertificateKind = 'share' | 'balance' | 'noDues';
export type CertificateStatus = 'IN_REVIEW' | 'READY' | 'REFUSED';
export interface CertificateCounts { inReview: number; ready: number; refused: number }
export interface CertificateRow {
  id: string; mbno: string; name: string; kind: CertificateKind; purpose: 'school' | 'bank' | 'visa' | 'other' | null; words: string | null; status: CertificateStatus;
  startedAt: string; readyAt: string | null; refusedAt: string | null; refusedReason: string | null; handledBy: string | null;
  scan: { version: string; by: string | null; at: string } | null; runningLoan: boolean; onApp: boolean;
}

export type ChangeWhat = 'phone' | 'address' | 'nominee';
export type ChangeStatus = 'SENT' | 'CALLED_BACK' | 'WAITING' | 'CHANGED' | 'REFUSED' | 'STOPPED';
export interface ChangeCounts { sent: number; calledBack: number; waiting: number }
export interface ChangeRow { id: string; mbno: string; name: string; what: ChangeWhat; status: ChangeStatus; sentAt: string; problem: 'CHANGED' | 'RULES' | 'APPROVER' | null }
export interface ChangeDetail extends ChangeRow {
  now: { value: string | null; relation: string | null }; next: { value: string | null; relation: string | null }; why: string | null; version: string; changedSince: boolean;
  phone: string | null; phoneStatus: PhoneStatus; phoneSharedCount: number; calledOldNumber: boolean; accessOk: boolean; mayApprove: boolean; needsOther: boolean;
  calledAt: string | null; calledBy: string | null; approvedAt: string | null; approvedBy: string | null; takesEffectAt: string | null;
  endedAt: string | null; endedBy: string | null; refusedReason: string | null; problemText: string | null; waitHours: number;
}

export interface AdoptionRow { name: string; members: number; activated: number }
export interface DashboardData {
  totals: { members: number; activated: number; lockedOrBlocked: number; phones: number; activationRequests: number; memberRequests: number; adoptionPercent: number | null };
  active: { day: number; week: number; month: number };
  daily: Array<{ date: string; members: number }>;
  versions: Array<{ platform: string; version: string; phones: number }>;
  events: Array<{ event: string; ok: number; failed: number; serverErrors: number }>;
  activationCode: { ok: number; failed: number; successPercent: number | null };
  wings: AdoptionRow[];
  offices: AdoptionRow[];
}

export interface HealthData {
  server: { version: string; startedAt: string; heapMb: number; heapLimitMb: number; pcMemoryPercent: number; disk: { freeGb: number; totalGb: number } | null };
  database: { ok: boolean; ms: number; connections: number | null; maxConnections: number | null; pool: { size: number; idle: number; waiting: number; max: number | null } | null };
  office: { open: string; close: string; days: number[]; isOpenNow: boolean; maintenance: boolean } | null;
  traffic: {
    requests: number; errors: number; errorPercent: number; busy: number; slowMs: number; slow: number; lastTunnelAt: string | null;
    slowest: Array<{ path: string; ms: number; status: number; at: string }>;
  };
  queue: { queueLength: number; mobileRunning: number };
  alerts: { telegram: boolean; discord: boolean };
}

const unwrap = (raw: any) => (raw && typeof raw === 'object' && 'data' in raw ? raw.data : raw);

async function call<T>(p: Promise<any>, fallback: string): Promise<T> {
  const raw = await p;
  if (raw?.success === false) throw new Error(raw.message || raw.error || fallback);
  return unwrap(raw) as T;
}

const base = '/admin/mobile';

export const mobileAdminApi = {
  phoneQuality: () => call<PhoneQualitySummary>(apiService.get(`${base}/phone-quality`), 'Could not load the phone report'),
  phoneQualityMembers: (status: string, offset = 0) =>
    call<PhoneQualityMember[]>(apiService.get(`${base}/phone-quality/members`, { params: { status, offset, limit: 100 } }), 'Could not load the list'),
  searchMembers: (q: string) => call<MemberRow[]>(apiService.get(`${base}/members`, { params: { q } }), 'Search failed'),
  memberDetail: (mbno: string) => call<MemberDetail>(apiService.get(`${base}/members/${mbno}`), 'Could not load the member'),
  issueCode: (mbno: string) => call<IssuedCode>(apiService.post(`${base}/members/${mbno}/activation-code`), 'Could not issue the code'),
  resetMpin: (mbno: string) => call<IssuedCode>(apiService.post(`${base}/members/${mbno}/reset-mpin`), 'Could not reset the MPIN'),
  unlock: (mbno: string) => call<{ status: string }>(apiService.post(`${base}/members/${mbno}/unlock`), 'Could not unlock'),
  block: (mbno: string, reason: string) => call<{ status: string }>(apiService.post(`${base}/members/${mbno}/block`, { reason }), 'Could not block'),
  unblock: (mbno: string) => call<{ status: string }>(apiService.post(`${base}/members/${mbno}/unblock`), 'Could not unblock'),
  signOutAll: (mbno: string) => call<{ devicesRevoked: number }>(apiService.post(`${base}/members/${mbno}/sign-out-all`), 'Could not sign out'),
  verifyAppCode: (mbno: string, code: string) =>
    call<{ result: 'ok' | 'wrong' | 'locked' | 'replay' | 'no_secret' | 'no_device' }>(apiService.post(`${base}/members/${mbno}/verify-app-code`, { code }), 'Could not check the code'),
  listRequests: (status: string) => call<ActivationRequestRow[]>(apiService.get(`${base}/activation-requests`, { params: { status } }), 'Could not load requests'),
  calledBack: (id: number, note?: string) => call<{ status: string }>(apiService.post(`${base}/activation-requests/${id}/called-back`, note ? { note } : {}), 'Could not save'),
  approve: (id: number) => call<IssuedCode>(apiService.post(`${base}/activation-requests/${id}/approve`), 'Could not approve'),
  reject: (id: number, note?: string) => call<{ status: string }>(apiService.post(`${base}/activation-requests/${id}/reject`, note ? { note } : {}), 'Could not reject'),

  // Features and releases (ES-241)
  features: () => call<FeaturesState>(apiService.get(`${base}/features`), 'Could not load the features'),
  setFlag: (key: string, enabled: boolean) => call<{ key: string; enabled: boolean }>(apiService.post(`${base}/features/flags/${key}`, { enabled }), 'Could not change the switch'),
  setVersion: (platform: string, v: { latestVersion: string; minSupportedVersion: string; storeUrl?: string | undefined; message?: string | undefined }) =>
    call<{ platform: string }>(apiService.post(`${base}/features/versions/${platform}`, v), 'Could not save the versions'),
  setMaintenance: (enabled: boolean, text: string) => call<{ enabled: boolean }>(apiService.post(`${base}/features/maintenance`, { enabled, message: text }), 'Could not change maintenance mode'),

  // Broadcasts (ES-240)
  broadcasts: () => call<BroadcastRow[]>(apiService.get(`${base}/broadcasts`), 'Could not load the messages'),
  broadcastOptions: () => call<BroadcastOptions>(apiService.get(`${base}/broadcasts/options`), 'Could not load the messages'),
  previewBroadcast: (a: AudienceInput) => call<{ members: number; withApp: number; unknown: string[] }>(apiService.post(`${base}/broadcasts/preview`, a), 'Could not check who will receive it'),
  sendBroadcast: (b: AudienceInput & { title: string; message: string; type: string; publishAt?: string }) => call<{ id: number }>(apiService.post(`${base}/broadcasts`, b), 'Could not send the message'),
  cancelBroadcast: (id: number) => call<{ status: string }>(apiService.post(`${base}/broadcasts/${id}/cancel`), 'Could not withdraw the message'),

  // Health (ES-244)
  health: () => call<HealthData>(apiService.get(`${base}/health`), 'Could not read the server health'),

  // Dashboard (ES-238)
  dashboard: () => call<DashboardData>(apiService.get(`${base}/dashboard`), 'Could not load the dashboard'),

  // Content (ES-242)
  content: () => call<ContentState>(apiService.get(`${base}/content`), 'Could not load the content'),
  contentVersion: (key: ContentKey, version: number) => call<{ value: any }>(apiService.get(`${base}/content/${key}/${version}`), 'Could not load the content'),
  publishContent: (key: ContentKey, value: unknown) => call<{ version: number }>(apiService.post(`${base}/content/${key}`, { value }), 'Could not save'),
  saveOffice: (o: OfficeHours) => call<OfficeHours>(apiService.post(`${base}/content/office`, o), 'Could not save'),

  // Questions from members (ES-1310)
  questions: (status: QuestionStatus | undefined, limit: number) =>
    call<{ counts: QuestionCounts; questions: QuestionRow[]; more: boolean }>(apiService.get(`${base}/questions`, { params: { status, limit } }), 'Could not load the questions'),
  questionCounts: () => call<QuestionCounts>(apiService.get(`${base}/questions/counts`), 'Could not load the questions'),
  openQuestion: (id: string) => call<QuestionDetail>(apiService.post(`${base}/questions/${id}/open`), 'Could not open the question'),
  answerQuestion: (id: string, text: string, lastMessageId: string) => call<QuestionDetail>(apiService.post(`${base}/questions/${id}/answer`, { text, lastMessageId }), 'Could not send the answer'),

  // Certificates for members (DOC-03, DOC-04)
  certificates: (status: CertificateStatus | undefined, limit: number) =>
    call<{ counts: CertificateCounts; may: Record<CertificateKind, boolean>; certificates: CertificateRow[]; more: boolean }>(apiService.get(`${base}/certificates`, { params: { status, limit } }), 'Could not load the certificates'),
  certificateCounts: () => call<CertificateCounts>(apiService.get(`${base}/certificates/counts`), 'Could not load the certificates'),
  startShareCertificate: (mbno: string) => call<CertificateRow>(apiService.post(`${base}/certificates/share`, { mbno }), 'Could not save'),
  certificatePaper: (id: string) => call<{ text: string }>(apiService.get(`${base}/certificates/${id}/paper`), 'Could not load the certificates'),
  uploadCertificateScan: (id: string, file: File) => {
    const body = new FormData();
    body.append('file', file);
    return call<CertificateRow>(apiService.request(`${base}/certificates/${id}/scan`, { method: 'POST', body, timeoutMs: 120000 }), 'Could not save');
  },
  certificateScan: async (id: string): Promise<Blob> => {
    const blob = await apiService.fetchProtectedFile(`${base}/certificates/${id}/scan`);
    if (!blob) throw new Error('Could not load the certificates');
    return blob;
  },
  giveCertificate: (id: string, version: string) => call<CertificateRow>(apiService.post(`${base}/certificates/${id}/give`, { version }), 'Could not save'),
  refuseCertificate: (id: string, reason: string) => call<CertificateRow>(apiService.post(`${base}/certificates/${id}/refuse`, { reason }), 'Could not save'),
  takeBackCertificate: (id: string) => call<CertificateRow>(apiService.post(`${base}/certificates/${id}/take-back`), 'Could not save'),

  // Changes of details (PRF-03)
  changes: (status: ChangeStatus | undefined, limit: number) =>
    call<{ on: boolean; counts: ChangeCounts; changes: ChangeRow[]; more: boolean }>(apiService.get(`${base}/changes`, { params: { status, limit } }), 'Could not load the changes'),
  changeCounts: () => call<ChangeCounts>(apiService.get(`${base}/changes/counts`), 'Could not load the changes'),
  change: (id: string) => call<ChangeDetail>(apiService.get(`${base}/changes/${id}`), 'Could not load the changes'),
  changeCalledBack: (id: string, phone: string) => call<ChangeDetail>(apiService.post(`${base}/changes/${id}/called-back`, { phone }), 'Could not save'),
  approveChange: (id: string, version: string, paper: boolean) => call<ChangeDetail>(apiService.post(`${base}/changes/${id}/approve`, { version, paper }), 'Could not save'),
  refuseChange: (id: string, reason: string) => call<ChangeDetail>(apiService.post(`${base}/changes/${id}/refuse`, { reason }), 'Could not save'),

  // Security and audit (ES-243)
  monitors: () => call<Monitors>(apiService.get(`${base}/monitors`), 'Could not load the monitors'),
  audit: (f: AuditFilter) => call<AuditRow[]>(apiService.get(`${base}/audit`, { params: { ...f } }), 'Could not search the audit trail'),
  auditExport: (f: AuditFilter) => call<{ fileName: string; csv: string }>(apiService.get(`${base}/audit/export`, { params: { ...f, limit: undefined, offset: undefined } }), 'Could not export'),
  blocklist: () => call<BlockRow[]>(apiService.get(`${base}/blocklist`), 'Could not load the block list'),
  blockTarget: (kind: 'IP' | 'DEVICE', value: string, reason: string) => call<{ id: number }>(apiService.post(`${base}/blocklist`, { kind, value, reason }), 'Could not block'),
  unblockTarget: (id: number) => call<{ unblocked: true }>(apiService.post(`${base}/blocklist/${id}/unblock`), 'Could not lift the block'),
};
