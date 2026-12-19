import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { AppConfig } from '../../config/app-config';
import { PrismaClient } from '../../generated/prisma/client';
import { softDeleteExtension } from './soft-delete';

const extend = (client: PrismaClient) => client.$extends(softDeleteExtension);

@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  /** Sees soft-deleted rows. For Better Auth, restore and permanent delete. */
  readonly unscoped: PrismaClient;

  /** Default client: soft-deleted rows do not exist. */
  readonly db: ReturnType<typeof extend>;

  constructor(config: AppConfig) {
    this.unscoped = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: config.get('DATABASE_URL', { infer: true }),
      }),
    });
    this.db = extend(this.unscoped);
  }

  async onModuleInit(): Promise<void> {
    await this.unscoped.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.unscoped.$disconnect();
  }
}
