import { PrismaClient, DriveStatus, ApplicationStage } from '@prisma/client';

const prisma = new PrismaClient();

const SEED_DRIVES = [
  {
    id: '11111111-1111-4111-8111-111111111101',
    companyName: 'CloudScale Systems',
    roleTitle: 'Site Reliability Engineer (New Grad)',
    packageLpa: 18.5,
    location: 'Bengaluru (Hybrid)',
    driveDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
    minCgpa: 7.5,
    maxSeats: 25,
    status: DriveStatus.OPEN,
  },
  {
    id: '11111111-1111-4111-8111-111111111102',
    companyName: 'FinEdge Payments',
    roleTitle: 'Backend Platform Engineer',
    packageLpa: 14.0,
    location: 'Hyderabad (Onsite)',
    driveDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    minCgpa: 7.0,
    maxSeats: 40,
    status: DriveStatus.INTERVIEWING,
  },
  {
    id: '11111111-1111-4111-8111-111111111103',
    companyName: 'NovaAI Labs',
    roleTitle: 'Full-Stack Software Engineer',
    packageLpa: 22.0,
    location: 'Remote (India)',
    driveDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
    minCgpa: 8.0,
    maxSeats: 15,
    status: DriveStatus.UPCOMING,
  },
];

const SEED_APPLICATIONS = [
  {
    driveId: '11111111-1111-4111-8111-111111111101',
    studentName: 'Aarav Sharma',
    rollNumber: 'CS21B001',
    email: 'aarav.sharma@campus.edu',
    cgpa: 8.75,
    stage: ApplicationStage.SHORTLISTED,
    notes: 'Strong Linux and Kubernetes fundamentals',
  },
  {
    driveId: '11111111-1111-4111-8111-111111111101',
    studentName: 'Meera Nair',
    rollNumber: 'CS21B014',
    email: 'meera.nair@campus.edu',
    cgpa: 9.1,
    stage: ApplicationStage.INTERVIEW,
    notes: 'Cleared coding round with 100% score',
  },
  {
    driveId: '11111111-1111-4111-8111-111111111102',
    studentName: 'Rohan Kulkarni',
    rollNumber: 'EC21B042',
    email: 'rohan.kulkarni@campus.edu',
    cgpa: 8.2,
    stage: ApplicationStage.OFFERED,
    notes: 'Selected after system design panel',
  },
];

async function main(): Promise<void> {
  for (const drive of SEED_DRIVES) {
    await prisma.placementDrive.upsert({
      where: { id: drive.id },
      update: {},
      create: drive,
    });
  }

  for (const app of SEED_APPLICATIONS) {
    await prisma.application.upsert({
      where: {
        driveId_rollNumber: {
          driveId: app.driveId,
          rollNumber: app.rollNumber,
        },
      },
      update: {},
      create: app,
    });
  }

  const existingAuditCount = await prisma.auditEvent.count();
  if (existingAuditCount === 0) {
    await prisma.auditEvent.create({
      data: {
        driveId: '11111111-1111-4111-8111-111111111101',
        eventType: 'system.seeded',
        summary: 'Initialized campus placement database with 3 drives and 3 student applications',
        requestId: 'seed-bootstrap',
        sourceService: 'prisma-seed',
      },
    });
  }

  console.log(
    JSON.stringify({
      level: 'info',
      service: 'prisma-seed',
      msg: 'Seed completed successfully',
      drives: SEED_DRIVES.length,
      applications: SEED_APPLICATIONS.length,
    }),
  );
}

main()
  .catch((error: unknown) => {
    console.error(
      JSON.stringify({
        level: 'error',
        service: 'prisma-seed',
        msg: 'Seed failed',
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
