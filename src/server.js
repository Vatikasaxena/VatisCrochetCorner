import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDatabase } from './config/database.js';
import { sequelize } from './models/index.js';
import { ensureVariantSchemaColumns, seedProductionEssentials } from './scripts/migrate.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function initDatabaseWithRetry(maxAttempts = 5, delayMs = 3000) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await connectDatabase();
      await sequelize.sync();
      await ensureVariantSchemaColumns();
      await seedProductionEssentials();
      return;
    } catch (err) {
      lastError = err;
      const code = err?.original?.code || err?.code || '';
      console.warn(
        `MySQL connection attempt ${attempt}/${maxAttempts} failed${code ? ` (${code})` : ''}: ${err.message}`
      );
      if (attempt < maxAttempts) {
        await wait(delayMs);
      }
    }
  }
  throw lastError;
}

async function start() {
  try {
    await initDatabaseWithRetry();
    console.log('MySQL connected and Sequelize models synchronized.');

    const app = createApp();
    app.listen(env.port, () => {
      console.log(`Vati's Crochet Corner API running on http://localhost:${env.port}`);
    });
  } catch (err) {
    const code = err?.original?.code || err?.code || '';
    console.error(`Failed to start server${code ? ` (${code})` : ''}:`, err.message);
    process.exit(1);
  }
}

start();
