import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { AppConfig } from './config/app-config';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    bodyParser: false,
  });
  await configureApp(app);

  const port = app.get(AppConfig).get('PORT', { infer: true });
  await app.listen(port);
  new Logger('Bootstrap').log(
    { eventType: 'app.started', port },
    'Vunlera backend is listening',
  );
}

void bootstrap();
