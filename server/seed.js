const admin = require('firebase-admin');

try {
  const serviceAccount = require('./serviceAccountKey.json');
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
  });
  console.log('Firebase Admin SDK initialized.');
} catch (error) {
  if (error.code !== 'app/duplicate-app') {
    console.error('Firebase initialization failed. Ensure server/serviceAccountKey.json exists.', error.message);
    process.exit(1);
  }
}

const db = admin.firestore();

// Pass comma-separated keys via SEED_MANAGER_KEYS env var, e.g.:
// SEED_MANAGER_KEYS="Fast-Wolf-78,Blue-Eagle-42" npm run seed -w server
const rawKeys = process.env.SEED_MANAGER_KEYS || '';
const accessKeys = rawKeys
  .split(',')
  .map((k) => k.trim())
  .filter(Boolean);

if (accessKeys.length === 0) {
  console.error('No keys provided. Set SEED_MANAGER_KEYS or run `npm run generate:key -w server`.');
  process.exit(1);
}

const seedManagerKeys = async () => {
  const keysCollection = db.collection('managerKeys');

  for (const key of accessKeys) {
    try {
      const docRef = keysCollection.doc(key);
      const doc = await docRef.get();

      if (!doc.exists) {
        await docRef.set({ createdAt: new Date() });
        console.log(`Added manager key: "${key}"`);
      } else {
        console.log(`Manager key already exists, skipping: "${key}"`);
      }
    } catch (error) {
      console.error(`Failed to seed key "${key}":`, error);
    }
  }
};

seedManagerKeys().then(() => {
  console.log('Seeding completed.');
  process.exit(0);
});
