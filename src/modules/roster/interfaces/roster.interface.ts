import { AssignmentStatus } from '../../../common/enums/status.enum';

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
