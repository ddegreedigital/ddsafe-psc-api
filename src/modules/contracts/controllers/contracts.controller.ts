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

  @Get(':id')
  @ApiOperation({ summary: 'Get Contract Details' })
  async getContract(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') contractId: string,
  ) {
    const contract = await this.contractsService.findById(pscId, contractId);
    return new ApiResponseDto(contract, 'Contract details fetched');
  }

  @Patch(':id/renew')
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
