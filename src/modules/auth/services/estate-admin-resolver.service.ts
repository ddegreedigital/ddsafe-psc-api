import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';

export const ESTATE_ADMIN_RESOLVER = 'ESTATE_ADMIN_RESOLVER';

export interface EstateAdminPrincipal {
  id: string;
  email: string;
  estateId: string;
}

export interface IEstateAdminResolver {
  resolveByEmail(email: string): Promise<EstateAdminPrincipal | null>;
}

/**
 * Read-only resolver that looks up Estate Admin principals in the shared Hub `User` table.
 * Never writes to Hub-owned tables.
 */
@Injectable()
export class PrismaEstateAdminResolverService implements IEstateAdminResolver {
  constructor(private readonly prisma: PrismaService) {}

  async resolveByEmail(email: string): Promise<EstateAdminPrincipal | null> {
    if (!this.prisma.isDbConnected) {
      return null;
    }

    const normalized = email.trim().toLowerCase();
    const hubUser = await this.prisma.user.findFirst({
      where: {
        email: { equals: normalized, mode: 'insensitive' },
        role: { in: ['SUPER_ADMIN', 'ADMIN'] },
      },
      select: {
        id: true,
        email: true,
        estateId: true,
      },
    });

    if (!hubUser || !hubUser.estateId) {
      return null;
    }

    return {
      id: hubUser.id,
      email: hubUser.email.toLowerCase(),
      estateId: hubUser.estateId,
    };
  }
}

