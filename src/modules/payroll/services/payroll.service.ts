import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { EmploymentStatus } from '../../../common/enums/status.enum';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { LeavesService } from '../../leaves-overtime/services/leaves.service';
import { OvertimeService } from '../../leaves-overtime/services/overtime.service';
import { WorkforceService } from '../../workforce/services/workforce.service';
import {
  CreatePayrollRunDto,
  GuardPayrollAdjustmentDto,
  MarkPayrollPaidDto,
  PayrollRunStatus,
  QueryPayrollRunsDto,
  RecalculatePayrollRunDto,
  RemitLedgerDto,
  ReopenPayrollRunDto,
} from '../dto/payroll.dto';
import {
  calculateNigerianGuardPayroll,
  roundNgn,
} from './nigeria-statutory-calculator';

export interface PayslipRecord {
  id: string;
  payrollRunId: string;
  pscId: string;
  guardId: string;
  guardName: string;
  employeeRef: string;
  period: string;
  daysWorked: number;
  unpaidLeaveDays: number;
  basicSalary: number;
  housingAllowance: number;
  transportAllowance: number;
  otherAllowances: number;
  overtimeHours: number;
  overtimePay: number;
  bonusAmount: number;
  grossPay: number;
  employeePension: number;
  employerPension: number;
  nhfDeduction: number;
  taxableIncome: number;
  payeTax: number;
  otherDeductions: number;
  netPay: number;
  bankName: string;
  bankCode?: string;
  accountNumber: string;
  accountName: string;
  pfaName?: string;
  rsaPin?: string;
  taxId?: string;
  overtimeIds?: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface PayrollRunRecord {
  id: string;
  pscId: string;
  period: string;
  status: PayrollRunStatus;
  headcount: number;
  totalGross: number;
  totalOvertime: number;
  totalDeductions: number;
  totalEmployeePension: number;
  totalEmployerPension: number;
  totalPaye: number;
  totalNetPay: number;
  calculatedAt?: Date;
  approvedByUserId?: string;
  approvedAt?: Date;
  paidAt?: Date;
  paymentBatchRef?: string;
  reopenReason?: string;
  reopenedByUserId?: string;
  reopenedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface StatutoryLedgerRecord {
  id: string;
  pscId: string;
  payrollRunId: string;
  period: string;
  ledgerType: 'PAYE' | 'PENSION';
  authorityOrPfaName: string;
  employeeAmount: number;
  employerAmount: number;
  totalAmount: number;
  remittanceStatus: 'PENDING' | 'REMITTED';
  remittanceReference?: string;
  receiptDocumentUrl?: string;
  remittedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class PayrollService {
  private readonly runs: Map<string, PayrollRunRecord> = new Map();
  private readonly payslips: Map<string, PayslipRecord> = new Map();
  private readonly ledgers: Map<string, StatutoryLedgerRecord> = new Map();

  constructor(
    private readonly workforceService: WorkforceService,
    private readonly leavesService: LeavesService,
    private readonly overtimeService: OvertimeService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  private mapRunFromDb(row: any): PayrollRunRecord {
    return {
      id: row.id,
      pscId: row.pscId,
      period: row.period,
      status: row.status as PayrollRunStatus,
      headcount: row.headcount,
      totalGross: Number(row.totalGross),
      totalOvertime: Number(row.totalOvertime),
      totalDeductions: Number(row.totalDeductions),
      totalEmployeePension: Number(row.totalEmployeePension),
      totalEmployerPension: Number(row.totalEmployerPension),
      totalPaye: Number(row.totalPaye),
      totalNetPay: Number(row.totalNetPay),
      calculatedAt: row.calculatedAt || undefined,
      approvedByUserId: row.approvedByUserId || undefined,
      approvedAt: row.approvedAt || undefined,
      paidAt: row.paidAt || undefined,
      paymentBatchRef: row.paymentBatchRef || undefined,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapPayslipFromDb(row: any): PayslipRecord {
    return {
      id: row.id,
      payrollRunId: row.payrollRunId,
      pscId: row.pscId,
      guardId: row.guardId,
      guardName: row.guardName,
      employeeRef: row.employeeRef,
      period: row.period,
      daysWorked: row.daysWorked,
      unpaidLeaveDays: row.unpaidLeaveDays,
      basicSalary: Number(row.basicSalary),
      housingAllowance: Number(row.housingAllowance),
      transportAllowance: Number(row.transportAllowance),
      otherAllowances: Number(row.otherAllowances),
      overtimeHours: Number(row.overtimeHours),
      overtimePay: Number(row.overtimePay),
      bonusAmount: Number(row.bonusAmount),
      grossPay: Number(row.grossPay),
      employeePension: Number(row.employeePension),
      employerPension: Number(row.employerPension),
      nhfDeduction: Number(row.nhfDeduction),
      taxableIncome: Number(row.taxableIncome),
      payeTax: Number(row.payeTax),
      otherDeductions: Number(row.otherDeductions),
      netPay: Number(row.netPay),
      bankName: row.bankName,
      bankCode: row.bankCode || undefined,
      accountNumber: row.accountNumber,
      accountName: row.accountName,
      pfaName: row.pfaName || undefined,
      rsaPin: row.rsaPin || undefined,
      taxId: row.taxId || undefined,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private mapLedgerFromDb(row: any): StatutoryLedgerRecord {
    return {
      id: row.id,
      pscId: row.pscId,
      payrollRunId: row.payrollRunId,
      period: row.period,
      ledgerType: row.ledgerType as 'PAYE' | 'PENSION',
      authorityOrPfaName: row.authorityOrPfaName,
      employeeAmount: Number(row.employeeAmount),
      employerAmount: Number(row.employerAmount),
      totalAmount: Number(row.totalAmount),
      remittanceStatus: row.remittanceStatus as 'PENDING' | 'REMITTED',
      remittanceReference: row.remittanceReference || undefined,
      receiptDocumentUrl: row.receiptDocumentUrl || undefined,
      remittedAt: row.remittedAt || undefined,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private async loadRunsForPsc(pscId: string): Promise<PayrollRunRecord[]> {
    const merged = new Map<string, PayrollRunRecord>();
    if (this.prisma?.isDbConnected) {
      try {
        const rows = await this.prisma.pscPayrollRun.findMany({
          where: { pscId },
          orderBy: { period: 'desc' },
        });
        for (const r of rows) {
          const m = this.mapRunFromDb(r);
          merged.set(m.id, m);
          this.runs.set(m.id, m);
        }
      } catch {
        // Fallback
      }
    }
    for (const r of this.runs.values()) {
      if (r.pscId === pscId && !merged.has(r.id)) {
        merged.set(r.id, r);
      }
    }
    return Array.from(merged.values()).sort((a, b) =>
      b.period.localeCompare(a.period),
    );
  }

  async listRuns(pscId: string, query: QueryPayrollRunsDto) {
    let items = await this.loadRunsForPsc(pscId);
    if (query.year) {
      items = items.filter((r) => r.period.startsWith(query.year!));
    }
    if (query.status) {
      items = items.filter((r) => r.status === query.status);
    }
    return items;
  }

  async createRun(pscId: string, dto: CreatePayrollRunDto) {
    const existingRuns = await this.loadRunsForPsc(pscId);
    if (
      existingRuns.some(
        (r) =>
          r.period === dto.period && r.status !== PayrollRunStatus.CANCELLED,
      )
    ) {
      throw new ConflictException(
        `Payroll run for period ${dto.period} already exists`,
      );
    }

    const id = `pr-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date();
    const draftRun: PayrollRunRecord = {
      id,
      pscId,
      period: dto.period,
      status: PayrollRunStatus.DRAFT,
      headcount: 0,
      totalGross: 0,
      totalOvertime: 0,
      totalDeductions: 0,
      totalEmployeePension: 0,
      totalEmployerPension: 0,
      totalPaye: 0,
      totalNetPay: 0,
      createdAt: now,
      updatedAt: now,
    };

    this.runs.set(id, draftRun);
    if (this.prisma?.isDbConnected) {
      await this.prisma.pscPayrollRun
        .create({
          data: {
            id,
            pscId,
            period: dto.period,
            status: PayrollRunStatus.DRAFT,
          },
        })
        .catch(() => {});
    }

    return this.calculateRun(pscId, id, {
      applyNhf: dto.applyNhf,
      adjustments: dto.adjustments,
    });
  }

  async calculateRun(
    pscId: string,
    runId: string,
    dto: RecalculatePayrollRunDto,
  ) {
    const run = await this.findRunHeader(pscId, runId);
    if (
      run.status === PayrollRunStatus.APPROVED ||
      run.status === PayrollRunStatus.PAID
    ) {
      throw new BadRequestException(
        `Cannot recalculate payroll run in ${run.status} status`,
      );
    }

    const [allGuards, approvedOvertime, unpaidLeavesByGuard] = await Promise.all([
      this.workforceService.listAllGuards(pscId),
      this.overtimeService.getApprovedUnattachedOvertimeForPeriod(
        pscId,
        run.period,
      ),
      this.leavesService.getUnpaidLeaveDaysByGuardForPeriod(pscId, run.period),
    ]);
    const activeGuards = allGuards.filter(
      (g) => g.employmentStatus !== EmploymentStatus.TERMINATED,
    );

    const adjustmentsByGuard = new Map<string, GuardPayrollAdjustmentDto>();
    for (const adj of dto.adjustments || []) {
      adjustmentsByGuard.set(adj.guardId, adj);
    }

    // Clear previous draft payslips for this run
    for (const [slipId, slip] of this.payslips.entries()) {
      if (slip.payrollRunId === runId) {
        this.payslips.delete(slipId);
      }
    }
    if (this.prisma?.isDbConnected) {
      await this.prisma.pscPayslip
        .deleteMany({ where: { payrollRunId: runId } })
        .catch(() => {});
    }

    const generatedPayslips: PayslipRecord[] = [];
    let totalGross = 0;
    let totalOvertime = 0;
    let totalDeductions = 0;
    let totalEmployeePension = 0;
    let totalEmployerPension = 0;
    let totalPaye = 0;
    let totalNetPay = 0;

    for (const guard of activeGuards) {
      const payroll = guard.payroll;
      const basicSalary = payroll?.basicSalary ?? 75000;
      const housingAllowance = payroll?.housingAllowance ?? 0;
      const transportAllowance = payroll?.transportAllowance ?? 0;
      const otherAllowances =
        payroll?.otherAllowances ??
        (housingAllowance === 0 && transportAllowance === 0
          ? payroll?.allowances ?? 0
          : 0);

      const guardOt = approvedOvertime.filter((o) => o.guardId === guard.id);
      const overtimeHours = roundNgn(
        guardOt.reduce((sum, o) => sum + o.hoursWorked, 0),
      );
      const overtimePay = roundNgn(
        guardOt.reduce((sum, o) => sum + o.calculatedAmount, 0),
      );

      const unpaidLeaveDays = unpaidLeavesByGuard.get(guard.id) || 0;
      const adj = adjustmentsByGuard.get(guard.id);

      const calc = calculateNigerianGuardPayroll({
        basicSalary,
        housingAllowance,
        transportAllowance,
        otherAllowances,
        overtimePay,
        bonusAmount: adj?.bonusAmount ?? 0,
        unpaidLeaveDays,
        otherDeductions: adj?.otherDeductions ?? 0,
        applyNhf: dto.applyNhf,
      });

      const slipId = `ps-${crypto.randomUUID().slice(0, 10)}`;
      const now = new Date();
      const slip: PayslipRecord = {
        id: slipId,
        payrollRunId: runId,
        pscId,
        guardId: guard.id,
        guardName: `${guard.firstName} ${guard.lastName}`,
        employeeRef: guard.employeeReferenceNumber,
        period: run.period,
        daysWorked: calc.daysWorked,
        unpaidLeaveDays: calc.unpaidLeaveDays,
        basicSalary: calc.basicSalary,
        housingAllowance: calc.housingAllowance,
        transportAllowance: calc.transportAllowance,
        otherAllowances: calc.otherAllowances,
        overtimeHours,
        overtimePay: calc.overtimePay,
        bonusAmount: calc.bonusAmount,
        grossPay: calc.grossPay,
        employeePension: calc.employeePension,
        employerPension: calc.employerPension,
        nhfDeduction: calc.nhfDeduction,
        taxableIncome: calc.taxableIncome,
        payeTax: calc.payeTax,
        otherDeductions: calc.otherDeductions,
        netPay: calc.netPay,
        bankName: payroll?.bankName || 'Unassigned Bank',
        bankCode: payroll?.bankCode,
        accountNumber: payroll?.accountNumber || '0000000000',
        accountName:
          payroll?.accountName || `${guard.firstName} ${guard.lastName}`,
        pfaName: payroll?.pfaName || 'Unassigned PFA',
        rsaPin: payroll?.rsaPin,
        taxId: payroll?.taxId,
        overtimeIds: guardOt.map((o) => o.id),
        createdAt: now,
        updatedAt: now,
      };

      this.payslips.set(slipId, slip);
      generatedPayslips.push(slip);

      totalGross = roundNgn(totalGross + calc.grossPay);
      totalOvertime = roundNgn(totalOvertime + calc.overtimePay);
      totalEmployeePension = roundNgn(
        totalEmployeePension + calc.employeePension,
      );
      totalEmployerPension = roundNgn(
        totalEmployerPension + calc.employerPension,
      );
      totalPaye = roundNgn(totalPaye + calc.payeTax);
      totalDeductions = roundNgn(
        totalDeductions +
          calc.employeePension +
          calc.nhfDeduction +
          calc.payeTax +
          calc.otherDeductions,
      );
      totalNetPay = roundNgn(totalNetPay + calc.netPay);
    }

    if (this.prisma?.isDbConnected && generatedPayslips.length > 0) {
      await this.prisma.pscPayslip
        .createMany({
          data: generatedPayslips.map((slip) => ({
            id: slip.id,
            payrollRunId: slip.payrollRunId,
            pscId: slip.pscId,
            guardId: slip.guardId,
            guardName: slip.guardName,
            employeeRef: slip.employeeRef,
            period: slip.period,
            daysWorked: slip.daysWorked,
            unpaidLeaveDays: slip.unpaidLeaveDays,
            basicSalary: slip.basicSalary,
            housingAllowance: slip.housingAllowance,
            transportAllowance: slip.transportAllowance,
            otherAllowances: slip.otherAllowances,
            overtimeHours: slip.overtimeHours,
            overtimePay: slip.overtimePay,
            bonusAmount: slip.bonusAmount,
            grossPay: slip.grossPay,
            employeePension: slip.employeePension,
            employerPension: slip.employerPension,
            nhfDeduction: slip.nhfDeduction,
            taxableIncome: slip.taxableIncome,
            payeTax: slip.payeTax,
            otherDeductions: slip.otherDeductions,
            netPay: slip.netPay,
            bankName: slip.bankName,
            bankCode: slip.bankCode ?? null,
            accountNumber: slip.accountNumber,
            accountName: slip.accountName,
            pfaName: slip.pfaName ?? null,
            rsaPin: slip.rsaPin ?? null,
            taxId: slip.taxId ?? null,
          })),
        })
        .catch(() => {});
    }

    const now = new Date();
    const updatedRun: PayrollRunRecord = {
      ...run,
      status: PayrollRunStatus.CALCULATED,
      headcount: generatedPayslips.length,
      totalGross,
      totalOvertime,
      totalDeductions,
      totalEmployeePension,
      totalEmployerPension,
      totalPaye,
      totalNetPay,
      calculatedAt: now,
      updatedAt: now,
    };

    this.runs.set(runId, updatedRun);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscPayrollRun
        .update({
          where: { id: runId },
          data: {
            status: updatedRun.status,
            headcount: updatedRun.headcount,
            totalGross: updatedRun.totalGross,
            totalOvertime: updatedRun.totalOvertime,
            totalDeductions: updatedRun.totalDeductions,
            totalEmployeePension: updatedRun.totalEmployeePension,
            totalEmployerPension: updatedRun.totalEmployerPension,
            totalPaye: updatedRun.totalPaye,
            totalNetPay: updatedRun.totalNetPay,
            calculatedAt: now,
          },
        })
        .catch(() => {});
    }

    return {
      ...updatedRun,
      payslips: generatedPayslips,
    };
  }

  private async findRunHeader(
    pscId: string,
    runId: string,
  ): Promise<PayrollRunRecord> {
    const cached = this.runs.get(runId);
    if (cached && cached.pscId === pscId) return cached;

    if (this.prisma?.isDbConnected) {
      const row = await this.prisma.pscPayrollRun
        .findFirst({ where: { id: runId, pscId } })
        .catch(() => null);
      if (row) {
        const mapped = this.mapRunFromDb(row);
        this.runs.set(mapped.id, mapped);
        return mapped;
      }
    }

    throw new NotFoundException(`Payroll run ${runId} not found`);
  }

  async getPayslipsForRun(
    pscId: string,
    runId: string,
    skipHeaderCheck = false,
  ): Promise<PayslipRecord[]> {
    if (!skipHeaderCheck) {
      await this.findRunHeader(pscId, runId);
    }
    const merged = new Map<string, PayslipRecord>();

    if (this.prisma?.isDbConnected) {
      const rows = await this.prisma.pscPayslip
        .findMany({ where: { pscId, payrollRunId: runId } })
        .catch(() => []);
      for (const r of rows) {
        const m = this.mapPayslipFromDb(r);
        merged.set(m.id, m);
        this.payslips.set(m.id, m);
      }
    }

    for (const slip of this.payslips.values()) {
      if (
        slip.pscId === pscId &&
        slip.payrollRunId === runId &&
        !merged.has(slip.id)
      ) {
        merged.set(slip.id, slip);
      }
    }

    return Array.from(merged.values());
  }

  async getRunDetail(pscId: string, runId: string) {
    const [run, payslips] = await Promise.all([
      this.findRunHeader(pscId, runId),
      this.getPayslipsForRun(pscId, runId, true),
    ]);
    return {
      ...run,
      payslips,
    };
  }

  async getPayslipById(
    pscId: string,
    payslipId: string,
  ): Promise<PayslipRecord> {
    const cached = this.payslips.get(payslipId);
    if (cached && cached.pscId === pscId) return cached;

    if (this.prisma?.isDbConnected) {
      const row = await this.prisma.pscPayslip
        .findFirst({ where: { id: payslipId, pscId } })
        .catch(() => null);
      if (row) {
        const mapped = this.mapPayslipFromDb(row);
        this.payslips.set(mapped.id, mapped);
        return mapped;
      }
    }

    throw new NotFoundException(`Payslip ${payslipId} not found`);
  }

  async approveRun(pscId: string, runId: string, approverUserId: string) {
    const run = await this.findRunHeader(pscId, runId);
    if (
      run.status !== PayrollRunStatus.CALCULATED &&
      run.status !== PayrollRunStatus.PENDING_APPROVAL
    ) {
      throw new BadRequestException(
        `Payroll run must be CALCULATED before approval (current: ${run.status})`,
      );
    }

    const slips = await this.getPayslipsForRun(pscId, runId);
    const allOtIds = slips.flatMap((s) => s.overtimeIds || []);
    if (allOtIds.length > 0) {
      await this.overtimeService.markAttachedToPayrollRun(
        pscId,
        allOtIds,
        runId,
      );
    }

    const now = new Date();
    const generatedLedgers: StatutoryLedgerRecord[] = [];

    // 1. PAYE Ledger Entry
    if (run.totalPaye > 0) {
      const payeLedger: StatutoryLedgerRecord = {
        id: `led-${crypto.randomUUID().slice(0, 10)}`,
        pscId,
        payrollRunId: runId,
        period: run.period,
        ledgerType: 'PAYE',
        authorityOrPfaName: 'State Internal Revenue Service (PAYE)',
        employeeAmount: run.totalPaye,
        employerAmount: 0,
        totalAmount: run.totalPaye,
        remittanceStatus: 'PENDING',
        createdAt: now,
        updatedAt: now,
      };
      this.ledgers.set(payeLedger.id, payeLedger);
      generatedLedgers.push(payeLedger);
    }

    // 2. PenCom Pension Ledger Entries grouped by PFA
    const pfaGroups = new Map<
      string,
      { employeeAmount: number; employerAmount: number }
    >();
    for (const s of slips) {
      const pfa = s.pfaName || 'Unassigned PFA';
      const cur = pfaGroups.get(pfa) || {
        employeeAmount: 0,
        employerAmount: 0,
      };
      cur.employeeAmount = roundNgn(cur.employeeAmount + s.employeePension);
      cur.employerAmount = roundNgn(cur.employerAmount + s.employerPension);
      pfaGroups.set(pfa, cur);
    }

    for (const [pfaName, amounts] of pfaGroups.entries()) {
      const totalAmount = roundNgn(
        amounts.employeeAmount + amounts.employerAmount,
      );
      if (totalAmount <= 0) continue;
      const penLedger: StatutoryLedgerRecord = {
        id: `led-${crypto.randomUUID().slice(0, 10)}`,
        pscId,
        payrollRunId: runId,
        period: run.period,
        ledgerType: 'PENSION',
        authorityOrPfaName: pfaName,
        employeeAmount: amounts.employeeAmount,
        employerAmount: amounts.employerAmount,
        totalAmount,
        remittanceStatus: 'PENDING',
        createdAt: now,
        updatedAt: now,
      };
      this.ledgers.set(penLedger.id, penLedger);
      generatedLedgers.push(penLedger);
    }

    if (this.prisma?.isDbConnected && generatedLedgers.length > 0) {
      await this.prisma.pscStatutoryLedgerEntry
        .createMany({
          data: generatedLedgers.map((l) => ({
            id: l.id,
            pscId: l.pscId,
            payrollRunId: l.payrollRunId,
            period: l.period,
            ledgerType: l.ledgerType,
            authorityOrPfaName: l.authorityOrPfaName,
            employeeAmount: l.employeeAmount,
            employerAmount: l.employerAmount,
            totalAmount: l.totalAmount,
            remittanceStatus: l.remittanceStatus,
          })),
          skipDuplicates: true,
        })
        .catch(() => {});
    }

    const updatedRun: PayrollRunRecord = {
      ...run,
      status: PayrollRunStatus.APPROVED,
      approvedByUserId: approverUserId,
      approvedAt: now,
      updatedAt: now,
    };
    this.runs.set(runId, updatedRun);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscPayrollRun
        .update({
          where: { id: runId },
          data: {
            status: PayrollRunStatus.APPROVED,
            approvedByUserId: approverUserId,
            approvedAt: now,
          },
        })
        .catch(() => {});
    }

    return {
      run: updatedRun,
      statutoryLedgers: generatedLedgers,
    };
  }

  async markPaid(pscId: string, runId: string, dto: MarkPayrollPaidDto) {
    const run = await this.findRunHeader(pscId, runId);
    if (run.status !== PayrollRunStatus.APPROVED) {
      throw new BadRequestException(
        `Payroll run must be APPROVED before marking PAID (current: ${run.status})`,
      );
    }

    const now = new Date();
    const updatedRun: PayrollRunRecord = {
      ...run,
      status: PayrollRunStatus.PAID,
      paidAt: now,
      paymentBatchRef: dto.paymentBatchRef,
      updatedAt: now,
    };
    this.runs.set(runId, updatedRun);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscPayrollRun
        .update({
          where: { id: runId },
          data: {
            status: PayrollRunStatus.PAID,
            paidAt: now,
            paymentBatchRef: dto.paymentBatchRef,
          },
        })
        .catch(() => {});
    }

    return updatedRun;
  }

  async reopenRun(
    pscId: string,
    runId: string,
    actorUserId: string,
    dto: ReopenPayrollRunDto,
  ) {
    const run = await this.findRunHeader(pscId, runId);
    if (
      run.status !== PayrollRunStatus.APPROVED &&
      run.status !== PayrollRunStatus.PAID
    ) {
      throw new BadRequestException(
        `Only APPROVED or PAID payroll runs can be reopened (current: ${run.status})`,
      );
    }

    const now = new Date();
    const updatedRun: PayrollRunRecord = {
      ...run,
      status: PayrollRunStatus.CALCULATED,
      approvedAt: undefined,
      approvedByUserId: undefined,
      paidAt: undefined,
      paymentBatchRef: undefined,
      reopenReason: dto.reason.trim(),
      reopenedByUserId: actorUserId,
      reopenedAt: now,
      updatedAt: now,
    };
    this.runs.set(runId, updatedRun);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscPayrollRun
        .update({
          where: { id: runId },
          data: {
            status: PayrollRunStatus.CALCULATED,
            approvedAt: null,
            approvedByUserId: null,
            paidAt: null,
            paymentBatchRef: null,
          },
        })
        .catch(() => {});
    }

    return updatedRun;
  }

  async generateBankExport(
    pscId: string,
    runId: string,
    format: 'csv' | 'json' = 'json',
  ) {
    const run = await this.findRunHeader(pscId, runId);
    const slips = await this.getPayslipsForRun(pscId, runId);

    const rows = slips.map((s) => ({
      recipient_name: s.accountName || s.guardName,
      account_number: s.accountNumber,
      bank_code: s.bankCode || '',
      bank_name: s.bankName,
      amount_ngn: s.netPay.toFixed(2),
      amount_kobo: Math.round(s.netPay * 100),
      narration: `DDSafe Salary ${run.period} - ${s.employeeRef}`,
      reference: `SAL-${run.period}-${s.employeeRef}`,
    }));

    if (format === 'csv') {
      const headers = [
        'recipient_name',
        'account_number',
        'bank_code',
        'bank_name',
        'amount_ngn',
        'amount_kobo',
        'narration',
        'reference',
      ];
      const escapeCsv = (val: string | number) => {
        const str = String(val);
        return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
      };
      const lines = [
        headers.join(','),
        ...rows.map((r) =>
          headers.map((h) => escapeCsv((r as any)[h])).join(','),
        ),
      ];
      return {
        format: 'csv' as const,
        filename: `payroll-bank-schedule-${run.period}.csv`,
        content: lines.join('\n'),
      };
    }

    return {
      format: 'json' as const,
      period: run.period,
      headcount: rows.length,
      totalNetPayNgn: run.totalNetPay,
      rows,
    };
  }

  async listLedgers(
    pscId: string,
    ledgerType: 'PAYE' | 'PENSION',
    period?: string,
  ): Promise<StatutoryLedgerRecord[]> {
    const merged = new Map<string, StatutoryLedgerRecord>();
    if (this.prisma?.isDbConnected) {
      const rows = await this.prisma.pscStatutoryLedgerEntry
        .findMany({
          where: { pscId, ledgerType, ...(period ? { period } : {}) },
          orderBy: { createdAt: 'desc' },
        })
        .catch(() => []);
      for (const r of rows) {
        const m = this.mapLedgerFromDb(r);
        merged.set(m.id, m);
        this.ledgers.set(m.id, m);
      }
    }

    for (const l of this.ledgers.values()) {
      if (
        l.pscId === pscId &&
        l.ledgerType === ledgerType &&
        (!period || l.period === period) &&
        !merged.has(l.id)
      ) {
        merged.set(l.id, l);
      }
    }

    return Array.from(merged.values()).sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
  }

  async remitLedger(
    pscId: string,
    ledgerId: string,
    dto: RemitLedgerDto,
  ): Promise<StatutoryLedgerRecord> {
    let existing = this.ledgers.get(ledgerId);
    if ((!existing || existing.pscId !== pscId) && this.prisma?.isDbConnected) {
      const row = await this.prisma.pscStatutoryLedgerEntry
        .findFirst({ where: { id: ledgerId, pscId } })
        .catch(() => null);
      if (row) existing = this.mapLedgerFromDb(row);
    }

    if (!existing || existing.pscId !== pscId) {
      throw new NotFoundException(`Statutory ledger ${ledgerId} not found`);
    }

    const now = new Date();
    const updated: StatutoryLedgerRecord = {
      ...existing,
      remittanceStatus: 'REMITTED',
      remittanceReference: dto.remittanceReference,
      receiptDocumentUrl: dto.receiptDocumentUrl,
      remittedAt: now,
      updatedAt: now,
    };
    this.ledgers.set(ledgerId, updated);

    if (this.prisma?.isDbConnected) {
      await this.prisma.pscStatutoryLedgerEntry
        .update({
          where: { id: ledgerId },
          data: {
            remittanceStatus: 'REMITTED',
            remittanceReference: dto.remittanceReference,
            receiptDocumentUrl: dto.receiptDocumentUrl ?? null,
            remittedAt: now,
          },
        })
        .catch(() => {});
    }

    return updated;
  }
}
