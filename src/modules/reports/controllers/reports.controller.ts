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
import { ReportsService } from '../services/reports.service';
import { GenerateReportDto } from '../dto/generate-report.dto';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';

@ApiTags('Client Portal / Service Report')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Post('generate')
  @ApiOperation({
    summary: 'Generate Client Service Report (Step 15)',
    description:
      'Compiles real operational records (attendance rate %, patrol SLA compliance %, incidents, audits) for a specified estate and reporting period.',
  })
  @ApiResponse({ status: 201, description: 'Service report compiled in draft' })
  async generateReport(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: GenerateReportDto,
  ) {
    const report = await this.reportsService.generateReport(pscId, dto);
    return new ApiResponseDto(report, 'Service report generated successfully');
  }

  @Get()
  @ApiOperation({
    summary: 'List Service Reports',
    description:
      'Retrieves generated service reports. Enforces strict estate isolation: client accounts only see their own estate reports.',
  })
  @ApiQuery({ name: 'estateId', required: false })
  @ApiQuery({ name: 'clientOnly', required: false, type: Boolean })
  async listReports(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('estateId') estateId?: string,
    @Query('clientOnly') clientOnly?: boolean,
  ) {
    const reports = await this.reportsService.listReports(pscId, estateId, clientOnly);
    return new ApiResponseDto(reports, 'Service reports fetched successfully');
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get Service Report Details' })
  @ApiQuery({ name: 'clientEstateId', required: false, description: 'Client Estate ID for isolation check' })
  async getReport(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') reportId: string,
    @Query('clientEstateId') clientEstateId?: string,
  ) {
    const report = await this.reportsService.findById(pscId, reportId, clientEstateId);
    return new ApiResponseDto(report, 'Service report details fetched');
  }

  @Patch(':id/publish')
  @ApiOperation({
    summary: 'Publish Report to Client Portal (Step 15)',
    description: 'Publishes reviewed service report, making it visible to the Estate Admin on their portal.',
  })
  async publishReport(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') reportId: string,
  ) {
    const report = await this.reportsService.publishReport(pscId, reportId);
    return new ApiResponseDto(report, 'Service report published to client portal');
  }
}
