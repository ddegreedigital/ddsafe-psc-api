import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../../common/decorators/current-user.decorator';
import { RequireAuth } from '../../../common/decorators/public.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { UserRole } from '../../../common/enums/role.enum';
import { RolesGuard } from '../../../common/guards/roles.guard';
import type { PscSosInboxStatus } from '../../psc-integration/interfaces/estate-integration.interface';
import {
  AcknowledgeSosBackupDto,
  CreateEstateAccessRequestDto,
  DispatchSosBackupDto,
  RouteSosBackupRequestDto,
  SyncSiteDetailsDto,
} from '../dto/psc-sos.dto';
import { PscSosService } from '../services/psc-sos.service';

@ApiTags('PSC SOS Backup & Access Requests')
@ApiBearerAuth()
@RequireAuth()
@UseGuards(RolesGuard)
@Controller('psc')
export class PscSosController {
  constructor(private readonly pscSosService: PscSosService) {}

  private resolvePscId(
    user: CurrentUserPayload,
    queryPscId?: string,
  ): string {
    if (user.principalType === 'PSC_USER' && user.pscId) {
      return user.pscId;
    }
    return queryPscId || 'psc-secureforce-001';
  }

  @Post('access-requests')
  @Roles(UserRole.PSC_SUPER_ADMIN, UserRole.PSC_ADMIN)
  @ApiOperation({
    summary: 'Submit Estate Access Request',
    description:
      'Submits an estate-specific access request to the Estate API. Remains PENDING until an Estate Admin approves a grant.',
  })
  @ApiResponse({
    status: 201,
    description: 'Estate access request submitted in PENDING status',
  })
  async submitAccessRequest(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: CreateEstateAccessRequestDto,
    @Headers('authorization') authHeader?: string,
  ) {
    const request = await this.pscSosService.submitAccessRequest(
      user,
      dto,
      authHeader,
    );
    return new ApiResponseDto(
      request,
      'Estate access request submitted in PENDING status',
    );
  }

  @Post('sos/access-requests')
  @Roles(UserRole.PSC_SUPER_ADMIN, UserRole.PSC_ADMIN)
  @ApiOperation({
    summary: 'Submit Estate SOS Access Request (Estate API path alias)',
    description:
      'Alias matching /_dds8/v1/psc/sos/access-requests. Submits an estate access request in PENDING status.',
  })
  @ApiResponse({
    status: 201,
    description: 'Estate SOS access request submitted in PENDING status',
  })
  async submitSosAccessRequest(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: CreateEstateAccessRequestDto,
    @Headers('authorization') authHeader?: string,
  ) {
    const request = await this.pscSosService.submitAccessRequest(
      user,
      dto,
      authHeader,
    );
    return new ApiResponseDto(
      request,
      'Estate SOS access request submitted in PENDING status',
    );
  }

  @Get('access-requests')
  @Roles(UserRole.PSC_SUPER_ADMIN, UserRole.PSC_ADMIN, UserRole.SUPREME_GUARD)
  @ApiOperation({ summary: 'List Estate Access Requests' })
  @ApiQuery({ name: 'estateId', required: false })
  async listAccessRequests(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId?: string,
    @Query('estateId') estateId?: string,
  ) {
    const requests = await this.pscSosService.listAccessRequests(
      this.resolvePscId(user, pscId),
      estateId,
    );
    return new ApiResponseDto(requests, 'Estate access requests fetched');
  }

  @Get('sos/access-requests')
  @Roles(UserRole.PSC_SUPER_ADMIN, UserRole.PSC_ADMIN, UserRole.SUPREME_GUARD)
  @ApiOperation({
    summary: 'List Estate SOS Access Requests (Estate API path alias)',
  })
  @ApiQuery({ name: 'estateId', required: false })
  async listSosAccessRequests(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId?: string,
    @Query('estateId') estateId?: string,
  ) {
    const requests = await this.pscSosService.listAccessRequests(
      this.resolvePscId(user, pscId),
      estateId,
    );
    return new ApiResponseDto(requests, 'Estate SOS access requests fetched');
  }

  @Get('access-grants')
  @Roles(UserRole.PSC_SUPER_ADMIN, UserRole.PSC_ADMIN, UserRole.SUPREME_GUARD)
  @ApiOperation({
    summary: 'List Estate Access Grants for PSC (Read-Only)',
    description:
      'Returns estate-specific grants visible to the authenticated PSC.',
  })
  @ApiQuery({ name: 'estateId', required: false })
  async listAccessGrants(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId?: string,
    @Query('estateId') estateId?: string,
  ) {
    const grants = await this.pscSosService.listAccessGrants(
      this.resolvePscId(user, pscId),
      estateId,
    );
    return new ApiResponseDto(grants, 'Estate access grants fetched');
  }

  @Post('site-details')
  @Roles(UserRole.PSC_SUPER_ADMIN, UserRole.PSC_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Synchronize Site Operational Details to Estate API',
    description:
      'Pushes site identity, address, security posts, and dispatch instructions to /_dds8/v1/psc/site-details.',
  })
  async syncSiteDetails(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string | undefined,
    @Body() dto: SyncSiteDetailsDto,
  ) {
    const result = await this.pscSosService.syncSiteDetails(
      this.resolvePscId(user, pscId),
      dto,
    );
    return new ApiResponseDto(
      result,
      'Site operational details queued for synchronization with Estate API',
    );
  }

  @Get('site-details')
  @Roles(UserRole.PSC_SUPER_ADMIN, UserRole.PSC_ADMIN, UserRole.SUPREME_GUARD)
  @ApiOperation({ summary: 'List Synchronized Site Details' })
  @ApiQuery({ name: 'estateId', required: false })
  async listSiteDetails(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId?: string,
    @Query('estateId') estateId?: string,
  ) {
    const details = this.pscSosService.listSiteDetails(
      this.resolvePscId(user, pscId),
      estateId,
    );
    return new ApiResponseDto(details, 'Synchronized site details fetched');
  }

  @Post('integration/sos-backup-requests')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Route Guard SOS Backup Request to PSC Supreme Guard Inbox',
    description:
      'Evaluates SOS subscription, active PSC company, Supreme Guard membership, and unexpired SOS_LOCATION grant before creating an inbox item. Deduplicates repeat requests for the same incidentId.',
  })
  async routeSosBackupRequest(@Body() dto: RouteSosBackupRequestDto) {
    const result = await this.pscSosService.routeSosBackupRequest(dto);
    return new ApiResponseDto(
      result,
      result.routed
        ? result.deduplicated
          ? 'Duplicate SOS backup request deduplicated'
          : 'SOS backup request routed to PSC Supreme Guard inbox'
        : `SOS backup request not routed: ${result.reason}`,
    );
  }

  @Get('sos/inbox')
  @Roles(
    UserRole.SUPREME_GUARD,
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
  )
  @ApiOperation({
    summary: 'List PSC SOS Backup Inbox (Supreme Guard, PSC Super-Admin & PSC Admin)',
    description:
      'Re-checks active PSC company, user membership, grant expiry, and SOS_LOCATION scope on every read. Strips relatedIncident unless INCIDENTS is also granted.',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['PENDING', 'ACKNOWLEDGED', 'DISPATCHED', 'RESOLVED'],
  })
  async listInbox(
    @CurrentUser() user: CurrentUserPayload,
    @Query('status') status?: PscSosInboxStatus,
    @Headers('authorization') authHeader?: string,
  ) {
    const items = await this.pscSosService.listInbox(user, status, authHeader);
    return new ApiResponseDto(items, 'PSC SOS backup inbox fetched');
  }

  @Get('sos/inbox/:itemId')
  @Roles(
    UserRole.SUPREME_GUARD,
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
  )
  @ApiParam({ name: 'itemId', description: 'SOS Inbox Item ID' })
  @ApiOperation({
    summary: 'Get Single SOS Backup Inbox Item (Supreme Guard, PSC Super-Admin & PSC Admin)',
  })
  async getInboxItem(
    @CurrentUser() user: CurrentUserPayload,
    @Param('itemId') itemId: string,
  ) {
    const item = await this.pscSosService.getInboxItem(user, itemId);
    return new ApiResponseDto(item, 'SOS inbox item fetched');
  }

  @Post('sos/inbox/:itemId/acknowledge')
  @Roles(UserRole.SUPREME_GUARD)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'itemId', description: 'SOS Inbox Item ID' })
  @ApiOperation({
    summary: 'Acknowledge SOS Backup Request (Supreme Guard)',
  })
  async acknowledgeInboxItem(
    @CurrentUser() user: CurrentUserPayload,
    @Param('itemId') itemId: string,
    @Body() dto: AcknowledgeSosBackupDto,
    @Headers('authorization') authHeader?: string,
  ) {
    const item = await this.pscSosService.acknowledgeInboxItem(
      user,
      itemId,
      dto,
      authHeader,
    );
    return new ApiResponseDto(item, 'SOS backup request acknowledged');
  }

  @Post('sos/inbox/:itemId/dispatch')
  @Roles(UserRole.SUPREME_GUARD)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'itemId', description: 'SOS Inbox Item ID' })
  @ApiOperation({
    summary: 'Record SOS Backup Dispatch / Coordination (Supreme Guard)',
  })
  async dispatchInboxItem(
    @CurrentUser() user: CurrentUserPayload,
    @Param('itemId') itemId: string,
    @Body() dto: DispatchSosBackupDto,
    @Headers('authorization') authHeader?: string,
  ) {
    const item = await this.pscSosService.dispatchInboxItem(
      user,
      itemId,
      dto,
      authHeader,
    );
    return new ApiResponseDto(item, 'SOS backup dispatch recorded');
  }
}
