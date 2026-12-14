import {
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { UserRole } from '../enums/role.enum';

export type PrincipalType = 'PSC_USER' | 'ESTATE_ADMIN' | 'PLATFORM_ADMIN';

export interface CurrentUserPayload {
  id: string;
  email: string;
  principalType: PrincipalType;
  pscId?: string;
  estateId?: string;
  guardId?: string;
  roles: UserRole[];
}

const NON_GUARD_PRIVILEGED_ROLES = new Set<UserRole>([
  UserRole.PSC_SUPER_ADMIN,
  UserRole.PSC_ADMIN,
  UserRole.SUPREME_GUARD,
  UserRole.SUPER_GUARD,
  UserRole.HR_MANAGER,
  UserRole.FINANCE_MANAGER,
  UserRole.PSC_BILLING_ADMIN,
  UserRole.INSPECTOR,
  UserRole.D_DEGREE_INTERNAL_ADMIN,
]);

/**
 * Returns true when the authenticated user is a standalone GUARD portal user
 * (must be strictly scoped to their own guardId / pscId).
 */
export function isScopedGuard(user?: CurrentUserPayload): boolean {
  if (!user?.roles?.length) return false;
  return (
    user.roles.includes(UserRole.GUARD) &&
    !user.roles.some((r) => NON_GUARD_PRIVILEGED_ROLES.has(r))
  );
}

/**
 * Returns the authenticated guard's own guardId, or throws 403 if unlinked.
 */
export function requireOwnGuardId(user?: CurrentUserPayload): string {
  if (!user?.guardId) {
    throw new ForbiddenException(
      'Guard account is not linked to a guard profile (guardId)',
    );
  }
  return user.guardId;
}

export const CurrentUser = createParamDecorator(
  (data: keyof CurrentUserPayload | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user as CurrentUserPayload;
    return data ? user?.[data] : user;
  },
);
