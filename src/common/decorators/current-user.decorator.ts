import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { UserRole } from '../enums/role.enum';

export interface CurrentUserPayload {
  id: string;
  email: string;
  pscId?: string;
  estateId?: string;
  roles: UserRole[];
}

export const CurrentUser = createParamDecorator(
  (data: keyof CurrentUserPayload | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user as CurrentUserPayload;
    return data ? user?.[data] : user;
  },
);
