import { All, Controller, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { Public } from './decorators';

/**
 * Hands /api/v1/auth/* to Better Auth, which writes its own native responses:
 * no envelope here. It also applies its own, stricter rate limits.
 */
@ApiExcludeController()
@Public()
@SkipThrottle()
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @All('*path')
  handle(@Req() req: Request, @Res() res: Response): Promise<void> {
    return this.auth.handler(req, res);
  }
}
