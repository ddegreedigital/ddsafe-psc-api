import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const REQUIRE_AUTH_KEY = 'requireAuth';
export const RequireAuth = () => SetMetadata(REQUIRE_AUTH_KEY, true);
