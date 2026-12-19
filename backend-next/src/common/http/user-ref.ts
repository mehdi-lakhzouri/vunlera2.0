import { ApiProperty } from '@nestjs/swagger';
import type { Prisma } from '../../generated/prisma/client';

export const USER_REF = {
  id: true,
  name: true,
  email: true,
} satisfies Prisma.UserSelect;

/** How a user appears inside another resource. */
export class UserRef {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ format: 'email' }) email!: string;
}
