import { AssignmentStatus } from '../../../common/enums/status.enum';

export interface ShiftPatrolScan {
  id: string;
  checkpointId: string;
  qrOrNfcCode: string;
  locationDescription?: string;
  scannedAt: Date;
}

export interface ShiftAssignment {
  id: string;
  pscId: string;
  estateId: string;
  siteId: string;
  contractId: string;
  postId: string;
  postName: string;
  guardId: string;
  guardName: string;
  shiftStartTime: Date;
  shiftEndTime: Date;
  assignmentStatus: AssignmentStatus;
  isPublished: boolean;
  checkInAt?: Date;
  checkOutAt?: Date;
  handoverNotes?: string;
  patrolScans?: ShiftPatrolScan[];
  replacementForShiftId?: string;
  replacementReason?: string;
  notes?: string;
  createdBy: string;
  modifiedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface MasterRosterPeriod {
  estateId: string;
  siteId: string;
  startDate: Date;
  endDate: Date;
  totalRequiredPosts: number;
  totalScheduledAssignments: number;
  uncoveredShiftsCount: number;
  isPublished: boolean;
  assignments: ShiftAssignment[];
}
