import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private readonly hasDatabaseConfig: boolean;
  private isConnected = false;
  private connectPromise: Promise<boolean> | null = null;
  private pool?: { end?: () => Promise<void> };

  constructor() {
    const hasDatabaseConfig = Boolean(
      process.env.PRISMA_ACCELERATE_URL || process.env.DATABASE_URL,
    );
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
        const pool = new Pool({
          connectionString: dbUrl,
          max: Number(process.env.DB_POOL_MAX || 10),
          idleTimeoutMillis: 30_000,
          connectionTimeoutMillis: 15_000,
          keepAlive: true,
          keepAliveInitialDelayMillis: 10_000,
        });
        pool.on('error', (err: Error) => {
          this.logger.warn(`PostgreSQL pool idle client error: ${err.message}`);
        });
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
    this.hasDatabaseConfig = hasDatabaseConfig;
    this.pool = pgPool;
  }

  async onModuleInit() {
    const retryDelaysMs = this.hasDatabaseConfig ? [0, 500, 1500] : [0];
    let lastError: any;

    for (let attempt = 0; attempt < retryDelaysMs.length; attempt++) {
      if (retryDelaysMs[attempt] > 0) {
        await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
      }
      try {
        await this.$connect();
        await this.$queryRawUnsafe('SELECT 1');
        this.isConnected = true;
        this.logger.log('Connected to PostgreSQL shared database successfully.');
        return;
      } catch (error: any) {
        lastError = error;
      }
    }

    this.isConnected = false;
    this.logger.warn(
      `Prisma could not connect to PostgreSQL on startup (database may be offline or initializing): ${lastError?.message}`,
    );
  }

  async ensureConnected(): Promise<boolean> {
    if (this.isConnected) {
      return true;
    }
    if (!this.hasDatabaseConfig) {
      return false;
    }
    if (this.connectPromise) {
      return this.connectPromise;
    }

    this.connectPromise = (async () => {
      try {
        await this.$connect();
        await this.$queryRawUnsafe('SELECT 1');
        this.isConnected = true;
        this.logger.log('Reconnected to PostgreSQL shared database successfully.');
        return true;
      } catch (error: any) {
        this.isConnected = false;
        this.logger.warn(
          `Prisma reconnect attempt failed: ${error?.message || 'Unknown error'}`,
        );
        return false;
      } finally {
        this.connectPromise = null;
      }
    })();

    return this.connectPromise;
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
