import { runMigrations } from '../scripts/migrate.js';

/**
 * Production Initializer / Seeder:
 * Seeds ONLY initial Admin account, Business Settings, and Store Categories.
 * Never inserts dummy products, fake customers, or mock orders into production.
 */
export async function runSeed() {
  await runMigrations();
  console.log("Production setup complete for Vati's Crochet Corner.");
}

const isDirectRun = process.argv[1]?.endsWith('seed.js');
if (isDirectRun) {
  runSeed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
