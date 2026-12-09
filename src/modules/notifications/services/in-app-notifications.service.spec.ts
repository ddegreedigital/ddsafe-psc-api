import { ForbiddenException } from '@nestjs/common';
import { CurrentUserPayload } from '../../../common/decorators/current-user.decorator';
import { UserRole } from '../../../common/enums/role.enum';
import { InAppNotificationsService } from './in-app-notifications.service';

describe('InAppNotificationsService - Scoping & Read State', () => {
  let service: InAppNotificationsService;

  const pscAdmin: CurrentUserPayload = {
    id: 'user-psc-001',
    email: 'admin@secureforce.ng',
    principalType: 'PSC_USER',
    pscId: 'psc-secureforce-001',
    roles: [UserRole.PSC_SUPER_ADMIN],
  };

  const estateAdmin: CurrentUserPayload = {
    id: 'user-estate-001',
    email: 'client@oderasafe.ng',
    principalType: 'ESTATE_ADMIN',
    pscId: 'psc-secureforce-001',
    estateId: 'estate-oderasafe',
    roles: [UserRole.ESTATE_ADMIN],
  };

  const otherEstateAdmin: CurrentUserPayload = {
    id: 'user-estate-002',
    email: 'client@other.ng',
    principalType: 'ESTATE_ADMIN',
    pscId: 'psc-secureforce-001',
    estateId: 'estate-other',
    roles: [UserRole.ESTATE_ADMIN],
  };

  beforeEach(() => {
    service = new InAppNotificationsService();
  });

  it('scopes notifications by PSC tenant, estate, and user and supports markAsRead / markAllAsRead', async () => {
    const pscWide = await service.createNotification({
      pscId: 'psc-secureforce-001',
      type: 'CONTRACT_TERMINATION_REQUESTED',
      severity: 'WARNING',
      title: 'Termination Requested',
      message: 'Estate requested review',
    });

    const estateNotif = await service.createNotification({
      pscId: 'psc-secureforce-001',
      estateId: 'estate-oderasafe',
      type: 'INVOICE_ISSUED',
      title: 'Invoice Issued',
      message: 'Invoice INV-001 issued',
    });

    await service.createNotification({
      pscId: 'psc-other',
      type: 'INVOICE_ISSUED',
      title: 'Other Tenant',
      message: 'Should never leak',
    });

    const adminFeed = await service.listForUser(pscAdmin);
    expect(adminFeed.items.map((n) => n.id)).toEqual([pscWide.id]);
    expect(adminFeed.unreadCount).toBe(1);

    const clientFeed = await service.listForUser(estateAdmin);
    expect(clientFeed.items.map((n) => n.id)).toEqual([estateNotif.id]);
    expect(clientFeed.unreadCount).toBe(1);

    const otherClientFeed = await service.listForUser(otherEstateAdmin);
    expect(otherClientFeed.items).toHaveLength(0);

    await expect(
      service.markAsRead(otherEstateAdmin, estateNotif.id),
    ).rejects.toThrow(ForbiddenException);

    const read = await service.markAsRead(estateAdmin, estateNotif.id);
    expect(read.isRead).toBe(true);
    expect(read.readAt).toBeInstanceOf(Date);

    const updatedFeed = await service.listForUser(estateAdmin);
    expect(updatedFeed.unreadCount).toBe(0);

    const markAll = await service.markAllAsRead(pscAdmin);
    expect(markAll.updatedCount).toBe(1);
    expect((await service.listForUser(pscAdmin)).unreadCount).toBe(0);
  });
});
