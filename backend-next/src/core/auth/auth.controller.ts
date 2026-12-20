import { All, Controller, HttpStatus, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { LAST_FACTOR_REFUSAL } from './auth.constants';
import { AuthService } from './auth.service';
import { Public } from './decorators';

/** The database settles simultaneous removals, see `users_protect_last_factor`. */
const isLastFactorRefusal = (error: unknown): boolean =>
  error instanceof Error && error.message.includes(LAST_FACTOR_REFUSAL.code);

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
  async handle(@Req() req: Request, @Res() res: Response): Promise<void> {
    try {
      await this.auth.handler(req, res);
    } catch (error) {
      if (!isLastFactorRefusal(error)) throw error;
      const { code, message } = LAST_FACTOR_REFUSAL;
      req.context.errorCode = code;
      res.status(HttpStatus.CONFLICT).json({ code, message });
    }
  }
}
