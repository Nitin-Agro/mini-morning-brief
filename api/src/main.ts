import { existsSync } from 'node:fs';
import { Logger } from '@nestjs/common';

// Local development reads .env; hosted environments inject variables directly.
if (existsSync('.env')) process.loadEnvFile('.env');

const { createApp } = await import('./app.factory.js');
const { loadConfig } = await import('./config.js');

const app = await createApp();
const { port } = loadConfig();
await app.listen(port);
Logger.log(`API on http://localhost:${port} · docs at http://localhost:${port}/docs`, 'Bootstrap');
