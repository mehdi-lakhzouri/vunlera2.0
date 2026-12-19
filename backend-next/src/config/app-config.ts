import { ConfigService } from '@nestjs/config';
import type { Env } from './env.validation';

/** ConfigService narrowed to the validated {@link Env}. */
export class AppConfig extends ConfigService<Env, true> {}
