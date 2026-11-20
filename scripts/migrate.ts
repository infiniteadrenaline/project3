import { config } from 'dotenv';
import { runMigrations } from '../db/migrate';

config({ path: '.env.local' });
config({ path: '.env' });

const reset = process.argv.includes('--reset');

runMigrations({ reset })
  .then((applied) => {
    console.log(applied.length ? `Applied ${applied.length} migration(s).` : 'Database already up to date.');
    process.exit(0);
  })
  .catch((error) => {
    console.error('Migration failed:', error);
    process.exit(1);
  });
