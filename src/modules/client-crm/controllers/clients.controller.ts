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
  CreateClientLoginDto,
  CreateClientOrgDto,
  UpdateClientOrgDto,
} from '../dto/client-crm.dto';
import { ClientCrmService } from '../services/client-crm.service';

@ApiTags('Client Directory, Comms & CSAT Ratings')
@ApiBearerAuth()
@Controller('psc/clients')
export class ClientsController {
  constructor(private readonly crmService: ClientCrmService) {}

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiQuery({ name: 'status', required: false })
  @ApiOperation({ summary: 'List PSC client organizations' })
  async list(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('status') status?: string,
  ) {
    const items = await this.crmService.listClients(pscId, status);
    return new ApiResponseDto(items, 'Client organizations fetched');
  }

  @Post()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Create a client organization record' })
  async create(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateClientOrgDto,
  ) {
    const item = await this.crmService.createClient(pscId, dto);
    return new ApiResponseDto(item, 'Client organization created');
  }

  @Get(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get client organization details' })
  async getOne(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
  ) {
    const item = await this.crmService.getClient(pscId, id);
    return new ApiResponseDto(item, 'Client organization fetched');
  }

  @Patch(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Update client organization details' })
  async update(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: UpdateClientOrgDto,
  ) {
    const item = await this.crmService.updateClient(pscId, id, dto);
    return new ApiResponseDto(item, 'Client organization updated');
  }

  @Post(':id/create-login')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary:
      'Provision ESTATE_ADMIN Client Portal login credentials for a client organization',
    description:
      'Creates an ESTATE_ADMIN user linked to the client estate and triggers DDSafe Identity Service onboarding (email verification + password setup).',
  })
  async createLogin(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: CreateClientLoginDto,
  ) {
    const resolvedPscId = user?.pscId || pscId;
    const result = await this.crmService.createClientLogin(
      resolvedPscId,
      id,
      dto ?? {},
    );
    return new ApiResponseDto(
      result,
      'ESTATE_ADMIN client portal login provisioned successfully',
    );
  }
}
