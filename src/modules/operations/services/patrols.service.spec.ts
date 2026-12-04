import { BadRequestException } from '@nestjs/common';
import { PatrolsService } from './patrols.service';
import { IGrantsPort } from '../../grants/interfaces/grants-port.interface';
import { GrantScope } from '../../../common/enums/scope.enum';
import { GrantStatus } from '../../../common/enums/status.enum';

describe('PatrolsService - GPS Switch & Live Guard Positions', () => {
  let service: PatrolsService;
  const pscId = 'psc-secureforce-001';
  const estateId = 'estate-oderasafe';

  const mockGrantsPort: IGrantsPort = {
    findActiveGrant: jest.fn(),
    findGrantByEstate: jest.fn(),
    listGrantsForPsc: jest.fn().mockResolvedValue([
      {
        id: 'grant-001',
        pscId,
        estateId,
        contractId: 'contract-001',
        scopes: [GrantScope.GUARDS, GrantScope.PATROL, GrantScope.SOS_LOCATION],
        status: GrantStatus.ACTIVE,
        expiresAt: new Date(Date.now() + 86400000),
        approvedBy: 'admin@oderasafe.ng',
        createdAt: new Date(),
      },
    ]),
    createGrant: jest.fn(),
    revokeGrant: jest.fn(),
    extendGrant: jest.fn(),
  };

  beforeEach(() => {
    service = new PatrolsService(mockGrantsPort);
  });

  it('should ingest and return live guard positions when GPS tracking is enabled', async () => {
    await service.recordGuardPosition(pscId, {
      estateId,
      guardId: 'guard-001',
      latitude: 6.5244,
      longitude: 3.3792,
      batteryLevel: 88,
    });

    const feed = await service.getLiveGuardPositions(pscId, estateId);
    expect(feed).toHaveLength(1);
    expect(feed[0].gpsTrackingEnabled).toBe(true);
    expect(feed[0].guards).toHaveLength(1);
    expect(feed[0].guards[0].guardId).toBe('guard-001');
  });

  it('should block position ingestion and clear live feed when GPS switch is disabled', async () => {
    const toggled = await service.toggleGpsSwitch(
      pscId,
      {
        estateId,
        gpsTrackingEnabled: false,
        reason: 'Maintenance pause',
      },
      'ops@secureforce.ng',
    );
    expect(toggled.gpsTrackingEnabled).toBe(false);

    await expect(
      service.recordGuardPosition(pscId, {
        estateId,
        guardId: 'guard-001',
        latitude: 6.5244,
        longitude: 3.3792,
      }),
    ).rejects.toThrow(BadRequestException);

    const feed = await service.getLiveGuardPositions(pscId, estateId);
    expect(feed[0].gpsTrackingEnabled).toBe(false);
    expect(feed[0].guards).toHaveLength(0);
  });
});
