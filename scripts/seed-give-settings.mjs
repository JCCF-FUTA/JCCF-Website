/**
 * npm run seed:give
 *
 * Creates the "Give settings" singleton in Sanity with the official account, if it isn't there yet.
 * It never overwrites: fields the executives have already filled in the Studio are left as they are.
 * Needs NEXT_PUBLIC_SANITY_PROJECT_ID and SANITY_API_WRITE_TOKEN (read from .env.local if present).
 */
import { createClient } from '@sanity/client';

const ACCOUNT = {
  accountNumber: '0222953276',
  accountName: 'Joint Christian Campus Fellowship',
  bankName: 'Wema Bank',
};

const projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID;
const token = process.env.SANITY_API_WRITE_TOKEN;
if (!projectId || !token) {
  console.error('[seed:give] Needs NEXT_PUBLIC_SANITY_PROJECT_ID and SANITY_API_WRITE_TOKEN. Nothing was changed.');
  process.exit(1);
}

const client = createClient({
  projectId,
  dataset: process.env.NEXT_PUBLIC_SANITY_DATASET || 'production',
  apiVersion: '2025-10-01',
  token,
  useCdn: false,
});

await client
  .transaction()
  .createIfNotExists({ _id: 'giveSettings', _type: 'giveSettings' })
  .patch('giveSettings', (p) => p.setIfMissing(ACCOUNT))
  .commit();

const doc = await client.getDocument('giveSettings');
console.log(`[seed:give] Give settings: ${doc.bankName} · ${doc.accountName} · ${doc.accountNumber}`);
