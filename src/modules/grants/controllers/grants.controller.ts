import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { GRANTS_PORT, IGrantsPort } from '../interfaces/grants-port.interface';
import { CreateGrantDto, RevokeGrantDto } from '../dto/create-grant.dto';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';

@ApiTags('PSC Access Management')
@ApiBearerAuth()
@Controller('estates/:estateId/grants')
export class GrantsController {
  constructor(@Inject(GRANTS_PORT) private readonly grantsPort: IGrantsPort) {}

  @Post()
  @ApiOperation({
    summary: 'Grant PSC Access (Estate Admin)',
    description:
      'Estate Admin explicitly authorizes a PSC to access permitted operational scopes for this estate.',
  })
  @ApiResponse({ status: 201, description: 'Grant successfully issued and activated' })
  async createGrant(
    @Param('estateId') estateId: string,
    @Body() dto: CreateGrantDto,
  ) {
    const grant = await this.grantsPort.createGrant({
      pscId: dto.pscId,
      estateId,
      contractId: dto.contractId,
      scopes: dto.scopes,
      expiresAt: new Date(dto.expiresAt),
      approvedBy: 'estate.admin@oderasafe.com', // Extracted from CurrentUser in production
    });

    return new ApiResponseDto(grant, 'Estate access grant successfully created and active');
  }

  @Patch(':grantId/revoke')
  @ApiOperation({
    summary: 'Revoke PSC Access (Estate Admin)',
    description:
      'Immediately revokes the PSC access grant. Any subsequent requests for operational data will be blocked.',
  })
  @ApiResponse({ status: 200, description: 'Grant revoked immediately' })
  async revokeGrant(
    @Param('estateId') estateId: string,
    @Param('grantId') grantId: string,
    @Body() dto: RevokeGrantDto,
  ) {
    const grant = await this.grantsPort.revokeGrant(
      grantId,
      'estate.admin@oderasafe.com',
      dto.reason,
    );
    return new ApiResponseDto(grant, 'Grant revoked successfully. Operational access blocked.');
  }

  @Get()
  @ApiOperation({
    summary: 'Get Grant for Estate (PSC & Estate Admin)',
    description: 'Retrieves the latest grant record for this estate.',
  })
  async getGrant(
    @Param('estateId') estateId: string,
  ) {
    const grant = await this.grantsPort.findGrantByEstate(estateId);
    return new ApiResponseDto(grant, 'Grant details fetched');
  }
}
