import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDatabase } from './config/database.js';
import { sequelize } from './models/index.js';

async function start() {
  try {
    await connectDatabase();
    await sequelize.sync();
    console.log('MySQL connected and Sequelize models synchronized.');

    const app = createApp();
    app.listen(env.port, () => {
      console.log(`Vati's Crochet Corner API running on http://localhost:${env.port}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

start();
