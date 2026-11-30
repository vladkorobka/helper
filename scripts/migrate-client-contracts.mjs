/**
 * Migracja: pojedyncza umowa klienta (`contract: { enabled, hoursPerMonth, hourlyRate }`)
 * → lista umów (`contracts: [{ _id, name, hoursPerMonth, hourlyRate }]`).
 *
 * - klient z `contract.enabled` dostaje jedną umowę o nazwie „Umowa”,
 * - jego zlecenia typu „Umowa” dostają `contract` = _id tej umowy,
 * - pole `contract` jest usuwane ze wszystkich klientów.
 *
 * Idempotentna (klienci bez starego pola `contract` są pomijani).
 * PRZED uruchomieniem: node scripts/backup-db.mjs <etykieta>
 * Użycie: node scripts/migrate-client-contracts.mjs [--dry]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';
import { MongoClient, ObjectId } from 'mongodb';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
config({ path: path.resolve(__dirname, '../.env.local') });

const dry = process.argv.includes('--dry');
const client = new MongoClient(process.env.MONGODB_URI);

try {
  await client.connect();
  const db = client.db();
  const clients = db.collection('clients');
  const tickets = db.collection('tickets');

  const legacy = await clients.find({ contract: { $exists: true } }).toArray();
  let migrated = 0;
  let ticketsLinked = 0;

  for (const c of legacy) {
    const update = { $unset: { contract: '' } };
    if (c.contract?.enabled) {
      const contractId = new ObjectId();
      update.$set = {
        contracts: [
          {
            _id: contractId,
            name: 'Umowa',
            hoursPerMonth: c.contract.hoursPerMonth || 0,
            hourlyRate: c.contract.hourlyRate || 0,
          },
        ],
      };
      const filter = { client: c._id, service_type: 'Umowa' };
      const n = await tickets.countDocuments(filter);
      if (!dry) await tickets.updateMany(filter, { $set: { contract: contractId } });
      ticketsLinked += n;
      migrated++;
      console.log(`  ${c.code}: umowa ${c.contract.hoursPerMonth} h, zleceń: ${n}`);
    } else if (!Array.isArray(c.contracts)) {
      update.$set = { contracts: [] };
    }
    if (!dry) await clients.updateOne({ _id: c._id }, update);
  }

  console.log(
    `\n${dry ? '[DRY] ' : ''}OK: klientów ze starym polem: ${legacy.length}, ` +
      `z umową: ${migrated}, powiązanych zleceń: ${ticketsLinked}`,
  );
} catch (err) {
  console.error('Migracja nieudana:', err.message);
  process.exitCode = 1;
} finally {
  await client.close();
}
