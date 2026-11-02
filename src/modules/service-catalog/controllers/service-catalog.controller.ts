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
  @ApiOperation({ summary: 'Get Service Category Details' })
  async getById(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
  ) {
    const category = await this.serviceCatalogService.findById(pscId, id);
    return new ApiResponseDto(category, 'Service category details fetched');
  }

  @Patch(':id')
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
  @ApiOperation({ summary: 'Deactivate Service Category' })
  async delete(
    @Query('pscId') pscId: string = 'psc-secureforce-001',
    @Param('id') id: string,
  ) {
    await this.serviceCatalogService.delete(pscId, id);
    return new ApiResponseDto(null, 'Service category deactivated');
  }
}
