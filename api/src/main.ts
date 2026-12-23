import './load-env.js';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { configureApp } from './app.factory.js';
import { AppModule } from './app.module.js';
import { loadConfig } from './config.js';

const config = loadConfig();
const app = await NestFactory.create<NestExpressApplication>(AppModule);
configureApp(app, config);
await app.listen(config.port);
Logger.log(`API on http://localhost:${config.port} · docs at http://localhost:${config.port}/docs`, 'Bootstrap');
