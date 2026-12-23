import './load-env.js';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { configureApp } from './app.factory.js';
import { AppModule } from './app.module.js';
import { describeConfig, loadConfig } from './config.js';

// The shape Vercel's NestJS support expects: bootstrap() creates the app and calls listen().
async function bootstrap() {
  const logger = new Logger('Bootstrap');
  try {
    const config = loadConfig();
    // Setting names only, never values, so a misconfigured deploy is obvious in the logs.
    logger.log(`starting: ${describeConfig(config)}`);
    if (!config.importer) logger.warn('IMPORTER_URL or IMPORTER_SECRET is missing: uploads will be refused until both are set.');

    const app = await NestFactory.create<NestExpressApplication>(AppModule);
    configureApp(app, config);
    await app.listen(config.port);
    logger.log(`API listening on port ${config.port} · docs at /docs`);
  } catch (error) {
    logger.error(`API failed to start: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
    process.exit(1);
  }
}

void bootstrap();
