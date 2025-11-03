const admin = require('firebase-admin');

// --- Инициализация Firebase ---
try {
  const serviceAccount = require('./serviceAccountKey.json');
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
  console.log('Firebase Admin SDK инициализирован.');
} catch (error) {
  // Игнорируем ошибку, если Firebase уже инициализирован (полезно для скриптов)
  if (error.code !== 'app/duplicate-app') {
    console.error('Ошибка инициализации Firebase:', error);
    process.exit(1);
  }
}

const db = admin.firestore();

// --- Ключи, которые нужно добавить в БД ---
const accessKeys = ['Ki_6#', 'fG_$3', 'alpha-delta-99'];

const seedManagerKeys = async () => {
  const keysCollection = db.collection('managerKeys');
  console.log('Начинаем добавление ключей в ОТКРЫТОМ виде...');

  for (const key of accessKeys) {
    try {
      const docRef = keysCollection.doc(key);
      const doc = await docRef.get();

      if (!doc.exists) {
        await docRef.set({ createdAt: new Date() });
        console.log(`✅ Ключ "${key}" успешно добавлен в БД.`);
      } else {
        console.log(`ℹ️ Ключ "${key}" уже существует в БД. Пропускаем.`);
      }
    } catch (error) {
      console.error(`❌ Ошибка при обработке ключа "${key}":`, error);
    }
  }
};

seedManagerKeys().then(() => {
  console.log('Процесс наполнения БД завершен.');
  process.exit(0);
});