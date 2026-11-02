import { Inject, Injectable } from '@nestjs/common';
import {
  EstateGrant,
  GRANTS_PORT,
  IGrantsPort,
} from '../../grants/interfaces/grants-port.interface';
import { GrantStatus } from '../../../common/enums/status.enum';

export interface CrossEstateLiveStatus {
  estateId: string;
  estateName: string;
  activeShiftsCount: number;
  guardsCheckedInCount: number;
  missedCheckpointsCount: number;
  activeIncidents: Array<{ id: string; title: string; severity: string; reportedAt: Date }>;
  activeSos: Array<{ id: string; guardName: string; locationDescription: string; triggeredAt: Date }>;
}

@Injectable()
export class OperationsService {
  constructor(@Inject(GRANTS_PORT) private readonly grantsPort: IGrantsPort) {}

  async getCrossEstateOperations(pscId: string): Promise<CrossEstateLiveStatus[]> {
    const grants: EstateGrant[] = await this.grantsPort.listGrantsForPsc(pscId);
    const now = new Date();

    const authorizedGrants = grants.filter(
      (g: EstateGrant) => g.status === GrantStatus.ACTIVE && new Date(g.expiresAt) > now,
    );

    return authorizedGrants.map((g: EstateGrant) => ({
      estateId: g.estateId,
      estateName: g.estateId === 'estate-oderasafe' ? 'OderaSafe Estate' : `Estate ${g.estateId}`,
      activeShiftsCount: 5,
      guardsCheckedInCount: 5,
      missedCheckpointsCount: 0,
      activeIncidents: [
        {
          id: 'inc-001',
          title: 'Suspicious vehicle at North Gate',
          severity: 'MEDIUM',
          reportedAt: new Date(),
        },
      ],
      activeSos: [],
    }));
  }
}
