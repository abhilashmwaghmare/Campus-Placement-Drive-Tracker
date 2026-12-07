import { ApplicationStage, DriveStatus } from '@prisma/client';
import { Router, type NextFunction, type Request, type Response } from 'express';
import type { Server as SocketIOServer } from 'socket.io';
import { z } from 'zod';
import { placementQueue, prisma } from './clients.js';
import { config } from './config.js';
import { queueJobsEnqueuedTotal } from './metrics.js';
import { AppError } from './middleware.js';

const createDriveSchema = z.object({
  companyName: z.string().trim().min(2).max(120),
  roleTitle: z.string().trim().min(2).max(120),
  packageLpa: z.coerce.number().positive().max(250),
  location: z.string().trim().min(2).max(120),
  driveDate: z.coerce.date(),
  minCgpa: z.coerce.number().min(0).max(10),
  maxSeats: z.coerce.number().int().min(1).max(500),
  status: z.nativeEnum(DriveStatus).optional().default(DriveStatus.OPEN),
});

const updateDriveStatusSchema = z.object({ status: z.nativeEnum(DriveStatus) });
const createApplicationSchema = z.object({
  studentName: z.string().trim().min(2).max(120),
  rollNumber: z.string().trim().min(3).max(40).toUpperCase(),
  email: z.string().trim().email().max(160),
  cgpa: z.coerce.number().min(0).max(10),
});
const updateStageSchema = z.object({
  stage: z.nativeEnum(ApplicationStage),
  notes: z.string().trim().max(500).optional(),
});
const uuidSchema = z.string().uuid();

const wrap =
  (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction): void => {
    void fn(req, res).catch(next);
  };

async function publishEvent(
  io: SocketIOServer,
  jobName: string,
  socketEvent: string,
  jobData: Record<string, unknown>,
  socketData: Record<string, unknown>,
  requestId: string,
): Promise<void> {
  await placementQueue.add(jobName, { ...jobData, requestId });
  queueJobsEnqueuedTotal.inc({ job_name: jobName });
  io.emit(socketEvent, {
    ...socketData,
    requestId,
    replicaId: config.replicaId,
    emittedAt: new Date().toISOString(),
  });
}

export function createApiRouter(io: SocketIOServer): Router {
  const router = Router();
  const meta = (req: Request) => ({ replicaId: config.replicaId, requestId: req.requestId });

  router.get(
    '/api/v1/stats',
    wrap(async (req, res) => {
      const [totalDrives, openDrives, totalApplications, offersExtended] = await Promise.all([
        prisma.placementDrive.count(),
        prisma.placementDrive.count({ where: { status: { in: [DriveStatus.OPEN, DriveStatus.INTERVIEWING] } } }),
        prisma.application.count(),
        prisma.application.count({ where: { stage: ApplicationStage.OFFERED } }),
      ]);
      res.json({
        data: { totalDrives, openDrives, totalApplications, offersExtended, activeSocketClients: io.engine.clientsCount },
        meta: meta(req),
      });
    }),
  );

  router.get(
    '/api/v1/drives',
    wrap(async (req, res) => {
      const statusParam = typeof req.query.status === 'string' ? req.query.status : undefined;
      const status = statusParam ? z.nativeEnum(DriveStatus).parse(statusParam) : undefined;
      const drives = await prisma.placementDrive.findMany({
        where: status ? { status } : undefined,
        include: { applications: { orderBy: { createdAt: 'desc' } } },
        orderBy: [{ driveDate: 'asc' }, { createdAt: 'desc' }],
      });
      res.json({ data: drives, meta: meta(req) });
    }),
  );

  router.get(
    '/api/v1/drives/:id',
    wrap(async (req, res) => {
      const drive = await prisma.placementDrive.findUnique({
        where: { id: uuidSchema.parse(req.params.id) },
        include: { applications: { orderBy: { createdAt: 'desc' } } },
      });
      if (!drive) throw new AppError(404, 'DRIVE_NOT_FOUND', 'Placement drive not found');
      res.json({ data: drive, meta: meta(req) });
    }),
  );

  router.post(
    '/api/v1/drives',
    wrap(async (req, res) => {
      const drive = await prisma.placementDrive.create({
        data: createDriveSchema.parse(req.body),
        include: { applications: true },
      });
      await publishEvent(
        io,
        'drive.created',
        'drive:created',
        { driveId: drive.id, companyName: drive.companyName, roleTitle: drive.roleTitle },
        { drive },
        req.requestId,
      );
      res.status(201).json({ data: drive, meta: meta(req) });
    }),
  );

  router.patch(
    '/api/v1/drives/:id/status',
    wrap(async (req, res) => {
      const id = uuidSchema.parse(req.params.id);
      const { status } = updateDriveStatusSchema.parse(req.body);
      const existing = await prisma.placementDrive.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'DRIVE_NOT_FOUND', 'Placement drive not found');

      const drive = await prisma.placementDrive.update({
        where: { id },
        data: { status },
        include: { applications: { orderBy: { createdAt: 'desc' } } },
      });
      await publishEvent(
        io,
        'drive.status_changed',
        'drive:updated',
        { driveId: drive.id, companyName: drive.companyName, previousStatus: existing.status, newStatus: drive.status },
        { drive },
        req.requestId,
      );
      res.json({ data: drive, meta: meta(req) });
    }),
  );

  router.post(
    '/api/v1/drives/:id/applications',
    wrap(async (req, res) => {
      const driveId = uuidSchema.parse(req.params.id);
      const input = createApplicationSchema.parse(req.body);
      const drive = await prisma.placementDrive.findUnique({
        where: { id: driveId },
        include: { _count: { select: { applications: true } } },
      });
      if (!drive) throw new AppError(404, 'DRIVE_NOT_FOUND', 'Placement drive not found');
      if (drive.status !== DriveStatus.OPEN) {
        throw new AppError(409, 'DRIVE_NOT_OPEN', `Drive is currently ${drive.status} and not accepting registrations`);
      }
      if (input.cgpa < Number(drive.minCgpa)) {
        throw new AppError(422, 'CGPA_BELOW_CUTOFF', `CGPA ${input.cgpa.toFixed(2)} is below cutoff ${Number(drive.minCgpa).toFixed(2)}`);
      }
      if (drive._count.applications >= drive.maxSeats) {
        throw new AppError(409, 'DRIVE_FULL', `Drive reached maximum capacity of ${drive.maxSeats} applicants`);
      }

      const application = await prisma.application.create({ data: { ...input, driveId } });
      await publishEvent(
        io,
        'application.submitted',
        'application:created',
        { driveId, applicationId: application.id, studentName: application.studentName, rollNumber: application.rollNumber },
        { driveId, application },
        req.requestId,
      );
      res.status(201).json({ data: application, meta: meta(req) });
    }),
  );

  router.patch(
    '/api/v1/applications/:id/stage',
    wrap(async (req, res) => {
      const id = uuidSchema.parse(req.params.id);
      const { stage, notes } = updateStageSchema.parse(req.body);
      const existing = await prisma.application.findUnique({ where: { id } });
      if (!existing) throw new AppError(404, 'APPLICATION_NOT_FOUND', 'Application not found');

      const application = await prisma.application.update({
        where: { id },
        data: { stage, ...(notes !== undefined ? { notes } : {}) },
      });
      await publishEvent(
        io,
        'application.stage_changed',
        'application:updated',
        {
          driveId: application.driveId,
          applicationId: application.id,
          studentName: application.studentName,
          previousStage: existing.stage,
          newStage: application.stage,
        },
        { driveId: application.driveId, application },
        req.requestId,
      );
      res.json({ data: application, meta: meta(req) });
    }),
  );

  router.get(
    '/api/v1/audit-events',
    wrap(async (req, res) => {
      const limit = Math.min(Math.max(Number(req.query.limit ?? 25) || 25, 1), 100);
      const events = await prisma.auditEvent.findMany({ orderBy: { createdAt: 'desc' }, take: limit });
      res.json({ data: events, meta: meta(req) });
    }),
  );

  return router;
}
