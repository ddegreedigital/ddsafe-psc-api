import { ContractStatus } from '../../../common/enums/status.enum';

export interface SecurityPostRequirement {
  postName: string;
  headcount: number;
}

export interface ContractSla {
  minAttendanceRatePercent: number; // e.g. 98%
  incidentResponseTimeMinutes: number; // e.g. 5 mins
  patrolCoveragePercent: number; // e.g. 95%
  notes?: string;
}

export interface Contract {
  id: string;
  pscId: string;
  estateId: string;
  contractReference: string;
  startDate: Date;
  endDate: Date;
  requiredGuardHeadcount: number;
  shiftPatterns: string[];
  securityPostRequirements: SecurityPostRequirement[];
  serviceLevelAgreements: ContractSla;
  serviceCategoryIds: string[];
  agreedFee: number;
  currency: string;
  billingMethod: string;
  billingFrequency: string; // 'MONTHLY' | 'QUARTERLY' | 'ANNUAL'
  contractStatus: ContractStatus;
  terminationReason?: string;
  terminatedAt?: Date;
  handoverSummary?: {
    openIncidentsHandedOver: number;
    openCorrectiveActionsHandedOver: number;
    grantRevoked: boolean;
    handedOverAt: Date;
  };
  renewalHistory: Array<{ previousEndDate: Date; renewedAt: Date; renewedBy: string }>;
  createdAt: Date;
  updatedAt: Date;
}
