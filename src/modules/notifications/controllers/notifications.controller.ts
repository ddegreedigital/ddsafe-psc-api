import { Controller, Get, Param, Patch, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { UserRole } from '../../../common/enums/role.enum';
import { QueryNotificationsDto } from '../dto/notification.dto';
import { InAppNotificationsService } from '../services/in-app-notifications.service';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly inAppNotificationsService: InAppNotificationsService,
  ) {}

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.PSC_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.INSPECTOR,
    UserRole.HR_MANAGER,
    UserRole.FINANCE_MANAGER,
    UserRole.SUPER_GUARD,
    UserRole.GUARD,
    UserRole.ESTATE_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'List In-App Notifications',
    description:
      'Returns tenant- and role-scoped in-app notifications with unread count and pagination.',
  })
  async listNotifications(
    @CurrentUser() user: CurrentUserPayload,
    @Query() query: QueryNotificationsDto,
  ) {
    const result = await this.inAppNotificationsService.listForUser(
      user,
      query,
    );
    return new ApiResponseDto(result, 'Notifications fetched successfully', {
      unreadCount: result.unreadCount,
      total: result.total,
      page: result.page,
      limit: result.limit,
    });
  }

  @Patch('read-all')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.PSC_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.INSPECTOR,
    UserRole.HR_MANAGER,
    UserRole.FINANCE_MANAGER,
    UserRole.SUPER_GUARD,
    UserRole.GUARD,
    UserRole.ESTATE_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Mark All In-App Notifications as Read',
  })
  async markAllAsRead(@CurrentUser() user: CurrentUserPayload) {
    const result = await this.inAppNotificationsService.markAllAsRead(user);
    return new ApiResponseDto(result, 'All notifications marked as read');
  }

  @Patch(':id/read')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.SUPREME_GUARD,
    UserRole.PSC_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.INSPECTOR,
    UserRole.HR_MANAGER,
    UserRole.FINANCE_MANAGER,
    UserRole.SUPER_GUARD,
    UserRole.GUARD,
    UserRole.ESTATE_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiParam({ name: 'id', description: 'Notification ID' })
  @ApiOperation({
    summary: 'Mark Notification as Read',
  })
  async markAsRead(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id') id: string,
  ) {
    const result = await this.inAppNotificationsService.markAsRead(user, id);
    return new ApiResponseDto(result, 'Notification marked as read');
  }
}
