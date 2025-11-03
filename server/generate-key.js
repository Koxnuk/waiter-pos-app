const admin = require('firebase-admin');

// --- Инициализация Firebase ---
try {
  const serviceAccount = require('./serviceAccountKey.json');
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
} catch (error) {
  console.error('Ошибка инициализации Firebase. Убедитесь, что файл serviceAccountKey.json находится в папке /server.');
  process.exit(1);
}
const db = admin.firestore();

// --- Списки слов для генерации ключа ---
const adjectives = ['Red', 'Green', 'Blue', 'Fast', 'Clever', 'Silent', 'Golden', 'Iron', 'Silver', 'Crystal'];
const nouns = ['Fox', 'Lion', 'Tiger', 'Dragon', 'Eagle', 'Wolf', 'River', 'Stone', 'Star', 'Moon'];

/**
 * Генерирует случайный, легко читаемый ключ в формате "Слово-Слово-Число"
 * @returns {string} Например, "Fast-Wolf-78"
 */
function generateHumanReadableKey() {
    const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
    const noun = nouns[Math.floor(Math.random() * nouns.length)];
    const number = Math.floor(10 + Math.random() * 90); // число от 10 до 99
    return `${adj}-${noun}-${number}`;
}

const generateAndSaveKey = async () => {
  try {
    const newKey = generateHumanReadableKey();
    
    console.log('Генерируем новый ключ менеджера...');
    console.log('--------------------------------------------------');
    console.log('✅ ВАЖНО: Ваш новый ключ доступа:');
    console.log(`\n   ${newKey}\n`);
    console.log('Пожалуйста, сохраните этот ключ. Он будет добавлен в базу данных.');
    console.log('--------------------------------------------------');

    console.log('Сохраняем ключ в Firestore...');
    
    const docRef = db.collection('managerKeys').doc(newKey);
    await docRef.set({
      createdAt: new Date()
    });

    console.log('✅ Ключ успешно сохранен в базе данных.');

  } catch (error) {
    console.error('❌ Ошибка при генерации и сохранении ключа:', error);
  }
};

generateAndSaveKey().then(() => {
  console.log('Процесс завершен.');
  process.exit(0);
});