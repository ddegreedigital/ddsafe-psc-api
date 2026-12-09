import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { UserRole } from '../../../common/enums/role.enum';
import { ClientPortalService } from '../services/client-portal.service';

@ApiTags('Client Estate Portal')
@ApiBearerAuth()
@Roles(UserRole.ESTATE_ADMIN)
@Controller('client')
export class ClientPortalController {
  constructor(private readonly clientPortalService: ClientPortalService) {}

  @Get('shifts')
  @ApiOperation({
    summary: 'List Estate Shift Assignments (Client Scoped)',
    description:
      'Returns shift assignments strictly scoped to the authenticated ESTATE_ADMIN estateId.',
  })
  @ApiQuery({ name: 'startDate', required: false })
  @ApiQuery({ name: 'endDate', required: false })
  @ApiQuery({ name: 'guardId', required: false })
  async listShifts(
    @CurrentUser() user: CurrentUserPayload,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('guardId') guardId?: string,
  ) {
    const shifts = await this.clientPortalService.listShifts(user, {
      startDate,
      endDate,
      guardId,
    });
    return new ApiResponseDto(shifts, 'Estate shifts fetched successfully');
  }

  @Get('guards')
  @ApiOperation({
    summary: 'List Guards Assigned to Estate (Client-Safe Projection)',
    description:
      'Returns deployed guards assigned to the authenticated ESTATE_ADMIN estateId with NDPA-sensitive personal/financial fields stripped.',
  })
  async listGuards(@CurrentUser() user: CurrentUserPayload) {
    const guards = await this.clientPortalService.listGuards(user);
    return new ApiResponseDto(guards, 'Estate guards fetched successfully');
  }

  @Get('incidents')
  @ApiOperation({
    summary: 'List Estate Security Incidents (Client Scoped)',
  })
  @ApiQuery({ name: 'isSos', required: false, type: Boolean })
  async listIncidents(
    @CurrentUser() user: CurrentUserPayload,
    @Query('isSos') isSos?: string,
  ) {
    const parsedIsSos =
      isSos === undefined ? undefined : isSos === 'true';
    const incidents = await this.clientPortalService.listIncidents(user, {
      isSos: parsedIsSos,
    });
    return new ApiResponseDto(
      incidents,
      'Estate incidents fetched successfully',
    );
  }

  @Get('invoices')
  @ApiOperation({
    summary: 'List Estate Billing Invoices (Client Scoped)',
  })
  async listInvoices(@CurrentUser() user: CurrentUserPayload) {
    const invoices = await this.clientPortalService.listInvoices(user);
    return new ApiResponseDto(invoices, 'Estate invoices fetched successfully');
  }

  @Get('contracts')
  @ApiOperation({
    summary: 'List Estate Security Contracts (Client Scoped)',
  })
  async listContracts(@CurrentUser() user: CurrentUserPayload) {
    const contracts = await this.clientPortalService.listContracts(user);
    return new ApiResponseDto(
      contracts,
      'Estate contracts fetched successfully',
    );
  }
}
