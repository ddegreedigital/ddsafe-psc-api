import {
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { ServiceCategory } from '../interfaces/service-category.interface';
import {
  CreateServiceCategoryDto,
  UpdateServiceCategoryDto,
} from '../dto/create-service-category.dto';
import { BillingUnit } from '../../../common/enums/status.enum';

@Injectable()
export class ServiceCatalogService {
  private categories: Map<string, ServiceCategory> = new Map();

  constructor(@Optional() private readonly prisma?: PrismaService) {
    // Seed standard service categories for psc-secureforce-001 in memory
    const defaultPscId = 'psc-secureforce-001';

    const cat1: ServiceCategory = {
      id: 'srv-001',
      pscId: defaultPscId,
      name: 'Standard Perimeter Guard (12hr Shift)',
      code: 'SRV-PERIM-12',
      description: 'Physical static guard for estate perimeters and internal beats',
      billingUnit: BillingUnit.PER_GUARD_PER_MONTH,
      unitPrice: 100000,
      currency: 'NGN',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const cat2: ServiceCategory = {
      id: 'srv-002',
      pscId: defaultPscId,
      name: 'Main Gate Access Control Officer (24/7 Cover)',
      code: 'SRV-GATE-247',
      description: 'Dedicated access control officer managing visitor clearance and vehicle logs',
      billingUnit: BillingUnit.PER_GUARD_PER_MONTH,
      unitPrice: 125000,
      currency: 'NGN',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const cat3: ServiceCategory = {
      id: 'srv-003',
      pscId: defaultPscId,
      name: 'Patrol Response Vehicle & Armed Escort Unit',
      code: 'SRV-PATROL-RES',
      description: 'Mobile motorized patrol unit for rapid emergency dispatch and SOS backup',
      billingUnit: BillingUnit.FIXED_MONTHLY,
      unitPrice: 350000,
      currency: 'NGN',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.categories.set(cat1.id, cat1);
    this.categories.set(cat2.id, cat2);
    this.categories.set(cat3.id, cat3);
  }

  private mapFromDb(db: any): ServiceCategory {
    return {
      id: db.id,
      pscId: db.pscId,
      name: db.name,
      code: `SRV-${db.id.substring(0, 8).toUpperCase()}`,
      description: db.description || undefined,
      billingUnit: (db.unit as BillingUnit) || BillingUnit.PER_GUARD_PER_MONTH,
      unitPrice: Number(db.basePrice) || 0,
      currency: 'NGN',
      isActive: true,
      createdAt: db.createdAt,
      updatedAt: db.updatedAt,
    };
  }

  async create(pscId: string, dto: CreateServiceCategoryDto): Promise<ServiceCategory> {
    if (this.prisma?.isDbConnected) {
      try {
        const existing = await this.prisma.pscServiceCategory.findFirst({
          where: {
            pscId,
            name: { equals: dto.name, mode: 'insensitive' },
          },
        });
        if (existing) {
          throw new ConflictException(`Service category with name '${dto.name}' already exists`);
        }
      } catch (err) {
        if (err instanceof ConflictException) throw err;
      }
    }

    for (const c of this.categories.values()) {
      if (c.pscId === pscId) {
        if (c.code.toUpperCase() === dto.code.toUpperCase()) {
          throw new ConflictException(`Service category with code ${dto.code} already exists`);
        }
        if (c.name.toLowerCase() === dto.name.toLowerCase()) {
          throw new ConflictException(`Service category with name '${dto.name}' already exists`);
        }
      }
    }

    const id = `srv-${Date.now()}`;
    const category: ServiceCategory = {
      id,
      pscId,
      name: dto.name,
      code: dto.code.toUpperCase(),
      description: dto.description,
      billingUnit: dto.billingUnit,
      unitPrice: dto.unitPrice,
      currency: dto.currency || 'NGN',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.categories.set(id, category);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscServiceCategory.create({
          data: {
            id,
            pscId,
            name: category.name,
            description: category.description,
            basePrice: category.unitPrice,
            unit: category.billingUnit,
          },
        });
      } catch {
        // Fallback
      }
    }

    return category;
  }

  async list(pscId: string, includeInactive: boolean = false): Promise<ServiceCategory[]> {
    if (this.prisma?.isDbConnected) {
      try {
        const dbItems = await this.prisma.pscServiceCategory.findMany({
          where: { pscId },
          orderBy: { createdAt: 'asc' },
        });
        if (dbItems.length > 0) {
          return dbItems.map((item) => this.mapFromDb(item));
        }
      } catch {
        // Fallback
      }
    }

    let list = Array.from(this.categories.values()).filter((c) => c.pscId === pscId);
    if (!includeInactive) {
      list = list.filter((c) => c.isActive);
    }
    return list;
  }

  async findById(pscId: string, id: string): Promise<ServiceCategory> {
    if (this.prisma?.isDbConnected) {
      try {
        const item = await this.prisma.pscServiceCategory.findFirst({
          where: { id, pscId },
        });
        if (item) {
          return this.mapFromDb(item);
        }
      } catch {
        // Fallback
      }
    }

    const category = this.categories.get(id);
    if (!category || category.pscId !== pscId) {
      throw new NotFoundException(`Service category with ID ${id} not found in this PSC`);
    }
    return category;
  }

  async update(
    pscId: string,
    id: string,
    dto: UpdateServiceCategoryDto,
  ): Promise<ServiceCategory> {
    const category = await this.findById(pscId, id);

    if (dto.name) category.name = dto.name;
    if (dto.description !== undefined) category.description = dto.description;
    if (dto.billingUnit) category.billingUnit = dto.billingUnit;
    if (dto.unitPrice !== undefined) category.unitPrice = dto.unitPrice;
    if (dto.isActive !== undefined) category.isActive = dto.isActive;

    category.updatedAt = new Date();
    this.categories.set(id, category);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscServiceCategory.update({
          where: { id },
          data: {
            name: category.name,
            description: category.description,
            basePrice: category.unitPrice,
            unit: category.billingUnit,
          },
        });
      } catch {
        // Fallback
      }
    }

    return category;
  }

  async delete(pscId: string, id: string): Promise<void> {
    const category = await this.findById(pscId, id);
    category.isActive = false;
    category.updatedAt = new Date();
    this.categories.set(id, category);

    if (this.prisma?.isDbConnected) {
      try {
        await this.prisma.pscServiceCategory.delete({
          where: { id },
        });
      } catch {
        // Fallback
      }
    }
  }
}
