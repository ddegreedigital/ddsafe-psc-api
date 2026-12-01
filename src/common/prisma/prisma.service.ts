import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private isConnected = false;
  private pool?: { end?: () => Promise<void> };

  constructor() {
    let clientOptions: any;
    let pgPool: { end?: () => Promise<void> } | undefined;

    if (process.env.PRISMA_ACCELERATE_URL) {
      clientOptions = { accelerateUrl: process.env.PRISMA_ACCELERATE_URL };
    } else {
      let adapter: any;
      try {
        // Attempt to dynamically load @prisma/adapter-pg and pg if installed
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { PrismaPg } = require('@prisma/adapter-pg');
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { Pool } = require('pg');
        const dbUrl =
          process.env.DATABASE_URL ||
          'postgresql://postgres:postgres@localhost:5432/ddsafe_hub?schema=public';
        const pool = new Pool({ connectionString: dbUrl });
        pgPool = pool;
        adapter = new PrismaPg(pool);
      } catch {
        // Graceful fallback adapter when @prisma/adapter-pg is not present
        // (e.g. offline dev, test harness, or CI without active DB)
        adapter = {
          provider: 'postgres',
          adapterName: 'ddsafe-psc-driver-adapter',
          connect: async () => {
            throw new Error(
              'PostgreSQL driver adapter (@prisma/adapter-pg / pg) not loaded or database is offline.',
            );
          },
        };
      }
      clientOptions = { adapter };
    }

    super(clientOptions);
    this.pool = pgPool;
  }

  async onModuleInit() {
    try {
      await this.$connect();
      await this.$queryRawUnsafe('SELECT 1');
      this.isConnected = true;
      this.logger.log('Connected to PostgreSQL shared database successfully.');
    } catch (error: any) {
      this.isConnected = false;
      this.logger.warn(
        `Prisma could not connect to PostgreSQL on startup (database may be offline or initializing): ${error.message}`,
      );
    }
  }

  get isDbConnected(): boolean {
    return this.isConnected;
  }

  async onModuleDestroy() {
    if (this.isConnected) {
      await this.$disconnect();
    }
    await this.pool?.end?.();
  }
}
