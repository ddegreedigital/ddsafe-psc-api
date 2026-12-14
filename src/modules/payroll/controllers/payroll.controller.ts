import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  CurrentUser,
  CurrentUserPayload,
  isScopedGuard,
  requireOwnGuardId,
} from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { UserRole } from '../../../common/enums/role.enum';
import {
  CreatePayrollRunDto,
  MarkPayrollPaidDto,
  QueryPayrollRunsDto,
  RecalculatePayrollRunDto,
  RemitLedgerDto,
  ReopenPayrollRunDto,
} from '../dto/payroll.dto';
import { PayrollService } from '../services/payroll.service';

@ApiTags('Payroll, PAYE & PenCom Ledgers')
@ApiBearerAuth()
@Controller('psc/payroll')
export class PayrollController {
  constructor(private readonly payrollService: PayrollService) {}

  @Get('runs')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'List payroll runs by year and status' })
  async listRuns(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query() query: QueryPayrollRunsDto,
  ) {
    const resolvedPscId =
      user?.principalType === 'PSC_USER' && user.pscId ? user.pscId : pscId;
    const runs = await this.payrollService.listRuns(resolvedPscId, query);
    return new ApiResponseDto(runs, 'Payroll runs fetched successfully');
  }

  @Post('runs')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary:
      'Create and calculate monthly payroll run (pulls active guards, approved overtime, and unpaid leave)',
  })
  async createRun(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreatePayrollRunDto,
  ) {
    const result = await this.payrollService.createRun(pscId, dto);
    return new ApiResponseDto(
      result,
      'Payroll run created and calculated successfully',
    );
  }

  @Get('runs/:id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get payroll run header, totals, and payslips' })
  async getRun(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
  ) {
    const result = await this.payrollService.getRunDetail(pscId, id);
    return new ApiResponseDto(result, 'Payroll run fetched successfully');
  }

  @Post('runs/:id/calculate')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary:
      'Recalculate draft/calculated payroll run with optional per-guard adjustments',
  })
  async recalculateRun(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: RecalculatePayrollRunDto,
  ) {
    const result = await this.payrollService.calculateRun(pscId, id, dto ?? {});
    return new ApiResponseDto(result, 'Payroll run recalculated successfully');
  }

  @Patch('runs/:id/approve')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary:
      'Approve payroll run, lock overtime items, and generate PAYE & PenCom statutory ledgers',
  })
  async approveRun(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const result = await this.payrollService.approveRun(
      pscId,
      id,
      user?.id || 'system',
    );
    return new ApiResponseDto(
      result,
      'Payroll run approved and statutory ledgers generated',
    );
  }

  @Patch('runs/:id/mark-paid')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Mark approved payroll run as PAID with batch reference' })
  async markPaid(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: MarkPayrollPaidDto,
  ) {
    const result = await this.payrollService.markPaid(pscId, id, dto);
    return new ApiResponseDto(result, 'Payroll run marked as PAID');
  }

  @Patch('runs/:id/reopen')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary:
      'Reopen an APPROVED or PAID payroll run for recalculation with an audit reason',
  })
  async reopenRun(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: ReopenPayrollRunDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const result = await this.payrollService.reopenRun(
      user?.pscId || pscId,
      id,
      user?.id || 'system',
      dto,
    );
    return new ApiResponseDto(
      result,
      'Payroll run reopened for recalculation',
    );
  }

  @Get('runs/:id/payslips')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'List all payslips in a payroll run' })
  async listRunPayslips(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
  ) {
    const resolvedPscId =
      user?.principalType === 'PSC_USER' && user.pscId ? user.pscId : pscId;
    const slips = await this.payrollService.getPayslipsForRun(resolvedPscId, id);
    if (isScopedGuard(user)) {
      const ownGuardId = requireOwnGuardId(user);
      return new ApiResponseDto(
        slips.filter((s) => s.guardId === ownGuardId),
        'Payslips fetched successfully',
      );
    }
    return new ApiResponseDto(slips, 'Payslips fetched successfully');
  }

  @Get('payslips/:payslipId')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.HR_MANAGER,
    UserRole.GUARD,
    UserRole.SUPER_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get itemised guard payslip breakdown' })
  async getPayslip(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('payslipId') payslipId: string,
  ) {
    const resolvedPscId =
      user?.principalType === 'PSC_USER' && user.pscId ? user.pscId : pscId;
    const slip = await this.payrollService.getPayslipById(
      resolvedPscId,
      payslipId,
    );
    if (isScopedGuard(user)) {
      const ownGuardId = requireOwnGuardId(user);
      if (slip.guardId !== ownGuardId) {
        throw new ForbiddenException(
          'Access denied: guards may only view their own payslips',
        );
      }
    }
    return new ApiResponseDto(slip, 'Payslip fetched successfully');
  }

  @Get('runs/:id/bank-export')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiQuery({ name: 'format', required: false, enum: ['csv', 'json'] })
  @ApiOperation({
    summary: 'Export NIBSS / Paystack Bulk Transfer bank payment schedule',
  })
  async exportBankSchedule(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Query('format') format: string = 'json',
    @Res() res: Response,
  ) {
    const normalizedFormat = format?.toLowerCase() === 'csv' ? 'csv' : 'json';
    const result = await this.payrollService.generateBankExport(
      pscId,
      id,
      normalizedFormat,
    );
    if (result.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${result.filename}"`,
      );
      res.send(result.content);
      return;
    }
    res.json(
      new ApiResponseDto(result, 'Bank payment schedule generated successfully'),
    );
  }

  @Get('ledgers/paye')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiQuery({ name: 'period', required: false })
  @ApiOperation({ summary: 'List monthly PAYE statutory tax ledgers' })
  async listPayeLedgers(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('period') period?: string,
  ) {
    const ledgers = await this.payrollService.listLedgers(pscId, 'PAYE', period);
    return new ApiResponseDto(ledgers, 'PAYE ledgers fetched successfully');
  }

  @Get('ledgers/pension')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiQuery({ name: 'period', required: false })
  @ApiOperation({ summary: 'List monthly PenCom pension remittance ledgers by PFA' })
  async listPensionLedgers(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('period') period?: string,
  ) {
    const ledgers = await this.payrollService.listLedgers(
      pscId,
      'PENSION',
      period,
    );
    return new ApiResponseDto(ledgers, 'Pension ledgers fetched successfully');
  }

  @Patch('ledgers/:id/remit')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Record statutory PAYE or PenCom remittance receipt' })
  async remitLedger(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: RemitLedgerDto,
  ) {
    const updated = await this.payrollService.remitLedger(pscId, id, dto);
    return new ApiResponseDto(updated, 'Statutory remittance recorded');
  }
}
