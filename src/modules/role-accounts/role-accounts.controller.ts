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
import { ApiResponseDto } from '../../common/dto/api-response.dto';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/role.enum';
import { CreateRoleAccountDto, UpdateRoleAccountDto } from './dto/role-account.dto';
import { RoleAccountsService } from './role-accounts.service';

@ApiTags('Role Accounts (Inspectors, HR & Finance)')
@ApiBearerAuth()
@Controller('psc')
export class RoleAccountsController {
  constructor(private readonly roleAccountsService: RoleAccountsService) {}

  @Get('inspectors')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'List field Inspector accounts in PSC tenant' })
  async listInspectors(@Query('pscId') pscId: string = 'psc-secureforce-001') {
    const users = await this.roleAccountsService.listByRole(pscId, UserRole.INSPECTOR);
    return new ApiResponseDto(users, 'Inspectors fetched successfully');
  }

  @Post('inspectors')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Invite a new field Inspector account' })
  async createInspector(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateRoleAccountDto,
  ) {
    const result = await this.roleAccountsService.inviteForRole(
      pscId,
      UserRole.INSPECTOR,
      'Field Inspector',
      'Field Operations',
      dto,
    );
    return new ApiResponseDto(result, 'Inspector account invited successfully');
  }

  @Patch('inspectors/:id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Update Inspector assigned sites, profile, or active status' })
  async updateInspector(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: UpdateRoleAccountDto,
  ) {
    const updated = await this.roleAccountsService.updateForRole(
      pscId,
      id,
      UserRole.INSPECTOR,
      dto,
    );
    return new ApiResponseDto(updated, 'Inspector account updated successfully');
  }

  @Get('hr-users')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'List HR Manager accounts in PSC tenant' })
  async listHrUsers(@Query('pscId') pscId: string = 'psc-secureforce-001') {
    const users = await this.roleAccountsService.listByRole(pscId, UserRole.HR_MANAGER);
    return new ApiResponseDto(users, 'HR users fetched successfully');
  }

  @Post('hr-users')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Invite a new HR Manager account' })
  async createHrUser(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateRoleAccountDto,
  ) {
    const result = await this.roleAccountsService.inviteForRole(
      pscId,
      UserRole.HR_MANAGER,
      'HR Manager',
      'Human Resources',
      dto,
    );
    return new ApiResponseDto(result, 'HR user invited successfully');
  }

  @Patch('hr-users/:id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Update HR Manager account details or active status' })
  async updateHrUser(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: UpdateRoleAccountDto,
  ) {
    const updated = await this.roleAccountsService.updateForRole(
      pscId,
      id,
      UserRole.HR_MANAGER,
      dto,
    );
    return new ApiResponseDto(updated, 'HR user updated successfully');
  }

  @Get('finance-users')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'List Finance Manager accounts in PSC tenant' })
  async listFinanceUsers(@Query('pscId') pscId: string = 'psc-secureforce-001') {
    const users = await this.roleAccountsService.listByRole(
      pscId,
      UserRole.FINANCE_MANAGER,
    );
    return new ApiResponseDto(users, 'Finance users fetched successfully');
  }

  @Post('finance-users')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Invite a new Finance Manager account' })
  async createFinanceUser(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateRoleAccountDto,
  ) {
    const result = await this.roleAccountsService.inviteForRole(
      pscId,
      UserRole.FINANCE_MANAGER,
      'Finance Manager',
      'Finance & Payroll',
      dto,
    );
    return new ApiResponseDto(result, 'Finance user invited successfully');
  }

  @Patch('finance-users/:id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Update Finance Manager account details or active status' })
  async updateFinanceUser(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: UpdateRoleAccountDto,
  ) {
    const updated = await this.roleAccountsService.updateForRole(
      pscId,
      id,
      UserRole.FINANCE_MANAGER,
      dto,
    );
    return new ApiResponseDto(updated, 'Finance user updated successfully');
  }
}
