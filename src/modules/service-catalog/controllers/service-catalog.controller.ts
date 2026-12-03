import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole } from '../../../common/enums/role.enum';
import { ServiceCatalogService } from '../services/service-catalog.service';
import {
  CreateServiceCategoryDto,
  UpdateServiceCategoryDto,
} from '../dto/create-service-category.dto';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';

@ApiTags('Service Catalog')
@ApiBearerAuth()
@Controller('services')
export class ServiceCatalogController {
  constructor(private readonly serviceCatalogService: ServiceCatalogService) {}

  @Post()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Create Service Category with Price (Step 5, line 163)',
    description:
      'Creates a new service category (e.g., Gate Guard, Perimeter Patrol, Armed Escort) and attaches a unit price that drives estate contract fees.',
  })
  @ApiResponse({ status: 201, description: 'Service category created successfully' })
  async create(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Body() dto: CreateServiceCategoryDto,
  ) {
    const category = await this.serviceCatalogService.create(pscId, dto);
    return new ApiResponseDto(category, 'Service category created successfully');
  }

  @Get()
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'List Service Categories & Pricing',
    description: 'Retrieves all service categories configured by the PSC with their billing units and rates.',
  })
  @ApiQuery({ name: 'includeInactive', required: false, type: Boolean })
  async list(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Query('includeInactive') includeInactive?: boolean,
  ) {
    const categories = await this.serviceCatalogService.list(pscId, includeInactive);
    return new ApiResponseDto(categories, 'Service categories fetched successfully');
  }

  @Get(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.SUPREME_GUARD,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Get Service Category Details' })
  async getById(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
  ) {
    const category = await this.serviceCatalogService.findById(pscId, id);
    return new ApiResponseDto(category, 'Service category details fetched');
  }

  @Patch(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({
    summary: 'Update Service Category / Price',
    description: 'Updates service details, pricing, billing unit, or active status.',
  })
  async update(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
    @Body() dto: UpdateServiceCategoryDto,
  ) {
    const updated = await this.serviceCatalogService.update(pscId, id, dto);
    return new ApiResponseDto(updated, 'Service category updated successfully');
  }

  @Delete(':id')
  @Roles(
    UserRole.PSC_SUPER_ADMIN,
    UserRole.PSC_ADMIN,
    UserRole.PSC_BILLING_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.D_DEGREE_INTERNAL_ADMIN,
  )
  @ApiOperation({ summary: 'Deactivate Service Category' })
  async delete(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
  ) {
    await this.serviceCatalogService.delete(pscId, id);
    return new ApiResponseDto(null, 'Service category deactivated');
  }
}
