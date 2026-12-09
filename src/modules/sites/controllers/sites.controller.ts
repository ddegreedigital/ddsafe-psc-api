import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../../common/decorators/current-user.decorator';
import { RequireAuth } from '../../../common/decorators/public.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../../common/enums/role.enum';
import { RolesGuard } from '../../../common/guards/roles.guard';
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
@RequireAuth()
@UseGuards(RolesGuard)
@Roles(
  UserRole.PSC_SUPER_ADMIN,
  UserRole.PSC_ADMIN,
  UserRole.SUPREME_GUARD,
  UserRole.D_DEGREE_INTERNAL_ADMIN,
)
@Controller('sites')
export class SitesController {
  constructor(private readonly sitesService: SitesService) {}

  private resolvePscId(
    user?: CurrentUserPayload,
    queryPscId?: string,
  ): string {
    if (user?.principalType === 'PSC_USER' && user.pscId) {
      return user.pscId;
    }
    return queryPscId || 'psc-secureforce-001';
  }

  @Post()
  @ApiOperation({
    summary: 'Estate Site Onboarding (Step 6)',
    description:
      'Configures the security deployment for a contracted estate: security posts, headcount requirements per shift, patrol checkpoints, and incident escalation protocols.',
  })
  @ApiResponse({ status: 201, description: 'Site deployment configured in AWAITING_AUTHORIZATION status' })
  async createSite(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string | undefined,
    @Body() dto: CreateSiteDto,
  ) {
    const site = await this.sitesService.createSite(
      this.resolvePscId(user, pscId),
      dto,
    );
    return new ApiResponseDto(
      site,
      'Estate site profile configured and ready for deployment authorization',
    );
  }

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.HR_MANAGER,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'List Configured Sites',
    description: 'Retrieves all site deployment profiles for the PSC, optionally filtered by estate ID.',
  })
  @ApiQuery({ name: 'estateId', required: false })
  async listSites(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId?: string,
    @Query('estateId') estateId?: string,
  ) {
    const sites = await this.sitesService.listSites(
      this.resolvePscId(user, pscId),
      estateId,
    );
    return new ApiResponseDto(sites, 'Sites fetched successfully');
  }

  @Get(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.HR_MANAGER,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get Site Deployment Profile' })
  async getSite(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string | undefined,
    @Param('id') siteId: string,
  ) {
    const site = await this.sitesService.findById(
      this.resolvePscId(user, pscId),
      siteId,
    );
    return new ApiResponseDto(site, 'Site profile fetched');
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Update Site Deployment Status' })
  async updateStatus(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string | undefined,
    @Param('id') siteId: string,
    @Body('status') status: SiteStatus,
  ) {
    const site = await this.sitesService.updateStatus(
      this.resolvePscId(user, pscId),
      siteId,
      status,
    );
    return new ApiResponseDto(site, 'Site status updated');
  }

  @Post(':id/posts')
  @ApiOperation({ summary: 'Add Security Post to Site' })
  async addPost(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string | undefined,
    @Param('id') siteId: string,
    @Body() dto: SecurityPostDto,
  ) {
    const site = await this.sitesService.addSecurityPost(
      this.resolvePscId(user, pscId),
      siteId,
      dto,
    );
    return new ApiResponseDto(site, 'Security post added to site profile');
  }

  @Post(':id/checkpoints')
  @ApiOperation({ summary: 'Add Mandatory Patrol Checkpoint' })
  async addCheckpoint(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string | undefined,
    @Param('id') siteId: string,
    @Body() dto: PatrolCheckpointDto,
  ) {
    const site = await this.sitesService.addCheckpoint(
      this.resolvePscId(user, pscId),
      siteId,
      dto,
    );
    return new ApiResponseDto(site, 'Patrol checkpoint added to site profile');
  }
}
