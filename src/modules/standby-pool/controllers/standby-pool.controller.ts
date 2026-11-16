import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../../common/enums/role.enum';
import { StandbyPoolService } from '../services/standby-pool.service';
import {
  QueryStandbyPoolDto,
  DispatchReplacementDto,
} from '../dto/standby-pool.dto';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';

@ApiTags('Standby Pool')
@ApiBearerAuth()
@Roles(
  UserRole.PSC_SUPER_ADMIN,
  UserRole.PSC_ADMIN,
  UserRole.SUPREME_GUARD,
  UserRole.D_DEGREE_INTERNAL_ADMIN,
)
@Controller('standby-pool')
export class StandbyPoolController {
  constructor(private readonly standbyPoolService: StandbyPoolService) {}

  @Get()
  @ApiOperation({
    summary: 'Get Available Standby Guards (Step 13)',
    description:
      'Supreme Guard console endpoint. Searches and returns all active, vetted guards who are free of overlapping shift assignments during the requested time window.',
  })
  async getStandbyGuards(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query() query: QueryStandbyPoolDto,
  ) {
    const guards = await this.standbyPoolService.getStandbyGuards(pscId, query);
    return new ApiResponseDto(guards, 'Available standby guards fetched', {
      count: guards.length,
    });
  }

  @Post('dispatch-replacement')
  @ApiOperation({
    summary: 'Rapid Replacement Dispatch (Step 13)',
    description:
      'Instantly allocates a standby guard to replace an uncovered or no-show shift. Marks the previous assignment as REPLACED, preserves the complete replacement audit trail, and publishes updated coverage.',
  })
  @ApiResponse({ status: 201, description: 'Replacement dispatched and shift re-assigned' })
  async dispatchReplacement(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: DispatchReplacementDto,
  ) {
    const result = await this.standbyPoolService.dispatchReplacement(pscId, dto);
    return new ApiResponseDto(
      result,
      'Standby guard successfully dispatched. Original assignment preserved as REPLACED.',
    );
  }
}
