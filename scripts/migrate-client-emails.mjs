/**
 * Migracja: Client.email (String) -> Client.emails (String[]).
 * Pierwszy adres w tablicy = główny.
 *
 * Użycie:
 *   node scripts/backup-db.mjs before-client-emails   <-- NAJPIERW backup!
 *   node scripts/migrate-client-emails.mjs --dry      <-- podgląd
 *   node scripts/migrate-client-emails.mjs            <-- zapis
 *
 * Skrypt jest idempotentny: klienci mający już niepustą tablicę `emails`
 * są pomijani (usuwane jest tylko zbędne stare pole `email`).
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';
import { MongoClient } from 'mongodb';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
config({ path: path.resolve(__dirname, '../.env.local') });

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error('Brak MONGODB_URI w .env.local');
  process.exit(1);
}

const dry = process.argv.includes('--dry');
const norm = (v) => String(v ?? '').trim().toLowerCase();

const client = new MongoClient(uri);

try {
  await client.connect();
  const col = client.db().collection('clients');

  const docs = await col.find({}).project({ code: 1, name: 1, email: 1, emails: 1 }).toArray();

  let migrated = 0;
  let alreadyOk = 0;
  const noEmail = [];

  for (const doc of docs) {
    const hasEmails = Array.isArray(doc.emails) && doc.emails.filter(Boolean).length > 0;

    if (hasEmails) {
      alreadyOk += 1;
      if ('email' in doc && !dry) await col.updateOne({ _id: doc._id }, { $unset: { email: '' } });
      continue;
    }

    const main = norm(doc.email);
    if (!main) {
      noEmail.push(`${doc.code} — ${doc.name}`);
      continue;
    }

    if (!dry) {
      await col.updateOne({ _id: doc._id }, { $set: { emails: [main] }, $unset: { email: '' } });
    }
    migrated += 1;
  }

  console.log(`\nKlientów w bazie:      ${docs.length}`);
  console.log(`Zmigrowanych:          ${migrated}`);
  console.log(`Już z tablicą emails:  ${alreadyOk}`);
  console.log(`Bez adresu e-mail:     ${noEmail.length}`);
  if (noEmail.length) {
    console.log('\nUWAGA — klienci bez e-maila (do uzupełnienia ręcznie):');
    noEmail.forEach((c) => console.log(`  - ${c}`));
  }
  console.log(dry ? '\n(dry run — nic nie zapisano)' : '\nOK Migracja zakończona.');
} catch (err) {
  console.error('Migracja nieudana:', err.message);
  process.exitCode = 1;
} finally {
  await client.close();
}
