import * as dotenv from 'dotenv';
dotenv.config();

import * as crypto from 'crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '@prisma/client';

function hashPassword(password: string): string {
  const N = 32768;
  const r = 8;
  const p = 1;
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto
    .scryptSync(password, salt, 64, {
      N,
      r,
      p,
      maxmem: 64 * 1024 * 1024,
    })
    .toString('hex');
  return `scrypt$${N}$${r}$${p}$${salt}$${derived}`;
}

async function seed() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error('DATABASE_URL is not set');
    process.exit(1);
  }

  const pool = new Pool({ connectionString: dbUrl });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  console.log('🌱 Starting staging database seeding...');

  try {
    // 1. Ensure estate-oderasafe exists
    const estate = await prisma.estate.upsert({
      where: { id: 'estate-oderasafe' },
      update: {},
      create: {
        id: 'estate-oderasafe',
        name: 'OderaSafe Estate',
        address: '1 Odera Close, Lekki Phase 2, Lagos',
        totalHouses: 200,
        settings: { timezone: 'Africa/Lagos' },
      },
    });
    console.log(`✅ Estate seeded: ${estate.id} (${estate.name})`);

    // 2. Ensure baseline PSC company exists
    const pscCompany = await prisma.pscCompany.upsert({
      where: { id: 'psc-secureforce-001' },
      update: {
        legalCompanyName: 'SecureForce Security Services Ltd',
        tradingName: 'SecureForce PSC',
        companyRegistrationNumber: 'RC-1234567',
        nscdcLicenceNumber: 'NSCDC/SEC/2024/9981',
        businessEmail: 'contact@secureforce.ng',
        businessPhone: '+2348012345678',
        country: 'Nigeria',
        state: 'Lagos',
        city: 'Ikeja',
        businessAddress: 'Plot 14, Commercial Avenue, Ikeja',
        primaryColor: '#1A365D',
        verificationStatus: 'VERIFIED',
        activeEstateCount: 3,
        eligibleForMultiSite: true,
        isActivated: true,
      },
      create: {
        id: 'psc-secureforce-001',
        legalCompanyName: 'SecureForce Security Services Ltd',
        tradingName: 'SecureForce PSC',
        companyRegistrationNumber: 'RC-1234567',
        nscdcLicenceNumber: 'NSCDC/SEC/2024/9981',
        businessEmail: 'contact@secureforce.ng',
        businessPhone: '+2348012345678',
        country: 'Nigeria',
        state: 'Lagos',
        city: 'Ikeja',
        businessAddress: 'Plot 14, Commercial Avenue, Ikeja',
        primaryColor: '#1A365D',
        verificationStatus: 'VERIFIED',
        activeEstateCount: 3,
        eligibleForMultiSite: true,
        isActivated: true,
      },
    });
    console.log(`✅ PSC Company seeded: ${pscCompany.id} (${pscCompany.legalCompanyName})`);

    // 3. Ensure standard service categories exist
    const categories = [
      {
        id: 'srv-001',
        pscId: 'psc-secureforce-001',
        name: 'Standard Perimeter Guard (12hr Shift)',
        description: 'Physical static guard for estate perimeters and internal beats',
        basePrice: 100000,
        unit: 'PER_GUARD_PER_MONTH',
      },
      {
        id: 'srv-002',
        pscId: 'psc-secureforce-001',
        name: 'Main Gate Access Control Officer (24/7 Cover)',
        description: 'Dedicated access control officer managing visitor clearance and vehicle logs',
        basePrice: 125000,
        unit: 'PER_GUARD_PER_MONTH',
      },
      {
        id: 'srv-003',
        pscId: 'psc-secureforce-001',
        name: 'Patrol Response Vehicle & Armed Escort Unit',
        description: 'Mobile motorized patrol unit for rapid emergency dispatch and SOS backup',
        basePrice: 350000,
        unit: 'FIXED_MONTHLY',
      },
    ];

    for (const cat of categories) {
      await prisma.pscServiceCategory.upsert({
        where: { id: cat.id },
        update: cat,
        create: cat,
      });
    }
    console.log(`✅ Seeded ${categories.length} PSC Service Categories`);

    // 4. Seed baseline PSC Users (PSC_SUPER_ADMIN and SUPREME_GUARD)
    const defaultPasswordHash = hashPassword('SecureP@ssw0rd2026');
    const pscUsers = [
      {
        id: 'user-psc-admin-001',
        pscId: 'psc-secureforce-001',
        fullName: 'Adeyemi Balogun',
        email: 'admin@secureforce.ng',
        phone: '+2348012345678',
        passwordHash: defaultPasswordHash,
        jobTitle: 'Managing Director',
        role: 'PSC_SUPER_ADMIN' as const,
        isActive: true,
        termsAccepted: true,
        privacyPolicyAccepted: true,
      },
      {
        id: 'user-psc-supreme-001',
        pscId: 'psc-secureforce-001',
        fullName: 'Commander Musa Danjuma',
        email: 'supreme.guard@secureforce.ng',
        phone: '+2348023456789',
        passwordHash: defaultPasswordHash,
        jobTitle: 'Chief Operations Officer (Supreme Guard)',
        role: 'SUPREME_GUARD' as const,
        isActive: true,
        termsAccepted: true,
        privacyPolicyAccepted: true,
      },
    ];

    for (const u of pscUsers) {
      await prisma.pscUser.upsert({
        where: { email: u.email },
        update: {
          pscId: u.pscId,
          fullName: u.fullName,
          phone: u.phone,
          passwordHash: u.passwordHash,
          jobTitle: u.jobTitle,
          role: u.role,
          isActive: u.isActive,
        },
        create: u,
      });
    }
    console.log(`✅ Seeded ${pscUsers.length} PSC Users (admin@secureforce.ng, supreme.guard@secureforce.ng)`);

    // 5. Seed baseline D-Degree Platform Admin (`PscPlatformAdmin`) only when SEED_PLATFORM_ADMIN_PASSWORD is set
    const platformAdminPassword = process.env.SEED_PLATFORM_ADMIN_PASSWORD?.trim();
    if (platformAdminPassword) {
      const platformAdminPasswordHash = hashPassword(platformAdminPassword);
      const platformAdmin = await prisma.pscPlatformAdmin.upsert({
        where: { email: 'platform.admin@ddsafe.ng' },
        update: {
          fullName: 'D-Degree Platform Compliance Admin',
          passwordHash: platformAdminPasswordHash,
          isActive: true,
        },
        create: {
          id: 'user-platform-admin-001',
          email: 'platform.admin@ddsafe.ng',
          fullName: 'D-Degree Platform Compliance Admin',
          passwordHash: platformAdminPasswordHash,
          isActive: true,
        },
      });
      console.log(`✅ Seeded Platform Admin: ${platformAdmin.email}`);
    } else {
      console.log(
        'ℹ️  SEED_PLATFORM_ADMIN_PASSWORD not set; skipping PscPlatformAdmin password seeding',
      );
    }

    console.log('🎉 Seeding completed successfully!');
  } catch (error) {
    console.error('❌ Seeding failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

seed();
