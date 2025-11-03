const admin = require('firebase-admin');

// --- Инициализация Firebase ---
try {
  const serviceAccount = require('./serviceAccountKey.json');
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
  console.log('Firebase Admin SDK инициализирован.');
} catch (error) {
  console.error('Ошибка инициализации Firebase. Убедитесь, что файл serviceAccountKey.json находится в папке /server.');
  process.exit(1);
}

const db = admin.firestore();

// --- Исходная структура меню ---
const initialMenu = [
    {
      id: 'cat1', name: 'Напитки', products: [], subcategories: [
        { id: 'sub1', name: 'Горячие', products: [{ id: 'prod1', name: 'Кофе', price: 150 }, { id: 'prod2', name: 'Чай', price: 100 }] },
        { id: 'sub2', name: 'Холодные', products: [{ id: 'prod3', name: 'Лимонад', price: 120 }, { id: 'prod4', name: 'Сок', price: 110 }] }
      ]
    },
    {
      id: 'cat2', name: 'Основные блюда', products: [], subcategories: [
        { id: 'sub3', name: 'Супы', products: [{ id: 'prod5', name: 'Борщ', price: 250 }] },
        { id: 'sub4', name: 'Горячее', products: [{ id: 'prod6', name: 'Стейк', price: 700 }, { id: 'prod7', name: 'Паста', price: 450 }] }
      ]
    },
    {
        id: 'cat3', name: 'Кальян', subcategories: [], products: [
          { id: 'prod8', name: 'Классический', price: 800 },
          { id: 'prod9', name: 'На грейпфруте', price: 1200 }
        ]
    }
];

const seedMenu = async () => {
    try {
        console.log('Начинаем загрузку меню в Firestore...');
        const menuRef = db.collection('appState').doc('menu');
        
        // Используем .set() для создания или полной перезаписи документа
        await menuRef.set({ menuData: initialMenu });

        console.log('✅ Меню успешно сохранено в Firestore в документе `appState/menu`.');
    } catch (error) {
        console.error('❌ Ошибка при загрузке меню:', error);
    }
};

seedMenu().then(() => {
    console.log('Процесс наполнения БД меню завершен.');
    process.exit(0);
});