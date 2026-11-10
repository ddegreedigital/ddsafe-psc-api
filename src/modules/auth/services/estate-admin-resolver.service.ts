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
 * Read-only resolver that looks up Estate Admin principals in the shared Hub `User`
 * and `AuthIdentity` tables (`role IN ('SUPER_ADMIN', 'ADMIN')`).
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
        role: { in: ['SUPER_ADMIN', 'ADMIN'] },
        OR: [
          { email: { equals: normalized, mode: 'insensitive' } },
          {
            authIdentity: {
              email: { equals: normalized, mode: 'insensitive' },
            },
          },
        ],
      },
      select: {
        id: true,
        email: true,
        estateId: true,
        authIdentity: {
          select: {
            email: true,
          },
        },
      },
    });

    if (!hubUser || !hubUser.estateId) {
      return null;
    }

    const resolvedEmail = (
      hubUser.authIdentity?.email || hubUser.email
    ).toLowerCase();

    return {
      id: hubUser.id,
      email: resolvedEmail,
      estateId: hubUser.estateId,
    };
  }
}
