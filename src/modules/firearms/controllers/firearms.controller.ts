import {
  BadRequestException,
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
  CreateFirearmDto,
  CreateFirearmInspectionDto,
  IssueFirearmDto,
  RecordAmmunitionMovementDto,
  ReturnFirearmDto,
  UpdateFirearmDto,
} from '../dto/firearm.dto';
import { FirearmsService } from '../services/firearms.service';

@ApiTags('Firearms & Armory Register')
@ApiBearerAuth()
@Controller('psc/firearms')
export class FirearmsController {
  constructor(private readonly firearmsService: FirearmsService) {}

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'weaponType', required: false })
  @ApiQuery({ name: 'armoryLocation', required: false })
  @ApiOperation({ summary: 'List registered PSC firearms in armory' })
  async listFirearms(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('status') status?: string,
    @Query('weaponType') weaponType?: string,
    @Query('armoryLocation') armoryLocation?: string,
  ) {
    const items = await this.firearmsService.listFirearms(pscId, {
      status,
      weaponType,
      armoryLocation,
    });
    return new ApiResponseDto(items, 'Firearms fetched successfully');
  }

  @Post()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Register a licensed firearm in the armory register' })
  async registerFirearm(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateFirearmDto,
  ) {
    const item = await this.firearmsService.registerFirearm(pscId, dto);
    return new ApiResponseDto(item, 'Firearm registered in armory');
  }

  @Get('ammunition')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'List ammunition stock levels and low-stock alerts' })
  async listAmmunition(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
  ) {
    const stocks = await this.firearmsService.listAmmunitionStocks(pscId);
    return new ApiResponseDto(stocks, 'Ammunition stock levels fetched');
  }

  @Post('ammunition/movements')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Record ammunition restock or audit adjustment' })
  async recordAmmunitionMovement(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: RecordAmmunitionMovementDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const result = await this.firearmsService.adjustAmmunitionStock(
      pscId,
      dto,
      user?.id || 'system',
    );
    return new ApiResponseDto(result, 'Ammunition movement recorded');
  }

  @Get('inspections')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiQuery({ name: 'firearmId', required: false })
  @ApiOperation({ summary: 'List firearm safety and compliance inspections' })
  async listInspections(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('firearmId') firearmId?: string,
  ) {
    const items = await this.firearmsService.listInspections(pscId, firearmId);
    return new ApiResponseDto(items, 'Firearm inspections fetched');
  }

  @Post('inspections')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Record firearm inspection (DEFECTIVE auto-marks UNDER_MAINTENANCE)',
  })
  async createInspectionDirect(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateFirearmInspectionDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    if (!dto.firearmId) {
      throw new BadRequestException('firearmId is required in request body');
    }
    const result = await this.firearmsService.recordInspection(
      pscId,
      dto.firearmId,
      dto,
      user?.id || 'system',
    );
    return new ApiResponseDto(result, 'Firearm inspection recorded');
  }

  @Get(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Get firearm details with custody log and inspection history',
  })
  async getFirearm(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
  ) {
    const detail = await this.firearmsService.getFirearmDetail(pscId, id);
    return new ApiResponseDto(detail, 'Firearm details fetched');
  }

  @Patch(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Update firearm status or permit renewal details' })
  async updateFirearm(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: UpdateFirearmDto,
  ) {
    const updated = await this.firearmsService.updateFirearm(pscId, id, dto);
    return new ApiResponseDto(updated, 'Firearm updated successfully');
  }

  @Post(':id/issue')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary:
      'Sign out firearm and ammunition to an eligible guard (blocks expired permits)',
  })
  async issueFirearm(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: IssueFirearmDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const result = await this.firearmsService.issueFirearm(
      pscId,
      id,
      dto,
      user?.id || 'system',
    );
    return new ApiResponseDto(result, 'Firearm signed out to guard');
  }

  @Post(':id/return')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Sign firearm and unexpended ammunition back into armory',
  })
  async returnFirearm(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: ReturnFirearmDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const result = await this.firearmsService.returnFirearm(
      pscId,
      id,
      dto,
      user?.id || 'system',
    );
    return new ApiResponseDto(result, 'Firearm returned to armory');
  }

  @Post(':id/inspections')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.INSPECTOR,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Log inspection against a specific firearm' })
  async inspectFirearm(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: CreateFirearmInspectionDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const result = await this.firearmsService.recordInspection(
      pscId,
      id,
      dto,
      user?.id || 'system',
    );
    return new ApiResponseDto(result, 'Firearm inspection recorded');
  }
}
