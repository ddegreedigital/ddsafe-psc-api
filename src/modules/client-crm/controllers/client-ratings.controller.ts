import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { UserRole } from '../../../common/enums/role.enum';
import {
  CreateClientRatingDto,
  RespondClientRatingDto,
} from '../dto/client-crm.dto';
import { ClientCrmService } from '../services/client-crm.service';

@ApiTags('Client Directory, Comms & CSAT Ratings')
@ApiBearerAuth()
@Controller('psc/client-ratings')
export class ClientRatingsController {
  constructor(private readonly crmService: ClientCrmService) {}

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.ESTATE_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiQuery({ name: 'estateId', required: false })
  @ApiQuery({ name: 'clientId', required: false })
  @ApiQuery({ name: 'period', required: false })
  @ApiOperation({
    summary: 'List client star ratings with aggregate CSAT average and distribution',
  })
  async list(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId?: string,
    @Query('estateId') estateId?: string,
    @Query('clientId') clientId?: string,
    @Query('period') period?: string,
  ) {
    const result = await this.crmService.listRatings({
      pscId:
        user?.principalType === 'ESTATE_ADMIN'
          ? undefined
          : pscId || user?.pscId || 'psc-secureforce-001',
      estateId:
        user?.principalType === 'ESTATE_ADMIN' ? user.estateId : estateId,
      clientId,
      period,
    });
    return new ApiResponseDto(
      result.items,
      'Client ratings fetched successfully',
      result.meta,
    );
  }

  @Post()
  @Roles(
    UserRole.ESTATE_ADMIN,
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary:
      'Submit estate client star rating (1-5 stars across conduct, punctuality, response, supervision)',
  })
  async create(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string | undefined,
    @Body() dto: CreateClientRatingDto,
  ) {
    const effectiveDto: CreateClientRatingDto =
      user?.principalType === 'ESTATE_ADMIN' && user.estateId
        ? { ...dto, estateId: user.estateId }
        : dto;

    const item = await this.crmService.createRating({
      pscId:
        user?.principalType === 'ESTATE_ADMIN'
          ? dto.pscId || user.pscId
          : pscId || user?.pscId || 'psc-secureforce-001',
      dto: effectiveDto,
      submittedByUserId: user?.id || 'system',
      submittedByName: user?.email || 'Client User',
      submittedByRole: user?.roles?.[0] || 'ESTATE_ADMIN',
    });
    return new ApiResponseDto(item, 'Client rating submitted successfully');
  }

  @Patch(':id/respond')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Submit PSC management response to a client rating' })
  async respond(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: RespondClientRatingDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const item = await this.crmService.respondToRating(
      pscId,
      id,
      dto,
      user?.id || 'system',
    );
    return new ApiResponseDto(item, 'Management response recorded');
  }
}
