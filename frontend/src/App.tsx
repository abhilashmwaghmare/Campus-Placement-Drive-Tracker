import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { usePlacementSocket } from './socket';
import type {
  ApplicationStage,
  AuditEvent,
  DashboardStats,
  DriveStatus,
  PlacementDrive,
} from './types';

const DRIVE_STATUSES: DriveStatus[] = ['UPCOMING', 'OPEN', 'INTERVIEWING', 'CLOSED'];
const APPLICATION_STAGES: ApplicationStage[] = [
  'APPLIED',
  'SHORTLISTED',
  'INTERVIEW',
  'OFFERED',
  'REJECTED',
];

export function App() {
  const [drives, setDrives] = useState<PlacementDrive[]>([]);
  const [selectedDriveId, setSelectedDriveId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | DriveStatus>('ALL');
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [stats, setStats] = useState<DashboardStats>({
    totalDrives: 0,
    openDrives: 0,
    totalApplications: 0,
    offersExtended: 0,
    activeSocketClients: 0,
  });
  const [lastReplica, setLastReplica] = useState<string>('—');
  const [banner, setBanner] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [showDriveForm, setShowDriveForm] = useState(false);

  const [driveForm, setDriveForm] = useState({
    companyName: '',
    roleTitle: '',
    packageLpa: '16.0',
    location: 'Bengaluru (Hybrid)',
    driveDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    minCgpa: '7.5',
    maxSeats: '25',
    status: 'OPEN' as DriveStatus,
  });

  const [appForm, setAppForm] = useState({
    studentName: '',
    rollNumber: '',
    email: '',
    cgpa: '8.5',
  });

  const refreshStats = useCallback(async () => {
    try {
      const res = await api.getStats();
      setStats(res.data);
      setLastReplica(res.meta.replicaId);
    } catch {
      // Handled gracefully when initial load or reconnect runs
    }
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [drivesRes, statsRes, auditRes] = await Promise.all([
        api.getDrives(),
        api.getStats(),
        api.getAuditEvents(25),
      ]);
      setDrives(drivesRes.data);
      setStats(statsRes.data);
      setAuditEvents(auditRes.data);
      setLastReplica(drivesRes.meta.replicaId);
      setSelectedDriveId((prev) => prev ?? drivesRes.data[0]?.id ?? null);
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to load data' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const { connected, replicaId } = usePlacementSocket({
    onDriveCreated: (drive) => {
      setDrives((prev) => (prev.some((d) => d.id === drive.id) ? prev : [drive, ...prev]));
      setSelectedDriveId((prev) => prev ?? drive.id);
      void refreshStats();
    },
    onDriveUpdated: (drive) => {
      setDrives((prev) => prev.map((d) => (d.id === drive.id ? drive : d)));
      void refreshStats();
    },
    onApplicationCreated: (driveId, application) => {
      setDrives((prev) =>
        prev.map((drive) => {
          if (drive.id !== driveId) return drive;
          if (drive.applications.some((a) => a.id === application.id)) return drive;
          return { ...drive, applications: [application, ...drive.applications] };
        }),
      );
      void refreshStats();
    },
    onApplicationUpdated: (driveId, application) => {
      setDrives((prev) =>
        prev.map((drive) => {
          if (drive.id !== driveId) return drive;
          return {
            ...drive,
            applications: drive.applications.map((a) =>
              a.id === application.id ? application : a,
            ),
          };
        }),
      );
      void refreshStats();
    },
    onWorkerEvent: (event) => {
      setAuditEvents((prev) =>
        prev.some((e) => e.id === event.id) ? prev : [event, ...prev].slice(0, 30),
      );
    },
  });

  const filteredDrives = useMemo(
    () => (statusFilter === 'ALL' ? drives : drives.filter((d) => d.status === statusFilter)),
    [drives, statusFilter],
  );

  const selectedDrive = useMemo(
    () => drives.find((d) => d.id === selectedDriveId) ?? filteredDrives[0] ?? null,
    [drives, filteredDrives, selectedDriveId],
  );

  async function handleCreateDrive(event: FormEvent) {
    event.preventDefault();
    setBanner(null);
    try {
      const res = await api.createDrive({
        companyName: driveForm.companyName,
        roleTitle: driveForm.roleTitle,
        packageLpa: Number(driveForm.packageLpa),
        location: driveForm.location,
        driveDate: new Date(`${driveForm.driveDate}T09:00:00Z`).toISOString(),
        minCgpa: Number(driveForm.minCgpa),
        maxSeats: Number(driveForm.maxSeats),
        status: driveForm.status,
      });
      setSelectedDriveId(res.data.id);
      setShowDriveForm(false);
      setDriveForm((f) => ({ ...f, companyName: '', roleTitle: '' }));
      setBanner({
        kind: 'success',
        text: `Published ${res.data.companyName} drive (req: ${res.meta.requestId.slice(0, 8)})`,
      });
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Could not create drive' });
    }
  }

  async function handleDriveStatusChange(driveId: string, status: DriveStatus) {
    setBanner(null);
    try {
      const res = await api.updateDriveStatus(driveId, status);
      setBanner({
        kind: 'success',
        text: `Updated ${res.data.companyName} to ${status} (req: ${res.meta.requestId.slice(0, 8)})`,
      });
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Status update failed' });
    }
  }

  async function handleRegisterStudent(event: FormEvent) {
    event.preventDefault();
    if (!selectedDrive) return;
    setBanner(null);
    try {
      const res = await api.createApplication(selectedDrive.id, {
        studentName: appForm.studentName,
        rollNumber: appForm.rollNumber,
        email: appForm.email,
        cgpa: Number(appForm.cgpa),
      });
      setAppForm({ studentName: '', rollNumber: '', email: '', cgpa: '8.5' });
      setBanner({
        kind: 'success',
        text: `Registered ${res.data.studentName} (${res.data.rollNumber}) (req: ${res.meta.requestId.slice(0, 8)})`,
      });
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Registration failed' });
    }
  }

  async function handleStageChange(applicationId: string, stage: ApplicationStage) {
    setBanner(null);
    try {
      const res = await api.updateApplicationStage(applicationId, stage);
      setBanner({
        kind: 'success',
        text: `${res.data.studentName} moved to ${stage} (req: ${res.meta.requestId.slice(0, 8)})`,
      });
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Stage update failed' });
    }
  }

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <h1>Campus Placement &amp; Drive Tracker</h1>
          <p className="subtitle">
            Real-time placement operations powered by Socket.IO + Redis Pub/Sub + BullMQ
          </p>
        </div>
        <div className="status-pills">
          <span className={`pill ${connected ? 'pill-live' : 'pill-offline'}`}>
            <span className="dot" />
            {connected ? 'Live WebSocket' : 'Reconnecting...'}
          </span>
          <span className="pill pill-meta">WS Replica: {replicaId ?? '—'}</span>
          <span className="pill pill-meta">API Replica: {lastReplica}</span>
          <button className="btn btn-primary" onClick={() => setShowDriveForm((v) => !v)}>
            {showDriveForm ? 'Close Form' : '+ New Drive'}
          </button>
        </div>
      </header>

      {banner && (
        <div className={`banner banner-${banner.kind}`} role="status">
          <span>{banner.text}</span>
          <button className="banner-close" onClick={() => setBanner(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      <section className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Total Drives</span>
          <strong className="kpi-value">{stats.totalDrives}</strong>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Active Drives</span>
          <strong className="kpi-value">{stats.openDrives}</strong>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Applications</span>
          <strong className="kpi-value">{stats.totalApplications}</strong>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Offers Extended</span>
          <strong className="kpi-value accent-green">{stats.offersExtended}</strong>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Connected Clients</span>
          <strong className="kpi-value accent-blue">{stats.activeSocketClients}</strong>
        </div>
      </section>

      {showDriveForm && (
        <form className="card form-grid" onSubmit={handleCreateDrive}>
          <h2 className="span-full">Publish New Campus Drive</h2>
          <label>
            Company Name
            <input
              required
              value={driveForm.companyName}
              onChange={(e) => setDriveForm({ ...driveForm, companyName: e.target.value })}
              placeholder="Acme Cloud Corp"
            />
          </label>
          <label>
            Role Title
            <input
              required
              value={driveForm.roleTitle}
              onChange={(e) => setDriveForm({ ...driveForm, roleTitle: e.target.value })}
              placeholder="Platform DevOps Engineer"
            />
          </label>
          <label>
            Package (LPA)
            <input
              required
              type="number"
              step="0.5"
              min="1"
              value={driveForm.packageLpa}
              onChange={(e) => setDriveForm({ ...driveForm, packageLpa: e.target.value })}
            />
          </label>
          <label>
            Location
            <input
              required
              value={driveForm.location}
              onChange={(e) => setDriveForm({ ...driveForm, location: e.target.value })}
            />
          </label>
          <label>
            Drive Date
            <input
              required
              type="date"
              value={driveForm.driveDate}
              onChange={(e) => setDriveForm({ ...driveForm, driveDate: e.target.value })}
            />
          </label>
          <label>
            Min CGPA
            <input
              required
              type="number"
              step="0.1"
              min="0"
              max="10"
              value={driveForm.minCgpa}
              onChange={(e) => setDriveForm({ ...driveForm, minCgpa: e.target.value })}
            />
          </label>
          <label>
            Max Seats
            <input
              required
              type="number"
              min="1"
              max="500"
              value={driveForm.maxSeats}
              onChange={(e) => setDriveForm({ ...driveForm, maxSeats: e.target.value })}
            />
          </label>
          <label>
            Initial Status
            <select
              value={driveForm.status}
              onChange={(e) => setDriveForm({ ...driveForm, status: e.target.value as DriveStatus })}
            >
              {DRIVE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <div className="span-full form-actions">
            <button type="submit" className="btn btn-primary">
              Create &amp; Broadcast Drive
            </button>
          </div>
        </form>
      )}

      <main className="workspace-grid">
        <section className="card">
          <div className="section-header">
            <h2>Placement Drives</h2>
            <div className="filter-tabs">
              {(['ALL', ...DRIVE_STATUSES] as const).map((status) => (
                <button
                  key={status}
                  className={`tab ${statusFilter === status ? 'tab-active' : ''}`}
                  onClick={() => setStatusFilter(status)}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <p className="muted">Loading drives...</p>
          ) : filteredDrives.length === 0 ? (
            <p className="muted">No placement drives match this filter.</p>
          ) : (
            <div className="drive-list">
              {filteredDrives.map((drive) => {
                const count = drive.applications.length;
                const pct = Math.min(100, Math.round((count / drive.maxSeats) * 100));
                const isSelected = selectedDrive?.id === drive.id;
                return (
                  <article
                    key={drive.id}
                    className={`drive-card ${isSelected ? 'drive-card-selected' : ''}`}
                    onClick={() => setSelectedDriveId(drive.id)}
                  >
                    <div className="drive-card-top">
                      <div>
                        <h3>{drive.companyName}</h3>
                        <p className="role-title">{drive.roleTitle}</p>
                      </div>
                      <select
                        aria-label={`Status for ${drive.companyName}`}
                        className={`badge badge-${drive.status.toLowerCase()}`}
                        value={drive.status}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          void handleDriveStatusChange(drive.id, e.target.value as DriveStatus)
                        }
                      >
                        {DRIVE_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="drive-meta">
                      <span>{Number(drive.packageLpa).toFixed(1)} LPA</span>
                      <span>Min CGPA {Number(drive.minCgpa).toFixed(2)}</span>
                      <span>{drive.location}</span>
                      <span>{new Date(drive.driveDate).toLocaleDateString()}</span>
                    </div>
                    <div className="capacity-bar">
                      <div className="capacity-fill" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="capacity-label">
                      {count} / {drive.maxSeats} seats filled
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="card">
          <div className="section-header">
            <h2>
              {selectedDrive ? `${selectedDrive.companyName} — Applicants` : 'Select a Drive'}
            </h2>
            {selectedDrive && (
              <span className="muted">
                Cutoff: {Number(selectedDrive.minCgpa).toFixed(2)} CGPA
              </span>
            )}
          </div>

          {selectedDrive ? (
            <>
              <form className="inline-form" onSubmit={handleRegisterStudent}>
                <input
                  required
                  placeholder="Student Name"
                  value={appForm.studentName}
                  onChange={(e) => setAppForm({ ...appForm, studentName: e.target.value })}
                />
                <input
                  required
                  placeholder="Roll No (e.g. CS21B099)"
                  value={appForm.rollNumber}
                  onChange={(e) => setAppForm({ ...appForm, rollNumber: e.target.value })}
                />
                <input
                  required
                  type="email"
                  placeholder="student@campus.edu"
                  value={appForm.email}
                  onChange={(e) => setAppForm({ ...appForm, email: e.target.value })}
                />
                <input
                  required
                  type="number"
                  step="0.05"
                  min="0"
                  max="10"
                  placeholder="CGPA"
                  value={appForm.cgpa}
                  onChange={(e) => setAppForm({ ...appForm, cgpa: e.target.value })}
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={selectedDrive.status !== 'OPEN'}
                  title={
                    selectedDrive.status !== 'OPEN'
                      ? 'Set drive status to OPEN to accept registrations'
                      : 'Register student'
                  }
                >
                  Register
                </button>
              </form>

              {selectedDrive.applications.length === 0 ? (
                <p className="muted">No student applications yet.</p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Student</th>
                        <th>Roll No</th>
                        <th>CGPA</th>
                        <th>Stage</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedDrive.applications.map((app) => (
                        <tr key={app.id}>
                          <td>
                            <div className="student-name">{app.studentName}</div>
                            <div className="student-email">{app.email}</div>
                          </td>
                          <td>
                            <code>{app.rollNumber}</code>
                          </td>
                          <td>{Number(app.cgpa).toFixed(2)}</td>
                          <td>
                            <select
                              aria-label={`Stage for ${app.studentName}`}
                              className={`stage-select stage-${app.stage.toLowerCase()}`}
                              value={app.stage}
                              onChange={(e) =>
                                void handleStageChange(app.id, e.target.value as ApplicationStage)
                              }
                            >
                              {APPLICATION_STAGES.map((stage) => (
                                <option key={stage} value={stage}>
                                  {stage}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <p className="muted">Pick a placement drive on the left to manage its pipeline.</p>
          )}
        </section>

        <aside className="card feed-card">
          <div className="section-header">
            <h2>Live Worker Event Feed</h2>
            <span className="muted">BullMQ → Redis Emitter</span>
          </div>
          <ul className="event-feed">
            {auditEvents.map((ev) => (
              <li key={ev.id} className="event-item">
                <div className="event-head">
                  <span className="event-type">{ev.eventType}</span>
                  <span className="event-time">
                    {new Date(ev.createdAt).toLocaleTimeString()}
                  </span>
                </div>
                <p className="event-summary">{ev.summary}</p>
                <div className="event-meta">
                  <span>by {ev.sourceService}</span>
                  <code>req:{ev.requestId.slice(0, 8)}</code>
                </div>
              </li>
            ))}
          </ul>
        </aside>
      </main>
    </div>
  );
}
