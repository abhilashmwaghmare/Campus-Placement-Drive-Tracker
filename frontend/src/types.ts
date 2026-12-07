export type DriveStatus = 'UPCOMING' | 'OPEN' | 'INTERVIEWING' | 'CLOSED';
export type ApplicationStage = 'APPLIED' | 'SHORTLISTED' | 'INTERVIEW' | 'OFFERED' | 'REJECTED';

export interface StudentApplication {
  id: string;
  driveId: string;
  studentName: string;
  rollNumber: string;
  email: string;
  cgpa: string | number;
  stage: ApplicationStage;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlacementDrive {
  id: string;
  companyName: string;
  roleTitle: string;
  packageLpa: string | number;
  location: string;
  driveDate: string;
  minCgpa: string | number;
  maxSeats: number;
  status: DriveStatus;
  createdAt: string;
  updatedAt: string;
  applications: StudentApplication[];
}

export interface AuditEvent {
  id: string;
  driveId: string | null;
  eventType: string;
  summary: string;
  requestId: string;
  sourceService: string;
  createdAt: string;
}

export interface DashboardStats {
  totalDrives: number;
  openDrives: number;
  totalApplications: number;
  offersExtended: number;
  activeSocketClients: number;
}

export interface ApiEnvelope<T> {
  data: T;
  meta: {
    replicaId: string;
    requestId: string;
  };
}
