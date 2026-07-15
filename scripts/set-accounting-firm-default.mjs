import mongoose from 'mongoose';
import { config } from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '../.env.local') });

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error('Missing MONGODB_URI in .env');
  process.exit(1);
}

async function run() {
  await mongoose.connect(MONGODB_URI);

  // Set isAccountingFirm = false for all clients that don't have the field yet.
  const result = await mongoose.connection
    .collection('clients')
    .updateMany(
      { isAccountingFirm: { $exists: false } },
      { $set: { isAccountingFirm: false } }
    );

  console.log(
    `Updated ${result.modifiedCount} client(s) — isAccountingFirm set to false.`
  );
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
