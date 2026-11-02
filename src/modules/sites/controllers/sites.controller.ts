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
import { SitesService } from '../services/sites.service';
import {
  CreateSiteDto,
  SecurityPostDto,
  PatrolCheckpointDto,
} from '../dto/create-site.dto';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { SiteStatus } from '../interfaces/site.interface';

@ApiTags('Site Onboarding')
@ApiBearerAuth()
@Controller('sites')
export class SitesController {
  constructor(private readonly sitesService: SitesService) {}

  @Post()
  @ApiOperation({
    summary: 'Estate Site Onboarding (Step 6)',
    description:
      'Configures the security deployment for a contracted estate: security posts, headcount requirements per shift, patrol checkpoints, and incident escalation protocols.',
  })
  @ApiResponse({ status: 201, description: 'Site deployment configured in AWAITING_AUTHORIZATION status' })
  async createSite(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateSiteDto,
  ) {
    const site = await this.sitesService.createSite(pscId, dto);
    return new ApiResponseDto(
      site,
      'Estate site profile configured and ready for deployment authorization',
    );
  }

  @Get()
  @ApiOperation({
    summary: 'List Configured Sites',
    description: 'Retrieves all site deployment profiles for the PSC, optionally filtered by estate ID.',
  })
  @ApiQuery({ name: 'estateId', required: false })
  async listSites(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('estateId') estateId?: string,
  ) {
    const sites = await this.sitesService.listSites(pscId, estateId);
    return new ApiResponseDto(sites, 'Sites fetched successfully');
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get Site Deployment Profile' })
  async getSite(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') siteId: string,
  ) {
    const site = await this.sitesService.findById(pscId, siteId);
    return new ApiResponseDto(site, 'Site profile fetched');
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Update Site Deployment Status' })
  async updateStatus(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') siteId: string,
    @Body('status') status: SiteStatus,
  ) {
    const site = await this.sitesService.updateStatus(pscId, siteId, status);
    return new ApiResponseDto(site, 'Site status updated');
  }

  @Post(':id/posts')
  @ApiOperation({ summary: 'Add Security Post to Site' })
  async addPost(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') siteId: string,
    @Body() dto: SecurityPostDto,
  ) {
    const site = await this.sitesService.addSecurityPost(pscId, siteId, dto);
    return new ApiResponseDto(site, 'Security post added to site profile');
  }

  @Post(':id/checkpoints')
  @ApiOperation({ summary: 'Add Mandatory Patrol Checkpoint' })
  async addCheckpoint(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') siteId: string,
    @Body() dto: PatrolCheckpointDto,
  ) {
    const site = await this.sitesService.addCheckpoint(pscId, siteId, dto);
    return new ApiResponseDto(site, 'Patrol checkpoint added to site profile');
  }
}
