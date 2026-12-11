import { GrantScope } from '../../../common/enums/scope.enum';
import { GrantStatus } from '../../../common/enums/status.enum';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { PrismaGrantsService } from './prisma-grants.service';

describe('PrismaGrantsService - Caching & Instant Revocation Invalidation', () => {
  it('caches listGrantsForPsc/findActiveGrant DB lookups and immediately invalidates on revokeGrant', async () => {
    const future = new Date(Date.now() + 86_400_000);
    let grantStatus = 'ACTIVE';
    let revokedAt: Date | null = null;

    const findManyMock = jest.fn(async () => [
      {
        id: 'grant-db-1',
        pscId: 'psc-1',
        estateId: 'estate-1',
        contractId: 'contract-1',
        scopes: ['GUARDS', 'PATROL'],
        status: grantStatus,
        expiresAt: future,
        approvedBy: 'admin@estate.ng',
        createdAt: new Date(),
        revokedAt,
      },
    ]);

    const updateMock = jest.fn(async () => {
      grantStatus = 'REVOKED';
      revokedAt = new Date();
      return {
        id: 'grant-db-1',
        pscId: 'psc-1',
        estateId: 'estate-1',
        contractId: 'contract-1',
        scopes: ['GUARDS', 'PATROL'],
        status: grantStatus,
        expiresAt: future,
        approvedBy: 'admin@estate.ng',
        createdAt: new Date(),
        revokedAt,
      };
    });

    const mockPrisma = {
      isDbConnected: true,
      pscEstateGrant: {
        findMany: findManyMock,
        update: updateMock,
      },
    } as unknown as PrismaService;

    const service = new PrismaGrantsService(mockPrisma);

    const g1 = await service.findActiveGrant('psc-1', 'estate-1');
    const g2 = await service.findActiveGrant('psc-1', 'estate-1');
    const g3 = await service.findGrantByEstate('estate-1', 'psc-1');

    expect(g1?.status).toBe(GrantStatus.ACTIVE);
    expect(g1?.scopes).toContain(GrantScope.GUARDS);
    expect(g2?.id).toBe('grant-db-1');
    expect(g3?.id).toBe('grant-db-1');
    // Only 1 DB query for all 3 checks
    expect(findManyMock).toHaveBeenCalledTimes(1);

    // Revoking must immediately invalidate cache so subsequent check sees REVOKED
    await service.revokeGrant('grant-db-1', 'admin@estate.ng', 'Contract ended');
    const afterRevokeActive = await service.findActiveGrant('psc-1', 'estate-1');
    const afterRevokeLatest = await service.findGrantByEstate('estate-1', 'psc-1');

    expect(afterRevokeActive).toBeNull();
    expect(afterRevokeLatest?.status).toBe(GrantStatus.REVOKED);
    expect(findManyMock).toHaveBeenCalledTimes(2);
  });
});
