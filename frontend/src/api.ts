import type {
  ApiEnvelope,
  ApplicationStage,
  AuditEvent,
  DashboardStats,
  DriveStatus,
  PlacementDrive,
  StudentApplication,
} from './types';

const API_BASE = import.meta.env.VITE_API_URL ?? '';

function generateRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `web-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function request<T>(path: string, init?: RequestInit): Promise<ApiEnvelope<T>> {
  const requestId = generateRequestId();
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Request-ID': requestId,
      ...(init?.headers ?? {}),
    },
  });

  const body = (await response.json()) as ApiEnvelope<T> & {
    error?: { code: string; message: string; requestId?: string };
  };

  if (!response.ok) {
    const errReqId = body.error?.requestId ?? response.headers.get('x-request-id') ?? requestId;
    throw new Error(`${body.error?.message ?? 'Request failed'} (req: ${errReqId.slice(0, 8)})`);
  }

  return body;
}

export const api = {
  getDrives: () => request<PlacementDrive[]>('/api/v1/drives'),
  getStats: () => request<DashboardStats>('/api/v1/stats'),
  getAuditEvents: (limit = 25) => request<AuditEvent[]>(`/api/v1/audit-events?limit=${limit}`),
  createDrive: (payload: {
    companyName: string;
    roleTitle: string;
    packageLpa: number;
    location: string;
    driveDate: string;
    minCgpa: number;
    maxSeats: number;
    status: DriveStatus;
  }) =>
    request<PlacementDrive>('/api/v1/drives', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateDriveStatus: (driveId: string, status: DriveStatus) =>
    request<PlacementDrive>(`/api/v1/drives/${driveId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  createApplication: (
    driveId: string,
    payload: { studentName: string; rollNumber: string; email: string; cgpa: number },
  ) =>
    request<StudentApplication>(`/api/v1/drives/${driveId}/applications`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateApplicationStage: (applicationId: string, stage: ApplicationStage, notes?: string) =>
    request<StudentApplication>(`/api/v1/applications/${applicationId}/stage`, {
      method: 'PATCH',
      body: JSON.stringify({ stage, notes }),
    }),
};
