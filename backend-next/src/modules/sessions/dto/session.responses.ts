import { ApiProperty } from '@nestjs/swagger';
import type { Prisma } from '../../../generated/prisma/client';

/** The token is left out: it is the secret of the session. */
export const SESSION_VIEW = {
  id: true,
  createdAt: true,
  lastActiveAt: true,
  expiresAt: true,
  ipAddress: true,
  userAgent: true,
  mfaVerified: true,
} satisfies Prisma.SessionSelect;

export class SessionDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ description: 'This is the session of the request.' })
  current!: boolean;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() lastActiveAt!: Date;
  @ApiProperty() expiresAt!: Date;
  @ApiProperty({ type: String, nullable: true }) ipAddress!: string | null;
  @ApiProperty({ type: String, nullable: true }) userAgent!: string | null;
  @ApiProperty({ description: 'Opened or confirmed with a second factor.' })
  mfaVerified!: boolean;
}

export class RevokedSessionsDto {
  @ApiProperty() revoked!: number;
}
