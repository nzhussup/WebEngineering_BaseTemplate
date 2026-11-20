import { defineConfig } from 'drizzle-kit';
import { loadConfig } from './src/config.js';

const config = loadConfig(process.env);

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url: config.databaseUrl },
});
