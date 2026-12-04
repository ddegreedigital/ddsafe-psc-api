import {
  EmploymentStatus,
  EquipmentStatus,
  VettingStatus,
} from '../../../common/enums/status.enum';

export interface Guarantor {
  fullName: string;
  phone: string;
  email?: string;
  address: string;
  relationship: string;
}

export interface SecurityLicence {
  licenceNumber: string;
  issuingAuthority: string;
  issueDate: Date;
  expiryDate: Date;
  documentUrl?: string;
}

export interface TrainingRecord {
  id: string;
  courseTitle: string;
  institution: string;
  certificationDate: Date;
  expiryDate?: Date;
  certificateUrl?: string;
}

export interface EquipmentRecord {
  id: string;
  itemName: string;
  serialNumber: string;
  dateIssued: Date;
  dateReturned?: Date;
  status: EquipmentStatus;
  notes?: string;
}

export interface DeploymentHistory {
  id: string;
  estateId: string;
  estateName: string;
  siteName: string;
  postName: string;
  startDate: Date;
  endDate?: Date;
  notes?: string;
}

export interface ScorecardRecord {
  id: string;
  reviewPeriod: string;
  rating: number; // 1 to 5
  attendanceScorePercent: number;
  incidentHandlingScorePercent: number;
  comments?: string;
  reviewerName: string;
  createdAt: Date;
}

export interface PayrollDetails {
  basicSalary: number;
  allowances?: number;
  housingAllowance?: number;
  transportAllowance?: number;
  otherAllowances?: number;
  bankName: string;
  bankCode?: string;
  accountNumber: string;
  accountName: string;
  pfaName?: string;
  rsaPin?: string;
  taxId?: string;
}

export interface GuardProfile {
  id: string;
  pscId: string;
  firstName: string;
  lastName: string;
  employeeReferenceNumber: string;
  phone: string;
  email?: string;
  address: string;
  employmentStatus: EmploymentStatus;
  vettingStatus: VettingStatus;
  guarantor: Guarantor;
  licence: SecurityLicence;
  trainings: TrainingRecord[];
  equipment: EquipmentRecord[];
  deploymentHistory: DeploymentHistory[];
  scorecards: ScorecardRecord[];
  payroll?: PayrollDetails;
  isEligibleForDeployment: boolean;
  ineligibilityReasons: string[];
  rejectionReason?: string;
  reviewedAt?: Date;
  reviewedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}
