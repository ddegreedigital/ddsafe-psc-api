import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { UserRole } from '../../../common/enums/role.enum';
import {
  CreateClientEstateDto,
  UpdateClientEstateDto,
} from '../dto/client-crm.dto';
import { ClientCrmService } from '../services/client-crm.service';

@ApiTags('Client Directory, Comms & CSAT Ratings')
@ApiBearerAuth()
@Controller('psc/estates')
export class ClientEstatesController {
  constructor(private readonly crmService: ClientCrmService) {}

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary:
      'List PSC client estates/branches merged with Hub grant & contract status',
  })
  async list(@Query('pscId') pscId: string = 'psc-secureforce-001') {
    const items = await this.crmService.listClientEstates(pscId);
    return new ApiResponseDto(items, 'Client estates fetched successfully');
  }

  @Post()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Onboard a new PSC client estate/branch (PSC-owned directory)',
  })
  async create(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateClientEstateDto,
  ) {
    const item = await this.crmService.createClientEstate(pscId, dto);
    return new ApiResponseDto(item, 'Client estate created successfully');
  }

  @Get(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get client estate/branch details' })
  async getOne(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
  ) {
    const item = await this.crmService.getClientEstate(pscId, id);
    return new ApiResponseDto(item, 'Client estate fetched');
  }

  @Patch(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Update client estate/branch onboarding status' })
  async update(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: UpdateClientEstateDto,
  ) {
    const item = await this.crmService.updateClientEstate(pscId, id, dto);
    return new ApiResponseDto(item, 'Client estate updated');
  }
}
