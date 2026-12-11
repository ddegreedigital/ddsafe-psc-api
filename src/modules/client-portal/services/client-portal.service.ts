import { ForbiddenException, Injectable } from '@nestjs/common';
import { CurrentUserPayload } from '../../../common/decorators/current-user.decorator';
import { BillingService } from '../../billing/services/billing.service';
import { ContractsService } from '../../contracts/services/contracts.service';
import { IncidentsService } from '../../incidents/services/incidents.service';
import { RosterService } from '../../roster/services/roster.service';
import { WorkforceService } from '../../workforce/services/workforce.service';

export interface ClientSafeGuardDto {
  id: string;
  firstName: string;
  lastName: string;
  employeeReferenceNumber: string;
  phone: string;
  employmentStatus: string;
  isEligibleForDeployment: boolean;
  licenceNumber?: string;
  licenceExpiryDate?: Date;
  assignedPost?: string;
  shiftPattern?: string;
}

@Injectable()
export class ClientPortalService {
  constructor(
    private readonly rosterService: RosterService,
    private readonly workforceService: WorkforceService,
    private readonly incidentsService: IncidentsService,
    private readonly billingService: BillingService,
    private readonly contractsService: ContractsService,
  ) {}

  private assertEstateAdminScope(user: CurrentUserPayload): {
    pscId: string;
    estateId: string;
  } {
    if (!user?.pscId || !user?.estateId) {
      throw new ForbiddenException(
        'Access denied: Authenticated ESTATE_ADMIN must have both pscId and estateId scope',
      );
    }
    return { pscId: user.pscId, estateId: user.estateId };
  }

  async listShifts(
    user: CurrentUserPayload,
    query: { startDate?: string; endDate?: string; guardId?: string } = {},
  ) {
    const { pscId, estateId } = this.assertEstateAdminScope(user);
    return this.rosterService.listAssignments(pscId, {
      startDate: query.startDate,
      endDate: query.endDate,
      guardId: query.guardId,
      estateId,
    });
  }

  async listGuards(user: CurrentUserPayload): Promise<ClientSafeGuardDto[]> {
    const { pscId, estateId } = this.assertEstateAdminScope(user);
    const shifts = await this.rosterService.listAssignments(pscId, { estateId });

    const shiftByGuardId = new Map<
      string,
      { postName?: string; shiftStartTime?: Date; shiftEndTime?: Date }
    >();
    for (const shift of shifts) {
      if (!shift.guardId) continue;
      shiftByGuardId.set(shift.guardId, {
        postName: shift.postName,
        shiftStartTime: shift.shiftStartTime,
        shiftEndTime: shift.shiftEndTime,
      });
    }

    if (shiftByGuardId.size === 0) {
      return [];
    }

    const guardIds = Array.from(shiftByGuardId.keys());
    const guards =
      typeof this.workforceService.findByIds === 'function'
        ? await this.workforceService.findByIds(pscId, guardIds)
        : (await this.workforceService.listGuards(pscId, { limit: 500 })).guards;

    return guards
      .filter((g) => shiftByGuardId.has(g.id))
      .map((g) => {
        const shiftInfo = shiftByGuardId.get(g.id);
        const shiftPattern =
          shiftInfo?.shiftStartTime && shiftInfo?.shiftEndTime
            ? `${new Date(shiftInfo.shiftStartTime).toISOString().slice(11, 16)}-${new Date(shiftInfo.shiftEndTime).toISOString().slice(11, 16)}`
            : undefined;
        return {
          id: g.id,
          firstName: g.firstName,
          lastName: g.lastName,
          employeeReferenceNumber: g.employeeReferenceNumber,
          phone: g.phone,
          employmentStatus: g.employmentStatus,
          isEligibleForDeployment: g.isEligibleForDeployment,
          licenceNumber: g.licence?.licenceNumber,
          licenceExpiryDate: g.licence?.expiryDate,
          assignedPost: shiftInfo?.postName,
          shiftPattern,
        };
      });
  }

  async listIncidents(
    user: CurrentUserPayload,
    query: { isSos?: boolean } = {},
  ) {
    const { pscId, estateId } = this.assertEstateAdminScope(user);
    return this.incidentsService.listIncidents(pscId, estateId, query.isSos);
  }

  async listInvoices(user: CurrentUserPayload) {
    const { pscId, estateId } = this.assertEstateAdminScope(user);
    return this.billingService.listInvoices(pscId, estateId);
  }

  async listContracts(user: CurrentUserPayload) {
    const { pscId, estateId } = this.assertEstateAdminScope(user);
    return this.contractsService.listContracts(pscId, estateId);
  }
}
