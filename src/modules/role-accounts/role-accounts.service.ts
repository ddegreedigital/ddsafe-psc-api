import { Injectable } from '@nestjs/common';
import { UserRole } from '../../common/enums/role.enum';
import { AuthService, PublicPscUser } from '../auth/services/auth.service';
import { CreateRoleAccountDto, UpdateRoleAccountDto } from './dto/role-account.dto';

@Injectable()
export class RoleAccountsService {
  constructor(private readonly authService: AuthService) {}

  async listByRole(pscId: string, role: UserRole): Promise<PublicPscUser[]> {
    return this.authService.listUsersByRole(pscId, role);
  }

  async inviteForRole(
    pscId: string,
    role: UserRole.INSPECTOR | UserRole.HR_MANAGER | UserRole.FINANCE_MANAGER,
    defaultJobTitle: string,
    defaultDepartment: string,
    dto: CreateRoleAccountDto,
  ) {
    return this.authService.inviteUser(pscId, {
      fullName: dto.fullName,
      email: dto.email,
      phone: dto.phone,
      jobTitle: dto.jobTitle || defaultJobTitle,
      role,
      assignedSiteIds: dto.assignedSiteIds,
      department: dto.department || defaultDepartment,
      password: dto.password,
    });
  }

  async updateForRole(
    pscId: string,
    userId: string,
    role: UserRole,
    dto: UpdateRoleAccountDto,
  ): Promise<PublicPscUser> {
    return this.authService.updateUserRoleAccount(pscId, userId, role, dto);
  }
}
