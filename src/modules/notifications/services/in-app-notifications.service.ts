import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import * as crypto from 'crypto';
import {
  CurrentUserPayload,
  isScopedGuard,
} from '../../../common/decorators/current-user.decorator';
import { UserRole } from '../../../common/enums/role.enum';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { QueryNotificationsDto } from '../dto/notification.dto';
import {
  ContractTerminationRequestedEvent,
  InvoiceIssuedEvent,
  InvoicePaidEvent,
  NotificationEvents,
} from '../events/notification-events';

export type NotificationSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

export interface InAppNotificationRecord {
  id: string;
  pscId: string;
  userId?: string | null;
  estateId?: string | null;
  type: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  metadata?: Record<string, any> | null;
  isRead: boolean;
  readAt?: Date | null;
  createdAt: Date;
}

export interface CreateInAppNotificationInput {
  pscId: string;
  userId?: string | null;
  estateId?: string | null;
  type: string;
  severity?: NotificationSeverity;
  title: string;
  message: string;
  metadata?: Record<string, any> | null;
}

@Injectable()
export class InAppNotificationsService {
  private readonly memoryNotifications: Map<string, InAppNotificationRecord> =
    new Map();

  constructor(@Optional() private readonly prisma?: PrismaService) {}

  private isDbReady(): boolean {
    return Boolean(this.prisma?.isDbConnected);
  }

  private mapFromDb(row: any): InAppNotificationRecord {
    return {
      id: row.id,
      pscId: row.pscId,
      userId: row.userId ?? null,
      estateId: row.estateId ?? null,
      type: row.type,
      severity: (row.severity as NotificationSeverity) || 'INFO',
      title: row.title,
      message: row.message,
      metadata: (row.metadata as Record<string, any>) ?? null,
      isRead: Boolean(row.isRead),
      readAt: row.readAt ?? null,
      createdAt: row.createdAt,
    };
  }

  private isEstateAdminUser(user: CurrentUserPayload): boolean {
    return (
      user.principalType === 'ESTATE_ADMIN' ||
      user.roles.includes(UserRole.ESTATE_ADMIN)
    );
  }

  private isVisibleToUser(
    record: InAppNotificationRecord,
    user: CurrentUserPayload,
  ): boolean {
    if (!user?.pscId || record.pscId !== user.pscId) {
      return false;
    }
    if (record.userId === user.id) {
      return true;
    }
    if (record.userId != null) {
      return false;
    }
    if (this.isEstateAdminUser(user)) {
      return Boolean(user.estateId && record.estateId === user.estateId);
    }
    if (isScopedGuard(user)) {
      return false;
    }
    return record.estateId == null;
  }

  private buildVisibilityWhere(user: CurrentUserPayload): Record<string, any> {
    if (this.isEstateAdminUser(user)) {
      return {
        pscId: user.pscId,
        OR: [
          { userId: user.id },
          ...(user.estateId
            ? [{ userId: null, estateId: user.estateId }]
            : []),
        ],
      };
    }

    if (isScopedGuard(user)) {
      return {
        pscId: user.pscId,
        userId: user.id,
      };
    }

    return {
      pscId: user.pscId,
      OR: [{ userId: user.id }, { userId: null, estateId: null }],
    };
  }

  async createNotification(
    input: CreateInAppNotificationInput,
  ): Promise<InAppNotificationRecord> {
    const id = `notif-${crypto.randomUUID()}`;
    const severity: NotificationSeverity = input.severity || 'INFO';

    if (this.isDbReady()) {
      const created = await this.prisma!.pscNotification.create({
        data: {
          id,
          pscId: input.pscId,
          userId: input.userId ?? null,
          estateId: input.estateId ?? null,
          type: input.type,
          severity,
          title: input.title,
          message: input.message,
          metadata: (input.metadata ?? undefined) as any,
          isRead: false,
        },
      });
      return this.mapFromDb(created);
    }

    const record: InAppNotificationRecord = {
      id,
      pscId: input.pscId,
      userId: input.userId ?? null,
      estateId: input.estateId ?? null,
      type: input.type,
      severity,
      title: input.title,
      message: input.message,
      metadata: input.metadata ?? null,
      isRead: false,
      readAt: null,
      createdAt: new Date(),
    };
    this.memoryNotifications.set(id, record);
    return record;
  }

  async listForUser(
    user: CurrentUserPayload,
    query: QueryNotificationsDto = {},
  ): Promise<{
    items: InAppNotificationRecord[];
    unreadCount: number;
    total: number;
    page: number;
    limit: number;
  }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;

    if (!user?.pscId) {
      return { items: [], unreadCount: 0, total: 0, page, limit };
    }

    if (this.isDbReady()) {
      const baseWhere = this.buildVisibilityWhere(user);
      const filteredWhere: Record<string, any> = {
        ...baseWhere,
        ...(query.unreadOnly ? { isRead: false } : {}),
        ...(query.type ? { type: query.type } : {}),
      };

      const [rows, total, unreadCount] = await Promise.all([
        this.prisma!.pscNotification.findMany({
          where: filteredWhere,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma!.pscNotification.count({ where: filteredWhere }),
        this.prisma!.pscNotification.count({
          where: { ...baseWhere, isRead: false },
        }),
      ]);

      return {
        items: rows.map((r) => this.mapFromDb(r)),
        unreadCount,
        total,
        page,
        limit,
      };
    }

    const visible = Array.from(this.memoryNotifications.values())
      .filter((n) => this.isVisibleToUser(n, user))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const unreadCount = visible.filter((n) => !n.isRead).length;
    const filtered = visible.filter((n) => {
      if (query.unreadOnly && n.isRead) return false;
      if (query.type && n.type !== query.type) return false;
      return true;
    });

    const start = (page - 1) * limit;
    return {
      items: filtered.slice(start, start + limit),
      unreadCount,
      total: filtered.length,
      page,
      limit,
    };
  }

  async markAsRead(
    user: CurrentUserPayload,
    id: string,
  ): Promise<InAppNotificationRecord> {
    if (!user?.pscId) {
      throw new ForbiddenException(
        'Authenticated user does not belong to a PSC tenant',
      );
    }

    if (this.isDbReady()) {
      const existing = await this.prisma!.pscNotification.findUnique({
        where: { id },
      });
      if (!existing) {
        throw new NotFoundException(`Notification ${id} not found`);
      }
      const mapped = this.mapFromDb(existing);
      if (!this.isVisibleToUser(mapped, user)) {
        throw new ForbiddenException(
          'You do not have permission to update this notification',
        );
      }
      if (mapped.isRead) {
        return mapped;
      }
      const updated = await this.prisma!.pscNotification.update({
        where: { id },
        data: { isRead: true, readAt: new Date() },
      });
      return this.mapFromDb(updated);
    }

    const record = this.memoryNotifications.get(id);
    if (!record) {
      throw new NotFoundException(`Notification ${id} not found`);
    }
    if (!this.isVisibleToUser(record, user)) {
      throw new ForbiddenException(
        'You do not have permission to update this notification',
      );
    }
    if (!record.isRead) {
      record.isRead = true;
      record.readAt = new Date();
      this.memoryNotifications.set(id, record);
    }
    return record;
  }

  async markAllAsRead(
    user: CurrentUserPayload,
  ): Promise<{ updatedCount: number }> {
    if (!user?.pscId) {
      return { updatedCount: 0 };
    }

    const now = new Date();
    if (this.isDbReady()) {
      const result = await this.prisma!.pscNotification.updateMany({
        where: {
          ...this.buildVisibilityWhere(user),
          isRead: false,
        },
        data: { isRead: true, readAt: now },
      });
      return { updatedCount: result.count };
    }

    let updatedCount = 0;
    for (const [id, record] of this.memoryNotifications.entries()) {
      if (this.isVisibleToUser(record, user) && !record.isRead) {
        record.isRead = true;
        record.readAt = now;
        this.memoryNotifications.set(id, record);
        updatedCount += 1;
      }
    }
    return { updatedCount };
  }

  @OnEvent(NotificationEvents.CONTRACT_TERMINATION_REQUESTED, { async: true })
  async handleContractTerminationRequested(
    event: ContractTerminationRequestedEvent,
  ): Promise<void> {
    await this.createNotification({
      pscId: event.pscId,
      userId: null,
      estateId: null,
      type: 'CONTRACT_TERMINATION_REQUESTED',
      severity: 'WARNING',
      title: `Contract Termination Requested (${event.contractReference})`,
      message: `Client admin ${event.requestedByEmail} requested termination for estate ${event.estateId}: ${event.reason}`,
      metadata: {
        requestId: event.requestId,
        contractId: event.contractId,
        contractReference: event.contractReference,
        estateId: event.estateId,
        preferredEndDate: event.preferredEndDate ?? null,
      },
    });
  }

  @OnEvent(NotificationEvents.INVOICE_ISSUED, { async: true })
  async handleInvoiceIssued(event: InvoiceIssuedEvent): Promise<void> {
    await this.createNotification({
      pscId: event.pscId,
      userId: null,
      estateId: event.estateId,
      type: 'INVOICE_ISSUED',
      severity: 'INFO',
      title: `New Invoice ${event.invoiceNumber}`,
      message: `Invoice ${event.invoiceNumber} (${event.currency} ${event.totalAmount}) has been issued.`,
      metadata: {
        invoiceId: event.invoiceId,
        invoiceNumber: event.invoiceNumber,
        estateId: event.estateId,
      },
    });
  }

  @OnEvent(NotificationEvents.INVOICE_PAID, { async: true })
  async handleInvoicePaid(event: InvoicePaidEvent): Promise<void> {
    await this.createNotification({
      pscId: event.pscId,
      userId: null,
      estateId: null,
      type: 'INVOICE_PAID',
      severity: 'INFO',
      title: `Invoice ${event.invoiceNumber} Paid`,
      message: `Payment of ${event.currency} ${event.amountPaid} received for estate ${event.estateName || event.estateId}.`,
      metadata: {
        invoiceId: event.invoiceId,
        invoiceNumber: event.invoiceNumber,
        estateId: event.estateId,
        paymentReference: event.paymentReference,
      },
    });
  }
}
