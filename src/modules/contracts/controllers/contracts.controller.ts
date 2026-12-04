import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../../common/enums/role.enum';
import { ContractsService } from '../services/contracts.service';
import {
  CreateContractDto,
  RenewContractDto,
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
    UserRole.FINANCE_MANAGER,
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
    UserRole.FINANCE_MANAGER,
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
    UserRole.FINANCE_MANAGER,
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
    UserRole.ESTATE_ADMIN,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Terminate Contract (Step 17)',
    description:
      'Terminates contract and immediately revokes the estate access grant, blocking PSC operational data access while preserving historical logs.',
  })
  async terminateContract(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') contractId: string,
    @Body() dto: TerminateContractDto,
  ) {
    const contract = await this.contractsService.terminateContract(pscId, contractId, dto);
    return new ApiResponseDto(
      contract,
      'Contract terminated. Operational access grant revoked immediately.',
    );
  }
}
