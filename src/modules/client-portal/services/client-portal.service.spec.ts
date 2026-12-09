import { ForbiddenException } from '@nestjs/common';
import { CurrentUserPayload } from '../../../common/decorators/current-user.decorator';
import { UserRole } from '../../../common/enums/role.enum';
import { EmploymentStatus } from '../../../common/enums/status.enum';
import { ClientPortalService } from './client-portal.service';

describe('ClientPortalService - Scoped Read-Only Access & NDPA Projection', () => {
  let service: ClientPortalService;
  let mockRosterService: any;
  let mockWorkforceService: any;
  let mockIncidentsService: any;
  let mockBillingService: any;
  let mockContractsService: any;

  const estateAdminUser: CurrentUserPayload = {
    id: 'user-estate-001',
    email: 'admin@oderasafe.ng',
    principalType: 'ESTATE_ADMIN',
    pscId: 'psc-secureforce-001',
    estateId: 'estate-oderasafe',
    roles: [UserRole.ESTATE_ADMIN],
  };

  beforeEach(() => {
    mockRosterService = {
      listAssignments: jest.fn().mockResolvedValue([
        {
          id: 'shift-001',
          pscId: 'psc-secureforce-001',
          estateId: 'estate-oderasafe',
          guardId: 'guard-001',
          postName: 'Main Gate',
          shiftStartTime: new Date('2026-12-09T06:00:00.000Z'),
          shiftEndTime: new Date('2026-12-09T18:00:00.000Z'),
        },
      ]),
    };

    mockWorkforceService = {
      listGuards: jest.fn().mockResolvedValue({
        guards: [
          {
            id: 'guard-001',
            pscId: 'psc-secureforce-001',
            firstName: 'Emeka',
            lastName: 'Okafor',
            employeeReferenceNumber: 'EMP-001',
            phone: '+2348000000001',
            email: 'emeka.private@example.com',
            address: 'Secret Home Address',
            employmentStatus: EmploymentStatus.ACTIVE,
            isEligibleForDeployment: true,
            licence: {
              licenceNumber: 'NSCDC-123',
              expiryDate: new Date('2027-01-01'),
            },
            guarantor: { fullName: 'Secret Guarantor' },
            basicSalary: 120000,
            bankName: 'GTBank',
            accountNumber: '0123456789',
            rsaPin: 'PEN123456',
            taxId: 'TIN999',
          },
          {
            id: 'guard-other-estate',
            pscId: 'psc-secureforce-001',
            firstName: 'Other',
            lastName: 'Guard',
            employeeReferenceNumber: 'EMP-999',
            phone: '+2348000000999',
            employmentStatus: EmploymentStatus.ACTIVE,
            isEligibleForDeployment: true,
          },
        ],
        total: 2,
        page: 1,
        limit: 500,
      }),
    };

    mockIncidentsService = {
      listIncidents: jest.fn().mockResolvedValue([{ id: 'inc-1', estateId: 'estate-oderasafe' }]),
    };
    mockBillingService = {
      listInvoices: jest.fn().mockResolvedValue([{ id: 'inv-1', estateId: 'estate-oderasafe' }]),
    };
    mockContractsService = {
      listContracts: jest.fn().mockResolvedValue([{ id: 'cnt-1', estateId: 'estate-oderasafe' }]),
    };

    service = new ClientPortalService(
      mockRosterService,
      mockWorkforceService,
      mockIncidentsService,
      mockBillingService,
      mockContractsService,
    );
  });

  it('rejects requests when ESTATE_ADMIN lacks estateId scope', async () => {
    const unscopedUser: CurrentUserPayload = {
      ...estateAdminUser,
      estateId: undefined,
    };
    await expect(service.listShifts(unscopedUser)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('forces estateId from JWT on shifts, incidents, invoices, and contracts', async () => {
    await service.listShifts(estateAdminUser, { guardId: 'guard-001' });
    expect(mockRosterService.listAssignments).toHaveBeenCalledWith(
      'psc-secureforce-001',
      expect.objectContaining({
        estateId: 'estate-oderasafe',
        guardId: 'guard-001',
      }),
    );

    await service.listIncidents(estateAdminUser, { isSos: false });
    expect(mockIncidentsService.listIncidents).toHaveBeenCalledWith(
      'psc-secureforce-001',
      'estate-oderasafe',
      false,
    );

    await service.listInvoices(estateAdminUser);
    expect(mockBillingService.listInvoices).toHaveBeenCalledWith(
      'psc-secureforce-001',
      'estate-oderasafe',
    );

    await service.listContracts(estateAdminUser);
    expect(mockContractsService.listContracts).toHaveBeenCalledWith(
      'psc-secureforce-001',
      'estate-oderasafe',
    );
  });

  it('returns only estate-assigned guards with NDPA-sensitive fields stripped', async () => {
    const guards = await service.listGuards(estateAdminUser);
    expect(guards).toHaveLength(1);
    expect(guards[0]).toEqual(
      expect.objectContaining({
        id: 'guard-001',
        firstName: 'Emeka',
        lastName: 'Okafor',
        assignedPost: 'Main Gate',
        shiftPattern: '06:00-18:00',
      }),
    );
    expect((guards[0] as any).basicSalary).toBeUndefined();
    expect((guards[0] as any).accountNumber).toBeUndefined();
    expect((guards[0] as any).guarantor).toBeUndefined();
    expect((guards[0] as any).address).toBeUndefined();
    expect((guards[0] as any).email).toBeUndefined();
    expect((guards[0] as any).rsaPin).toBeUndefined();
    expect((guards[0] as any).taxId).toBeUndefined();
  });
});
