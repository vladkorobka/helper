/**
 * Przywrócenie bazy z backupu utworzonego przez scripts/backup-db.mjs.
 * Użycie: node scripts/restore-db.mjs backups/<katalog> [--drop]
 *
 * --drop  usuwa istniejącą zawartość kolekcji przed wstawieniem (pełne odtworzenie).
 *         Bez tej flagi skrypt tylko zgłosi kolizje i nic nie zmieni.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';
import { MongoClient } from 'mongodb';
import { EJSON } from 'bson';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
config({ path: path.resolve(__dirname, '../.env.local') });

const uri = process.env.MONGODB_URI;
const dir = process.argv[2];
const drop = process.argv.includes('--drop');

if (!uri) {
  console.error('Brak MONGODB_URI w .env');
  process.exit(1);
}
if (!dir) {
  console.error('Podaj katalog backupu: node scripts/restore-db.mjs backups/<katalog> [--drop]');
  process.exit(1);
}

const backupDir = path.resolve(process.cwd(), dir);
if (!fs.existsSync(backupDir)) {
  console.error(`Katalog nie istnieje: ${backupDir}`);
  process.exit(1);
}

const client = new MongoClient(uri);

try {
  await client.connect();
  const db = client.db();
  const files = fs.readdirSync(backupDir).filter((f) => f.endsWith('.json'));

  for (const file of files) {
    const name = file.replace(/\.json$/, '');
    const docs = EJSON.parse(fs.readFileSync(path.join(backupDir, file), 'utf8'));
    const col = db.collection(name);
    const existing = await col.estimatedDocumentCount();

    if (existing > 0 && !drop) {
      console.log(`  ${name}: POMINIĘTO (${existing} dok. w bazie, użyj --drop)`);
      continue;
    }
    if (drop) await col.deleteMany({});
    if (docs.length) await col.insertMany(docs);
    console.log(`  ${name}: przywrócono ${docs.length} dok.`);
  }
  console.log('\nOK Restore zakończony.');
} catch (err) {
  console.error('Restore nieudany:', err.message);
  process.exitCode = 1;
} finally {
  await client.close();
}
