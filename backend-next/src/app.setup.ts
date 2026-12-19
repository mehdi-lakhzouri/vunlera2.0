import { VersioningType } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { requestContextMiddleware } from './common/context/request-context';
import { AppConfig } from './config/app-config';

const BODY_LIMIT = '1mb';

/** HTTP setup shared by main.ts and the end-to-end tests. */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get(AppConfig);

  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  app.disable('x-powered-by');
  app.set('trust proxy', config.get('TRUST_PROXY_HOPS', { infer: true }));

  app.use(requestContextMiddleware);
  app.use(helmet());
  app.enableCors({
    origin: config.get('TRUSTED_ORIGINS', { infer: true }),
    credentials: true,
    exposedHeaders: ['X-Request-Id', 'X-Correlation-Id', 'Retry-After'],
  });
  app.useBodyParser('json', { limit: BODY_LIMIT });
  app.useBodyParser('urlencoded', { limit: BODY_LIMIT, extended: false });

  app.setGlobalPrefix('api', { exclude: ['health/live', 'health/ready'] });
  app.enableVersioning({ type: VersioningType.URI });

  if (config.get('SWAGGER_ENABLED', { infer: true })) {
    const document = new DocumentBuilder()
      .setTitle('Vunlera API')
      .setDescription(
        'Responses use the envelope `{ data, meta, error }`. Authentication is handled by Better Auth under `/api/v1/auth`, which keeps its native responses.',
      )
      .setVersion('1')
      .addCookieAuth('vunlera.session_token')
      .build();
    SwaggerModule.setup('api/docs', app, () =>
      SwaggerModule.createDocument(app, document),
    );
  }
}
