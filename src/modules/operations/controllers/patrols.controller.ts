import { Body, Controller, Get, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { UserRole } from '../../../common/enums/role.enum';
import {
  RecordGuardPositionDto,
  TogglePatrolGpsDto,
} from '../dto/patrol-gps.dto';
import { PatrolsService } from '../services/patrols.service';

@ApiTags('Patrol GPS & Live Tracking')
@ApiBearerAuth()
@Controller('patrols')
export class PatrolsController {
  constructor(private readonly patrolsService: PatrolsService) {}

  @Get('gps-switch')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Get Per-Estate Patrol GPS Switch Status',
    description:
      'Returns the live patrol GPS tracking toggle state, geofence radius, and ping interval per authorized estate.',
  })
  @ApiQuery({ name: 'pscId', required: false, example: 'psc-secureforce-001' })
  @ApiQuery({ name: 'estateId', required: false, example: 'estate-oderasafe' })
  async getGpsSwitches(
    @Query('pscId') pscId?: string,
    @Query('estateId') estateId?: string,
  ) {
    const configs = await this.patrolsService.getGpsSwitches(
      pscId || 'psc-secureforce-001',
      estateId,
    );
    return new ApiResponseDto(configs, 'Patrol GPS switch status fetched');
  }

  @Patch('gps-switch')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Toggle Per-Estate Patrol GPS Switch',
    description:
      'Enables or disables live patrol GPS tracking and updates geofence/ping settings for a specific estate.',
  })
  @ApiQuery({ name: 'pscId', required: false, example: 'psc-secureforce-001' })
  async toggleGpsSwitch(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: TogglePatrolGpsDto,
  ) {
    const config = await this.patrolsService.toggleGpsSwitch(
      pscId,
      dto,
      user?.email,
    );
    return new ApiResponseDto(config, 'Patrol GPS switch updated');
  }

  @Post('live-positions')
  @Roles(
    UserRole.GUARD,
    UserRole.SUPER_GUARD,
    UserRole.SUPREME_GUARD,
    UserRole.PSC_ADMIN,
    UserRole.PSC_SUPER_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Submit Guard Live GPS Position',
    description:
      'Records the latest GPS coordinates for a deployed guard when patrol GPS tracking is enabled for the estate.',
  })
  @ApiQuery({ name: 'pscId', required: false, example: 'psc-secureforce-001' })
  async recordGuardPosition(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: RecordGuardPositionDto,
  ) {
    const position = await this.patrolsService.recordGuardPosition(pscId, dto);
    return new ApiResponseDto(position, 'Guard GPS position recorded');
  }

  @Get('live-positions')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Get Live Guard Positions Feed',
    description:
      'Returns the latest live guard coordinates across authorized estates (requires PATROL or SOS_LOCATION grant scope and enabled GPS switch).',
  })
  @ApiQuery({ name: 'pscId', required: false, example: 'psc-secureforce-001' })
  @ApiQuery({ name: 'estateId', required: false, example: 'estate-oderasafe' })
  async getLivePositions(
    @Query('pscId') pscId?: string,
    @Query('estateId') estateId?: string,
  ) {
    const feed = await this.patrolsService.getLiveGuardPositions(
      pscId || 'psc-secureforce-001',
      estateId,
    );
    return new ApiResponseDto(feed, 'Live guard positions fetched');
  }
}
