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
  CreateClientCommDto,
  UpdateClientCommDto,
} from '../dto/client-crm.dto';
import { ClientCrmService } from '../services/client-crm.service';

@ApiTags('Client Directory, Comms & CSAT Ratings')
@ApiBearerAuth()
@Controller('psc/client-comms')
export class ClientCommsController {
  constructor(private readonly crmService: ClientCrmService) {}

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiQuery({ name: 'clientId', required: false })
  @ApiQuery({ name: 'estateId', required: false })
  @ApiQuery({ name: 'channel', required: false })
  @ApiOperation({ summary: 'List client communication logs' })
  async list(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('clientId') clientId?: string,
    @Query('estateId') estateId?: string,
    @Query('channel') channel?: string,
  ) {
    const items = await this.crmService.listComms(pscId, {
      clientId,
      estateId,
      channel,
    });
    return new ApiResponseDto(items, 'Client communications fetched');
  }

  @Post()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Log a client communication entry' })
  async create(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateClientCommDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const item = await this.crmService.createComm(
      pscId,
      dto,
      user?.id || 'system',
    );
    return new ApiResponseDto(item, 'Client communication logged');
  }

  @Patch(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Mark communication follow-up completed or update notes' })
  async update(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: UpdateClientCommDto,
  ) {
    const item = await this.crmService.updateComm(pscId, id, dto);
    return new ApiResponseDto(item, 'Client communication updated');
  }
}
