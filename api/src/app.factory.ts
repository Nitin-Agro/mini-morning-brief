import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';
import { SESSION_COOKIE } from './auth/auth.guard.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { loadConfig } from './config.js';

/** Builds a fully configured app; shared by the local server and the serverless entry point. */
export async function createApp(): Promise<INestApplication> {
  const config = loadConfig();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: false });

  app.useSecurityHeaders();
  // Behind Vercel/Render's proxy: trust X-Forwarded-For so rate limits apply per client, not per proxy.
  app.set('trust proxy', 1);
  app.use(cookieParser());
  app.enableCors({ origin: config.corsOrigins, credentials: true });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      stopAtFirstError: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.enableShutdownHooks();

  const document = new DocumentBuilder()
    .setTitle('Mini Morning Brief API')
    .setDescription(
      'Fact-only pre-market brief for a watchlist of stocks. Sign in with POST /auth/register or /auth/login first: ' +
        'the session cookie is then sent automatically with "Try it out".',
    )
    .setVersion('1.0')
    .addCookieAuth(SESSION_COOKIE)
    .build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, document), {
    swaggerOptions: { withCredentials: true, persistAuthorization: true },
  });

  return app;
}
