import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../../common/decorators/current-user.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import {
  Public,
  RequireAuth,
} from '../../../common/decorators/public.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../../common/enums/role.enum';
import { AuthRateLimitGuard } from '../../../common/guards/auth-rate-limit.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  InvitePscUserDto,
  LoginDto,
  LogoutDto,
  RefreshTokenDto,
  ResetPasswordDto,
  SetupPasswordDto,
  UpdatePscUserDto,
  VerifyEmailDto,
} from '../dto/auth.dto';
import { AuthService } from '../services/auth.service';

@ApiTags('0. Authentication & Identity (DDSafe Identity Service Proxy)')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @UseGuards(AuthRateLimitGuard)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Authenticate PSC user or Platform Admin via DDSafe Identity Service (`product: "psc"`)',
    description:
      'Proxies login to `POST /v1/auth/login` on DDSafe Identity Service with `product: "psc"`, verifies the RS256 token via JWKS (including `aud`, `exp`, `nbf`), links the identity to the local user record, and returns tokens + user profile.',
  })
  @ApiResponse({ status: 200, description: 'Authenticated successfully' })
  @ApiResponse({ status: 401, description: 'Invalid email or password' })
  @ApiResponse({ status: 429, description: 'Too many login attempts' })
  async login(@Body() dto: LoginDto) {
    const result = await this.authService.login(dto);
    return new ApiResponseDto(result, 'User authenticated successfully');
  }

  @Public()
  @UseGuards(AuthRateLimitGuard)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rotate refresh token via DDSafe Identity Service',
  })
  @ApiResponse({ status: 200, description: 'Rotated access and refresh tokens' })
  async refresh(@Body() dto: RefreshTokenDto) {
    const result = await this.authService.refresh(dto);
    return new ApiResponseDto(result, 'Tokens refreshed successfully');
  }

  @Public()
  @UseGuards(AuthRateLimitGuard)
  @Post('email/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Complete 6-digit email verification code and obtain passwordSetupToken',
    description:
      'Proxies `POST /v1/email/verification/complete` on DDSafe Identity Service.',
  })
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    const result = await this.authService.verifyEmail(dto);
    return new ApiResponseDto(result, 'Email verified successfully');
  }

  @Public()
  @UseGuards(AuthRateLimitGuard)
  @Post('password/setup')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Set initial password using passwordSetupToken from email verification',
    description:
      'Proxies `POST /v1/auth/password/setup` on DDSafe Identity Service.',
  })
  async setupPassword(@Body() dto: SetupPasswordDto) {
    const result = await this.authService.setupPassword(dto);
    return new ApiResponseDto(result, 'Password set up successfully');
  }

  @Public()
  @UseGuards(AuthRateLimitGuard)
  @Post('password/forgot')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Request password reset link/token via DDSafe Identity Service',
    description:
      'Proxies `POST /v1/auth/password/forgot` on DDSafe Identity Service.',
  })
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    const result = await this.authService.forgotPassword(dto);
    return new ApiResponseDto(result, 'Password reset request accepted');
  }

  @Public()
  @UseGuards(AuthRateLimitGuard)
  @Post('password/reset')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Complete password reset using token from forgot-password flow',
    description:
      'Proxies `POST /v1/auth/password/reset` on DDSafe Identity Service.',
  })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    const result = await this.authService.resetPassword(dto);
    return new ApiResponseDto(result, 'Password reset completed');
  }

  @RequireAuth()
  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({
    summary: 'Get currently authenticated user profile and company context',
  })
  async getMe(@CurrentUser() user: CurrentUserPayload) {
    const result = await this.authService.getProfile(user);
    return new ApiResponseDto(result, 'User profile fetched');
  }

  @RequireAuth()
  @ApiBearerAuth()
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Change password for authenticated user',
    description:
      'Validates currentPassword and newPassword (12-128 chars). Updates local hash for staging/unlinked users or verifies credentials via Identity Service and dispatches password reset for RS256-linked accounts, revoking active tokens.',
  })
  async changePassword(
    @CurrentUser() user: CurrentUserPayload,
    @Headers('authorization') authHeader: string | undefined,
    @Body() dto: ChangePasswordDto,
  ) {
    const rawToken = authHeader?.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : undefined;
    const result = await this.authService.changePassword(user, rawToken, dto);
    return new ApiResponseDto(result, 'Password change processed successfully');
  }

  @RequireAuth()
  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Logout authenticated session and revoke access/refresh tokens',
    description:
      'Records token JTI/digest in PscRevokedToken and optionally invalidates all prior sessions when allDevices is true.',
  })
  async logout(
    @CurrentUser() user: CurrentUserPayload,
    @Headers('authorization') authHeader: string | undefined,
    @Body() dto: LogoutDto,
  ) {
    const rawToken = authHeader?.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : undefined;
    const result = await this.authService.logout(user, rawToken, dto ?? {});
    return new ApiResponseDto(result, 'Logged out successfully');
  }

  @RequireAuth()
  @UseGuards(RolesGuard)
  @Roles(UserRole.PSC_SUPER_ADMIN, UserRole.PSC_ADMIN)
  @ApiBearerAuth()
  @Post('users')
  @ApiOperation({
    summary:
      'Invite a PSC team member (SUPREME_GUARD, PSC_ADMIN, PSC_BILLING_ADMIN, INSPECTOR, HR_MANAGER, FINANCE_MANAGER, ESTATE_ADMIN, GUARD)',
  })
  async inviteUser(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: InvitePscUserDto,
  ) {
    if (!user?.pscId) {
      throw new BadRequestException(
        'Authenticated user does not belong to a PSC tenant',
      );
    }
    const result = await this.authService.inviteUser(user.pscId, dto);
    return new ApiResponseDto(result, 'PSC user invited successfully');
  }

  @RequireAuth()
  @UseGuards(RolesGuard)
  @Roles(UserRole.PSC_SUPER_ADMIN)
  @ApiBearerAuth()
  @Post('users/:id/resend-onboarding')
  @ApiParam({ name: 'id', description: 'PSC User ID to retry onboarding for' })
  @ApiOperation({
    summary:
      'Retry or resend DDSafe Identity Service onboarding for a PSC user using deterministic Idempotency-Key',
  })
  async resendOnboarding(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id') targetUserId: string,
  ) {
    if (!user?.pscId) {
      throw new BadRequestException(
        'Authenticated user does not belong to a PSC tenant',
      );
    }
    const result = await this.authService.resendOnboarding(
      user.pscId,
      targetUserId,
    );
    return new ApiResponseDto(
      result,
      'Identity Service onboarding request processed',
    );
  }

  @RequireAuth()
  @UseGuards(RolesGuard)
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.PSC_ADMIN,
  )
  @ApiBearerAuth()
  @Get('users')
  @ApiOperation({
    summary: 'List all PSC platform users for the authenticated PSC tenant',
  })
  async listUsers(@CurrentUser() user: CurrentUserPayload) {
    if (!user?.pscId) {
      throw new BadRequestException(
        'Authenticated user does not belong to a PSC tenant',
      );
    }
    const result = await this.authService.listUsers(user.pscId);
    return new ApiResponseDto(result, 'PSC users fetched');
  }

  @RequireAuth()
  @UseGuards(RolesGuard)
  @Roles(UserRole.PSC_SUPER_ADMIN, UserRole.PSC_ADMIN)
  @ApiBearerAuth()
  @Patch('users/:id')
  @ApiParam({ name: 'id', description: 'PSC User ID to update' })
  @ApiOperation({
    summary: 'Update or activate/deactivate a PSC platform user',
  })
  async updateUser(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id') targetUserId: string,
    @Body() dto: UpdatePscUserDto,
  ) {
    if (!user?.pscId) {
      throw new BadRequestException(
        'Authenticated user does not belong to a PSC tenant',
      );
    }
    const result = await this.authService.updateUser(
      user.pscId,
      user.id,
      targetUserId,
      dto,
    );
    return new ApiResponseDto(result, 'PSC user updated successfully');
  }

  @RequireAuth()
  @UseGuards(RolesGuard)
  @Roles(UserRole.PSC_SUPER_ADMIN, UserRole.PSC_ADMIN)
  @ApiBearerAuth()
  @Delete('users/:id')
  @ApiParam({ name: 'id', description: 'PSC User ID to deactivate' })
  @ApiOperation({
    summary: 'Deactivate (soft-delete) a PSC platform user',
  })
  async deactivateUser(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id') targetUserId: string,
  ) {
    if (!user?.pscId) {
      throw new BadRequestException(
        'Authenticated user does not belong to a PSC tenant',
      );
    }
    const result = await this.authService.deactivateUser(
      user.pscId,
      user.id,
      targetUserId,
    );
    return new ApiResponseDto(result, 'PSC user deactivated successfully');
  }
}
