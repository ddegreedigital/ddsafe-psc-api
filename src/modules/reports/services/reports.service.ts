import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { ClientServiceReport } from '../interfaces/service-report.interface';
import { GenerateReportDto } from '../dto/generate-report.dto';
import { GRANTS_PORT, IGrantsPort } from '../../grants/interfaces/grants-port.interface';
import { ContractsService } from '../../contracts/services/contracts.service';
import { RosterService } from '../../roster/services/roster.service';
import { IncidentsService } from '../../incidents/services/incidents.service';
import { AuditsService } from '../../audits/services/audits.service';
import {
  AssignmentStatus,
  GrantStatus,
  IncidentStatus,
} from '../../../common/enums/status.enum';

@Injectable()
export class ReportsService {
  private reports: Map<string, ClientServiceReport> = new Map();

  constructor(
    @Inject(GRANTS_PORT) private readonly grantsPort: IGrantsPort,
    private readonly contractsService: ContractsService,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly rosterService?: RosterService,
    @Optional() private readonly incidentsService?: IncidentsService,
    @Optional() private readonly auditsService?: AuditsService,
  ) {
    // Seed initial published service report for OderaSafe Estate in memory
    const defaultPscId = 'psc-secureforce-001';
    const seedReport: ClientServiceReport = {
      id: 'report-001',
      pscId: defaultPscId,
      estateId: 'estate-oderasafe',
      estateName: 'OderaSafe Estate',
      contractReference: 'CNT-ODERA-2026-001',
      reportingPeriod: 'September 2026',
      startDate: new Date('2026-09-01T00:00:00.000Z'),
      endDate: new Date('2026-09-30T23:59:59.000Z'),
      metrics: {
        totalScheduledShifts: 600,
        completedShifts: 592,
        noShowShifts: 2,
        lateArrivalShifts: 6,
        attendanceSlaPercent: 98.7,
        totalPatrolCheckpointsExpected: 1440,
        totalPatrolCheckpointsScanned: 1398,
        patrolComplianceSlaPercent: 97.1,
        totalIncidentsReported: 2,
        totalSosTriggered: 0,
        averageIncidentResponseTimeMinutes: 3.5,
        totalAuditsConducted: 2,
        correctiveActionsResolved: 2,
        overallSlaMet: true,
      },
      executiveSummary:
        'SecureForce operations achieved 98.7% roster coverage and 97.1% patrol compliance during September, exceeding agreed SLA targets.',
      isPublishedToClient: true,
      publishedAt: new Date('2026-10-02'),
      publishedBy: 'Managing Director (PSC Super-Admin)',
      createdAt: new Date('2026-10-01'),
      updatedAt: new Date('2026-10-02'),
    };

    this.reports.set(seedReport.id, seedReport);
  }

  private mapFromDb(db: any): ClientServiceReport {
    const cached = this.reports.get(db.id);
    const rawMetrics = (db.metrics as Record<string, any>) || {};
    const meta = rawMetrics.__meta || {};
    const cleanMetrics = { ...rawMetrics };
    delete cleanMetrics.__meta;

    return {
      id: db.id,
      pscId: db.pscId,
      estateId: db.estateId,
      estateName:
        db.estateId === 'estate-oderasafe'
          ? 'OderaSafe Estate'
          : `Estate ${db.estateId}`,
      contractReference:
        meta.contractReference || cached?.contractReference || 'CNT-ODERA-2026-001',
      reportingPeriod: db.reportingPeriod,
      startDate: db.startDate,
      endDate: db.endDate,
      metrics: cleanMetrics as any,
      executiveSummary:
        meta.executiveSummary ||
        cached?.executiveSummary ||
        `Operational performance report for ${db.reportingPeriod}.`,
      isPublishedToClient:
        meta.isPublishedToClient ?? cached?.isPublishedToClient ?? false,
      publishedAt: meta.publishedAt
        ? new Date(meta.publishedAt)
        : cached?.publishedAt,
      publishedBy: meta.publishedBy || cached?.publishedBy,
      createdAt: db.generatedAt,
      updatedAt: meta.publishedAt
        ? new Date(meta.publishedAt)
        : cached?.updatedAt || db.generatedAt,
    };
  }

  /**
   * Step 15: Compile Real Operational Records & Generate Service Report
   */
  async generateReport(
    pscId: string,
    dto: GenerateReportDto,
    generatedBy: string = 'supreme.guard@secureforce.ng',
  ): Promise<ClientServiceReport> {
    // 1. Verify PSC holds an active grant for this estate
    const grant = await this.grantsPort.findActiveGrant(pscId, dto.estateId);
    if (!grant || grant.status !== GrantStatus.ACTIVE) {
      throw new ForbiddenException(
        `Cannot generate report: No active access grant found for estate ${dto.estateId}`,
      );
    }

    // 2. Fetch contract for reference & SLA thresholds
    const contracts = await this.contractsService.listContracts(pscId, dto.estateId);
    const contract = contracts.find((c) => c.id === grant.contractId) || contracts[0];
    const contractRef = contract ? contract.contractReference : 'CNT-DIRECT-001';

    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);

    // 3. Aggregate real operational records (shifts, patrol scans, incidents, audits)
    const shifts = this.rosterService
      ? await this.rosterService.listAssignments(pscId, {
          estateId: dto.estateId,
          startDate: dto.startDate,
          endDate: dto.endDate,
        })
      : [];
    const nonReplacedShifts = shifts.filter(
      (s) => s.assignmentStatus !== AssignmentStatus.REPLACED,
    );
    const totalScheduledShifts = nonReplacedShifts.length;
    const noShowShifts = nonReplacedShifts.filter(
      (s) => s.assignmentStatus === AssignmentStatus.NO_SHOW,
    ).length;
    const lateArrivalShifts = nonReplacedShifts.filter(
      (s) => s.assignmentStatus === AssignmentStatus.LATE,
    ).length;
    const completedShifts = nonReplacedShifts.filter(
      (s) => s.assignmentStatus !== AssignmentStatus.NO_SHOW,
    ).length;

    const audits = this.auditsService
      ? await this.auditsService.listAudits(pscId, dto.estateId)
      : [];

    const attendanceSlaPercent =
      totalScheduledShifts > 0
        ? Math.round((completedShifts / totalScheduledShifts) * 1000) / 10
        : audits.length > 0
          ? Math.round(
              (audits.reduce((sum, a) => sum + a.attendanceScorePercent, 0) /
                audits.length) *
                10,
            ) / 10
          : 100;

    const shiftScansCount = nonReplacedShifts.reduce(
      (sum, s) => sum + (s.patrolScans?.length || 0),
      0,
    );
    let hubScansCount = 0;
    let missedPatrolCount = 0;
    if (this.prisma?.isDbConnected) {
      try {
        [hubScansCount, missedPatrolCount] = await Promise.all([
          this.prisma.patrolScan.count({
            where: {
              estateId: dto.estateId,
              scannedAt: { gte: startDate, lte: endDate },
            },
          }),
          this.prisma.patrolAlert.count({
            where: {
              estateId: dto.estateId,
              resolved: false,
              createdAt: { gte: startDate, lte: endDate },
            },
          }),
        ]);
      } catch {
        // Fallback when Hub patrol records are unavailable
      }
    }

    const totalPatrolCheckpointsScanned = shiftScansCount + hubScansCount;
    const totalPatrolCheckpointsExpected =
      totalPatrolCheckpointsScanned + missedPatrolCount;

    const patrolComplianceSlaPercent =
      totalPatrolCheckpointsExpected > 0
        ? Math.round(
            (totalPatrolCheckpointsScanned / totalPatrolCheckpointsExpected) *
              1000,
          ) / 10
        : audits.length > 0
          ? Math.round(
              (audits.reduce((sum, a) => sum + a.patrolComplianceScorePercent, 0) /
                audits.length) *
                10,
            ) / 10
          : 100;

    const allEvents = this.incidentsService
      ? await this.incidentsService.listIncidents(pscId, dto.estateId)
      : [];
    const periodEvents = allEvents.filter((e) => {
      const created = new Date(e.createdAt);
      return created >= startDate && created <= endDate;
    });
    const totalIncidentsReported = periodEvents.filter((e) => !e.isSos).length;
    const totalSosTriggered = periodEvents.filter((e) => e.isSos).length;

    const resolvedEvents = periodEvents.filter(
      (e) => e.status === IncidentStatus.RESOLVED && e.resolvedAt,
    );
    const averageIncidentResponseTimeMinutes =
      resolvedEvents.length > 0
        ? Math.round(
            (resolvedEvents.reduce((sum, e) => {
              const diffMin =
                (new Date(e.resolvedAt!).getTime() -
                  new Date(e.createdAt).getTime()) /
                60000;
              return sum + Math.max(0.5, diffMin);
            }, 0) /
              resolvedEvents.length) *
              10,
          ) / 10
        : 0;

    const totalAuditsConducted = audits.length;
    const correctiveActionsResolved = audits.reduce(
      (sum, a) =>
        sum + a.correctiveActions.filter((ca) => ca.status === 'RESOLVED').length,
      0,
    );

    const minAttendanceTarget =
      contract?.serviceLevelAgreements?.minAttendanceRatePercent ?? 95;
    const minPatrolTarget =
      contract?.serviceLevelAgreements?.patrolCoveragePercent ?? 90;
    const overallSlaMet =
      attendanceSlaPercent >= minAttendanceTarget &&
      patrolComplianceSlaPercent >= minPatrolTarget;

    const id = `report-${Date.now()}`;
    const report: ClientServiceReport = {
      id,
      pscId,
      estateId: dto.estateId,
      estateName:
        dto.estateId === 'estate-oderasafe'
          ? 'OderaSafe Estate'
          : `Estate ${dto.estateId}`,
      contractReference: contractRef,
      reportingPeriod: dto.reportingPeriod,
      startDate,
      endDate,
      metrics: {
        totalScheduledShifts,
        completedShifts,
        noShowShifts,
        lateArrivalShifts,
        attendanceSlaPercent,
        totalPatrolCheckpointsExpected,
        totalPatrolCheckpointsScanned,
        patrolComplianceSlaPercent,
        totalIncidentsReported,
        totalSosTriggered,
        averageIncidentResponseTimeMinutes,
        totalAuditsConducted,
        correctiveActionsResolved,
        overallSlaMet,
      },
      executiveSummary:
        dto.executiveSummary ||
        `Operational performance report for ${dto.reportingPeriod}. Attendance SLA: ${attendanceSlaPercent}%, Patrol Compliance: ${patrolComplianceSlaPercent}%.`,
      isPublishedToClient: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.reports.set(id, report);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscReport.create({
          data: {
            id,
            pscId,
            estateId: dto.estateId,
            reportingPeriod: dto.reportingPeriod,
            startDate,
            endDate,
            metrics: {
              ...report.metrics,
              __meta: {
                isPublishedToClient: false,
                contractReference: contractRef,
                executiveSummary: report.executiveSummary,
                generatedBy,
              },
            } as any,
            generatedAt: report.createdAt,
          },
        });
      } catch {
        // Fallback
      }
    }

    return report;
  }

  async publishReport(
    pscId: string,
    reportId: string,
    publisher: string = 'psc.superadmin@secureforce.ng',
  ): Promise<ClientServiceReport> {
    const report = await this.findById(pscId, reportId);
    report.isPublishedToClient = true;
    report.publishedAt = new Date();
    report.publishedBy = publisher;
    report.updatedAt = new Date();

    this.reports.set(reportId, report);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscReport.update({
          where: { id: reportId },
          data: {
            metrics: {
              ...report.metrics,
              __meta: {
                isPublishedToClient: true,
                publishedAt: report.publishedAt.toISOString(),
                publishedBy: publisher,
                contractReference: report.contractReference,
                executiveSummary: report.executiveSummary,
              },
            } as any,
          },
        });
      } catch {
        // Fallback
      }
    }

    return report;
  }

  async listReportsForEstate(
    estateId: string,
    clientOnly: boolean = true,
  ): Promise<ClientServiceReport[]> {
    const merged = new Map<string, ClientServiceReport>();

    if (this.prisma?.isDbConnected) {
      try {
        const dbList = await this.prisma.pscReport.findMany({
          where: { estateId },
          orderBy: { generatedAt: 'desc' },
        });
        for (const db of dbList) {
          const mapped = this.mapFromDb(db);
          if (!clientOnly || mapped.isPublishedToClient) {
            merged.set(mapped.id, mapped);
          }
        }
      } catch {
        // Fallback
      }
    }

    for (const r of this.reports.values()) {
      if (r.estateId === estateId && (!clientOnly || r.isPublishedToClient)) {
        if (!merged.has(r.id)) {
          merged.set(r.id, r);
        }
      }
    }

    return Array.from(merged.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  async findReportByIdForEstateAdmin(
    reportId: string,
    estateId: string,
  ): Promise<ClientServiceReport> {
    if (this.prisma?.isDbConnected) {
      try {
        const dbReport = await this.prisma.pscReport.findUnique({
          where: { id: reportId },
        });
        if (dbReport) {
          const report = this.mapFromDb(dbReport);
          if (report.estateId !== estateId) {
            throw new ForbiddenException(
              'Access denied: Client cannot view service reports of another estate',
            );
          }
          return report;
        }
      } catch (err) {
        if (err instanceof ForbiddenException) throw err;
      }
    }

    const report = this.reports.get(reportId);
    if (!report) {
      throw new NotFoundException(`Service report with ID ${reportId} not found`);
    }
    if (report.estateId !== estateId) {
      throw new ForbiddenException(
        'Access denied: Client cannot view service reports of another estate',
      );
    }
    return report;
  }

  /**
   * Step 15 Strict Isolation:
   * Client Estate Admin can ONLY view reports for their own estate (spec line 425).
   */
  async listReports(
    pscId: string,
    estateId?: string,
    clientOnly: boolean = false,
  ): Promise<ClientServiceReport[]> {
    if (this.prisma?.isDbConnected) {
      try {
        const where: any = { pscId };
        if (estateId) where.estateId = estateId;
        const dbList = await this.prisma.pscReport.findMany({
          where,
          orderBy: { generatedAt: 'desc' },
        });
        if (dbList.length > 0) {
          let mapped = dbList.map((r) => this.mapFromDb(r));
          if (clientOnly) {
            mapped = mapped.filter((r) => r.isPublishedToClient);
          }
          return mapped;
        }
      } catch {
        // Fallback
      }
    }

    let list = Array.from(this.reports.values()).filter((r) => r.pscId === pscId);

    if (estateId) {
      list = list.filter((r) => r.estateId === estateId);
    }
    if (clientOnly) {
      list = list.filter((r) => r.isPublishedToClient);
    }

    return list.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  async findById(
    pscId: string,
    reportId: string,
    clientEstateId?: string,
  ): Promise<ClientServiceReport> {
    if (this.prisma?.isDbConnected) {
      try {
        const dbReport = await this.prisma.pscReport.findFirst({
          where: { id: reportId, pscId },
        });
        if (dbReport) {
          const report = this.mapFromDb(dbReport);
          if (clientEstateId && report.estateId !== clientEstateId) {
            throw new ForbiddenException(
              'Access denied: Client cannot view service reports of another estate',
            );
          }
          return report;
        }
      } catch (err) {
        if (err instanceof ForbiddenException) throw err;
      }
    }

    const report = this.reports.get(reportId);
    if (!report || report.pscId !== pscId) {
      throw new NotFoundException(`Service report with ID ${reportId} not found`);
    }

    // Enforce Estate Client isolation
    if (clientEstateId && report.estateId !== clientEstateId) {
      throw new ForbiddenException(
        'Access denied: Client cannot view service reports of another estate',
      );
    }

    return report;
  }
}
