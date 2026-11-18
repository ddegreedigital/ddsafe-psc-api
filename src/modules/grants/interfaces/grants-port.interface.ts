import { GrantScope } from '../../../common/enums/scope.enum';
import { GrantStatus } from '../../../common/enums/status.enum';

export interface EstateGrant {
  id: string;
  pscId: string;
  estateId: string;
  contractId: string;
  scopes: GrantScope[];
  status: GrantStatus;
  expiresAt: Date;
  approvedBy: string;
  createdAt: Date;
  revokedAt?: Date;
}

export const GRANTS_PORT = 'GRANTS_PORT';

export interface IGrantsPort {
  findActiveGrant(pscId: string, estateId: string): Promise<EstateGrant | null>;
  findGrantByEstate(estateId: string, pscId?: string): Promise<EstateGrant | null>;
  listGrantsForPsc(pscId: string): Promise<EstateGrant[]>;
  createGrant(grantData: Omit<EstateGrant, 'id' | 'createdAt' | 'status'>): Promise<EstateGrant>;
  revokeGrant(grantId: string, revokedBy: string, reason?: string): Promise<EstateGrant>;
  extendGrant(grantId: string, newExpiresAt: Date): Promise<EstateGrant>;
}
