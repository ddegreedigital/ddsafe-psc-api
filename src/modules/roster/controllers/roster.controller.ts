import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { RosterService } from '../services/roster.service';
import {
  CreateShiftAssignmentDto,
  PublishRosterDto,
  QueryRosterDto,
} from '../dto/create-shift-assignment.dto';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';

@ApiTags('Master Roster')
@ApiBearerAuth()
@Controller('roster')
export class RosterController {
  constructor(private readonly rosterService: RosterService) {}

  @Post('shifts')
  @ApiOperation({
    summary: 'Allocate Guard to Shift (Step 9)',
    description:
      'Assigns an eligible guard to an estate post and shift. Performs strict collision detection to prevent double-booking or overlapping shifts across any estate.',
  })
  @ApiResponse({ status: 201, description: 'Shift assignment created in draft' })
  @ApiResponse({ status: 409, description: 'Double-booking collision detected' })
  @ApiResponse({ status: 400, description: 'Guard is not eligible for deployment' })
  async assignShift(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateShiftAssignmentDto,
  ) {
    const assignment = await this.rosterService.assignGuardToShift(pscId, dto);
    return new ApiResponseDto(assignment, 'Guard allocated to shift successfully');
  }

  @Post('publish')
  @ApiOperation({
    summary: 'Publish Master Roster (Step 9)',
    description:
      'Publishes the schedule for an estate and site over a defined time range, locks coverage, and flags any uncovered posts.',
  })
  async publishRoster(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: PublishRosterDto,
  ) {
    const period = await this.rosterService.publishRoster(pscId, dto);
    return new ApiResponseDto(period, 'Roster published and coverage verified');
  }

  @Get('shifts')
  @ApiOperation({
    summary: 'List Shift Assignments',
    description: 'Retrieves scheduled shift assignments filtered by estate, guard, or date range.',
  })
  async listAssignments(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query() query: QueryRosterDto,
  ) {
    const assignments = await this.rosterService.listAssignments(pscId, query);
    return new ApiResponseDto(assignments, 'Shift assignments fetched successfully');
  }

  @Get('shifts/:id')
  @ApiOperation({ summary: 'Get Shift Assignment Details' })
  async getAssignment(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') assignmentId: string,
  ) {
    const assignment = await this.rosterService.findById(pscId, assignmentId);
    return new ApiResponseDto(assignment, 'Shift assignment details fetched');
  }

  @Delete('shifts/:id')
  @ApiOperation({ summary: 'Cancel Shift Assignment' })
  async deleteAssignment(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') assignmentId: string,
  ) {
    await this.rosterService.deleteAssignment(pscId, assignmentId);
    return new ApiResponseDto(null, 'Shift assignment cancelled');
  }
}
