import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import pg from 'pg';

function describeDatabaseTarget(connectionString: string): string {
  try {
    const parsed = new URL(connectionString);
    return `${parsed.hostname}:${parsed.port || '5432'}${parsed.pathname}`;
  } catch {
    return '<invalid DATABASE_URL>';
  }
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);
  private readonly pool: pg.Pool;

  constructor() {
    const envUrl = process.env.DATABASE_URL?.trim();
    if (!envUrl && process.env.NODE_ENV === 'production') {
      throw new Error('DATABASE_URL environment variable is required in production.');
    }
    const connectionString =
      envUrl || 'postgresql://postgres:postgres@localhost:5432/reqly?schema=public';
    const pool = new pg.Pool({
      connectionString,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 30_000,
    });
    const adapter = new PrismaPg(pool);
    super({ adapter });
    this.pool = pool;
    this.logger.log(`Configured PostgreSQL target: ${describeDatabaseTarget(connectionString)}`);
  }

  async onModuleInit(): Promise<void> {
    // Connection is established lazily on first query so app can boot in tests/offline mode.
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    await this.pool.end();
  }
}
