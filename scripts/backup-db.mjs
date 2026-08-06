/**
 * Backup całej bazy MongoDB do JSON (jeden plik na kolekcję).
 * Użycie:  node scripts/backup-db.mjs [etykieta]
 * Wynik:   backups/<YYYY-MM-DD_HH-mm-ss>[_etykieta]/<kolekcja>.json
 *
 * Uruchamiać ZAWSZE przed migracją / zmianą schematu bazy.
 * Przywracanie: node scripts/restore-db.mjs <katalog-backupu>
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
if (!uri) {
  console.error('Brak MONGODB_URI w .env');
  process.exit(1);
}

const label = process.argv[2] ? `_${process.argv[2].replace(/[^\w-]/g, '-')}` : '';
const stamp = new Date().toISOString().slice(0, 19).replace('T', '_').replace(/:/g, '-');
const outDir = path.resolve(__dirname, '..', 'backups', `${stamp}${label}`);

const client = new MongoClient(uri);

try {
  await client.connect();
  const db = client.db();
  fs.mkdirSync(outDir, { recursive: true });

  const collections = await db.listCollections().toArray();
  let total = 0;
  for (const { name } of collections) {
    const docs = await db.collection(name).find({}).toArray();
    fs.writeFileSync(
      path.join(outDir, `${name}.json`),
      EJSON.stringify(docs, undefined, 2, { relaxed: false }),
      'utf8',
    );
    total += docs.length;
    console.log(`  ${name}: ${docs.length} dok.`);
  }
  console.log(`\nOK Backup (${collections.length} kolekcji, ${total} dok.) -> ${outDir}`);
} catch (err) {
  console.error('Backup nieudany:', err.message);
  process.exitCode = 1;
} finally {
  await client.close();
}
