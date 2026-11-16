import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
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
import {
  CreateGrantDto,
  ExtendGrantDto,
  RevokeGrantDto,
} from '../dto/create-grant.dto';
import { GRANTS_PORT, IGrantsPort } from '../interfaces/grants-port.interface';

@ApiTags('PSC Access Management')
@ApiBearerAuth()
@RequireAuth()
@Controller('estates/:estateId/grants')
export class GrantsController {
  constructor(@Inject(GRANTS_PORT) private readonly grantsPort: IGrantsPort) {}

  @Post()
  @UseGuards(RolesGuard)
  @Roles(UserRole.ESTATE_ADMIN)
  @ApiOperation({
    deprecated: true,
    summary: 'Grant PSC Access (Estate Admin Only — Deprecated in PSC API)',
    description:
      'Deprecated: Grant approval is owned by the Estate API (/_dds8/v1/psc/access-grants). Retained temporarily for backward compatibility.',
  })
  @ApiResponse({
    status: 201,
    description: 'Grant successfully issued and activated',
  })
  async createGrant(
    @Param('estateId') estateId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: CreateGrantDto,
  ) {
    if (
      user.principalType !== 'ESTATE_ADMIN' ||
      user.estateId !== estateId
    ) {
      throw new ForbiddenException(
        'Access denied: Only the Estate Admin of this estate can issue a PSC access grant',
      );
    }

    const grant = await this.grantsPort.createGrant({
      pscId: dto.pscId,
      estateId,
      contractId: dto.contractId,
      scopes: dto.scopes,
      expiresAt: new Date(dto.expiresAt),
      approvedBy: user.email,
    });

    return new ApiResponseDto(
      grant,
      'Estate access grant successfully created and active',
    );
  }

  @Patch(':grantId/revoke')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ESTATE_ADMIN)
  @ApiOperation({
    deprecated: true,
    summary: 'Revoke PSC Access (Estate Admin Only — Deprecated in PSC API)',
    description:
      'Deprecated: Grant revocation is owned by the Estate API (/_dds8/v1/psc/access-grants). Retained temporarily for backward compatibility.',
  })
  @ApiResponse({ status: 200, description: 'Grant revoked immediately' })
  async revokeGrant(
    @Param('estateId') estateId: string,
    @Param('grantId') grantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: RevokeGrantDto,
  ) {
    if (
      user.principalType !== 'ESTATE_ADMIN' ||
      user.estateId !== estateId
    ) {
      throw new ForbiddenException(
        'Access denied: Only the Estate Admin of this estate can revoke a PSC access grant',
      );
    }

    const grant = await this.grantsPort.revokeGrant(
      grantId,
      user.email,
      dto.reason,
    );
    return new ApiResponseDto(
      grant,
      'Grant revoked successfully. Operational access blocked.',
    );
  }

  @Patch(':grantId/extend')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ESTATE_ADMIN)
  @ApiOperation({
    summary: 'Extend PSC Access Grant Expiry (Estate Admin Only - Step 17)',
    description:
      'Extends the expiry timestamp of an existing estate access grant upon contract renewal.',
  })
  @ApiResponse({ status: 200, description: 'Grant expiry extended' })
  async extendGrant(
    @Param('estateId') estateId: string,
    @Param('grantId') grantId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: ExtendGrantDto,
  ) {
    if (
      user.principalType !== 'ESTATE_ADMIN' ||
      user.estateId !== estateId
    ) {
      throw new ForbiddenException(
        'Access denied: Only the Estate Admin of this estate can extend a PSC access grant',
      );
    }

    const grant = await this.grantsPort.extendGrant(
      grantId,
      new Date(dto.newExpiresAt),
    );
    return new ApiResponseDto(grant, 'Grant expiry extended successfully');
  }

  @Get()
  @ApiOperation({
    summary: 'Get Grant for Estate (Authorized Estate Admin or Grant Owner PSC)',
    description: 'Retrieves the latest grant record for this estate.',
  })
  async getGrant(
    @Param('estateId') estateId: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    if (user.principalType === 'ESTATE_ADMIN') {
      if (user.estateId !== estateId) {
        throw new ForbiddenException(
          'Access denied: Cannot inspect grants for another estate',
        );
      }
      const grant = await this.grantsPort.findGrantByEstate(estateId);
      return new ApiResponseDto(grant, 'Grant details fetched');
    }

    if (user.principalType === 'PSC_USER') {
      const grant = await this.grantsPort.findGrantByEstate(
        estateId,
        user.pscId ?? undefined,
      );
      if (!grant || grant.pscId !== user.pscId) {
        throw new NotFoundException(
          `No access grant found for estate ${estateId}`,
        );
      }
      return new ApiResponseDto(grant, 'Grant details fetched');
    }

    const grant = await this.grantsPort.findGrantByEstate(estateId);
    return new ApiResponseDto(grant, 'Grant details fetched');
  }
}
