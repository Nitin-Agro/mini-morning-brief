import { existsSync } from 'node:fs';

// Local development reads .env; hosted environments inject variables directly.
// Imported first by main.ts, so the variables exist before anything reads them.
if (existsSync('.env')) process.loadEnvFile('.env');
