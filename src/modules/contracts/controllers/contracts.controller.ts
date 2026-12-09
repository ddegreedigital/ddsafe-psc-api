import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../../common/decorators/current-user.decorator';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../../common/enums/role.enum';
import { ContractsService } from '../services/contracts.service';
import {
  CreateContractDto,
  RenewContractDto,
  RequestContractTerminationDto,
  ReviewTerminationRequestDto,
  TerminateContractDto,
} from '../dto/create-contract.dto';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';

@ApiTags('Contracts & Billing')
@ApiBearerAuth()
@Controller('contracts')
export class ContractsController {
  constructor(private readonly contractsService: ContractsService) {}

  @Post()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Create Estate Security Contract (Step 5)',
    description:
      'Records the PSC service agreement with an estate (headcount, posts, SLAs, shift patterns, agreed fees). NOTE: Creating a contract does NOT grant access to estate data.',
  })
  @ApiResponse({ status: 201, description: 'Contract created in PENDING_AUTHORIZATION status' })
  async createContract(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateContractDto,
  ) {
    const contract = await this.contractsService.createContract(pscId, dto);
    return new ApiResponseDto(
      contract,
      'Estate contract created successfully. Awaiting site onboarding and Estate Admin access grant.',
    );
  }

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.HR_MANAGER,
    UserRole.INSPECTOR,
    UserRole.SUPREME_GUARD,
    UserRole.ESTATE_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'List Contracts',
    description: 'Retrieves all contracts for the PSC, optionally filtered by estate ID.',
  })
  @ApiQuery({ name: 'estateId', required: false })
  async listContracts(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('estateId') estateId?: string,
  ) {
    const contracts = await this.contractsService.listContracts(pscId, estateId);
    return new ApiResponseDto(contracts, 'Contracts fetched successfully');
  }

  @Get('expiring')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.HR_MANAGER,
    UserRole.INSPECTOR,
    UserRole.SUPREME_GUARD,
    UserRole.ESTATE_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'List Contracts Approaching Expiry (Step 17)',
    description: 'Identifies active contracts expiring within the requested window (default 30 days).',
  })
  @ApiQuery({ name: 'withinDays', required: false, type: Number })
  async listExpiringContracts(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('withinDays') withinDays?: number,
  ) {
    const contracts = await this.contractsService.listExpiringContracts(
      pscId,
      withinDays ? Number(withinDays) : 30,
    );
    return new ApiResponseDto(contracts, 'Expiring contracts fetched successfully');
  }

  @Get(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.HR_MANAGER,
    UserRole.INSPECTOR,
    UserRole.SUPREME_GUARD,
    UserRole.ESTATE_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get Contract Details' })
  async getContract(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') contractId: string,
  ) {
    const contract = await this.contractsService.findById(pscId, contractId);
    return new ApiResponseDto(contract, 'Contract details fetched');
  }

  @Patch(':id/renew')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.ESTATE_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Renew Contract (Step 17)',
    description: 'Extends contract expiration date and updates agreed terms upon mutual agreement.',
  })
  async renewContract(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') contractId: string,
    @Body() dto: RenewContractDto,
  ) {
    const contract = await this.contractsService.renewContract(pscId, contractId, dto);
    return new ApiResponseDto(contract, 'Contract renewed successfully');
  }

  @Patch(':id/terminate')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Terminate Contract (Step 17)',
    description:
      'Terminates contract and immediately revokes the estate access grant, blocking PSC operational data access while preserving historical logs. Restricted to PSC admins.',
  })
  async terminateContract(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') contractId: string,
    @Body() dto: TerminateContractDto,
  ) {
    const resolvedPscId = user?.pscId || pscId;
    const contract = await this.contractsService.terminateContract(
      resolvedPscId,
      contractId,
      dto,
    );
    return new ApiResponseDto(
      contract,
      'Contract terminated. Operational access grant revoked immediately.',
    );
  }

  @Post(':id/request-termination')
  @Roles(UserRole.ESTATE_ADMIN)
  @ApiOperation({
    summary: 'Request Contract Termination (Client Estate Admin)',
    description:
      'Submits a client termination request for the estate contract and notifies PSC administrators without immediately terminating the contract.',
  })
  async requestTermination(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id') contractId: string,
    @Body() dto: RequestContractTerminationDto,
  ) {
    if (!user?.pscId || !user?.estateId) {
      throw new ForbiddenException(
        'Access denied: Estate Admin scope (pscId and estateId) is required',
      );
    }
    const request = await this.contractsService.requestTermination(
      user.pscId,
      user.estateId,
      contractId,
      user,
      dto,
    );
    return new ApiResponseDto(
      request,
      'Contract termination request submitted to PSC administrators.',
    );
  }

  @Get(':id/termination-requests')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.ESTATE_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'List Contract Termination Requests',
  })
  async listTerminationRequests(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') contractId: string,
  ) {
    const resolvedPscId = user?.pscId || pscId;
    const isEstateAdmin =
      user?.principalType === 'ESTATE_ADMIN' ||
      user?.roles?.includes(UserRole.ESTATE_ADMIN);
    const requests = await this.contractsService.listTerminationRequests(
      resolvedPscId,
      contractId,
      isEstateAdmin ? user?.estateId : undefined,
    );
    return new ApiResponseDto(
      requests,
      'Contract termination requests fetched successfully',
    );
  }

  @Patch(':id/termination-requests/:requestId')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Review Contract Termination Request (Approve or Reject)',
    description:
      'Allows PSC administrators to approve or reject a client termination request. Approving automatically terminates the contract and revokes estate access grants.',
  })
  async reviewTerminationRequest(
    @CurrentUser() user: CurrentUserPayload,
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') contractId: string,
    @Param('requestId') requestId: string,
    @Body() dto: ReviewTerminationRequestDto,
  ) {
    const resolvedPscId = user?.pscId || pscId;
    const result = await this.contractsService.reviewTerminationRequest(
      resolvedPscId,
      contractId,
      requestId,
      user,
      dto,
    );
    return new ApiResponseDto(
      result,
      dto.status === 'APPROVED'
        ? 'Contract termination request approved and contract terminated.'
        : 'Contract termination request rejected.',
    );
  }
}
