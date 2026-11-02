import { SetMetadata } from '@nestjs/common';
import { GrantScope } from '../enums/scope.enum';

export const REQUIRE_SCOPE_KEY = 'require_scope';
export const RequireScope = (scope: GrantScope) => SetMetadata(REQUIRE_SCOPE_KEY, scope);
