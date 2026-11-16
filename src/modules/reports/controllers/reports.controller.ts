import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../../common/enums/role.enum';
import { ReportsService } from '../services/reports.service';
import { GenerateReportDto } from '../dto/generate-report.dto';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';

@ApiTags('Client Portal / Service Report')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Post('generate')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Generate Client Service Report (Step 15)',
    description:
      'Compiles real operational records (attendance rate %, patrol SLA compliance %, incidents, audits) for a specified estate and reporting period.',
  })
  @ApiResponse({ status: 201, description: 'Service report compiled in draft' })
  async generateReport(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: GenerateReportDto,
  ) {
    const report = await this.reportsService.generateReport(
      pscId,
      dto,
      user?.email,
    );
    return new ApiResponseDto(report, 'Service report generated successfully');
  }

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.ESTATE_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'List Service Reports',
    description:
      'Retrieves generated service reports. Enforces strict estate isolation: client accounts only see their own estate reports.',
  })
  @ApiQuery({ name: 'estateId', required: false })
  @ApiQuery({ name: 'clientOnly', required: false, type: Boolean })
  async listReports(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('estateId') estateId?: string,
    @Query('clientOnly') clientOnly?: boolean,
  ) {
    if (user?.principalType === 'ESTATE_ADMIN' && user.estateId) {
      const reports = await this.reportsService.listReportsForEstate(
        user.estateId,
        clientOnly !== false,
      );
      return new ApiResponseDto(reports, 'Service reports fetched successfully');
    }

    const reports = await this.reportsService.listReports(pscId, estateId, clientOnly);
    return new ApiResponseDto(reports, 'Service reports fetched successfully');
  }

  @Get(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.ESTATE_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get Service Report Details' })
  @ApiQuery({ name: 'clientEstateId', required: false, description: 'Client Estate ID for isolation check' })
  async getReport(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') reportId: string,
    @Query('clientEstateId') clientEstateId?: string,
  ) {
    if (user?.principalType === 'ESTATE_ADMIN' && user.estateId) {
      const report = await this.reportsService.findReportByIdForEstateAdmin(
        reportId,
        user.estateId,
      );
      return new ApiResponseDto(report, 'Service report details fetched');
    }

    const report = await this.reportsService.findById(pscId, reportId, clientEstateId);
    return new ApiResponseDto(report, 'Service report details fetched');
  }

  @Patch(':id/publish')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Publish Report to Client Portal (Step 15)',
    description: 'Publishes reviewed service report, making it visible to the Estate Admin on their portal.',
  })
  async publishReport(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') reportId: string,
  ) {
    const report = await this.reportsService.publishReport(
      pscId,
      reportId,
      user?.email,
    );
    return new ApiResponseDto(report, 'Service report published to client portal');
  }
}
