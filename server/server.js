const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');
const admin = require('firebase-admin');
const jwt = require('jsonwebtoken');

// ИЗМЕНЕНО: Загружаем секретный ключ из переменных окружения.
// Это гораздо безопаснее, чем хранить его прямо в коде.
// Не забудьте установить эту переменную в настройках Render!
const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-key-for-jwt-that-is-long-and-secure';

// --- Инициализация Firebase (с защитой от дублирования) ---
// Этот блок кода ожидает, что serviceAccountKey.json будет доступен
// как секретный файл в окружении Render.
if (!admin.apps.length) {
  try {
    const serviceAccount = require(path.join(__dirname, '..', 'serviceAccountKey.json'));
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
    console.log('Firebase Admin SDK инициализирован.');
  } catch (error) {
    console.error('Ошибка инициализации Firebase. Убедитесь, что файл serviceAccountKey.json существует и настроен как Secret File на Render.');
    process.exit(1);
  }
}

const db = admin.firestore();
const menuRef = db.collection('appState').doc('menu');

const app = express();
const server = http.createServer(app);

// ИЗМЕНЕНО: Настройка CORS для Socket.IO.
// origin: "*" разрешает подключения с любого URL.
// Для повышенной безопасности, после первого развертывания замените "*" на ваш URL от Render.
const io = new Server(server, {
  cors: {
    origin: "*", // Разрешаем подключения с любого домена
    methods: ["GET", "POST", "PUT", "DELETE"]
  }
});

const PORT = process.env.PORT || 5000;

let state = {
  shiftActive: false,
  shiftStartTime: null,
  shiftHistory: [],
  activeWaiters: [],
  tables: [],
  menu: [],
  orderHistory: [],
};

// --- Вспомогательные функции ---
const calculateTotal = (orderItems, discount) => {
    const subtotal = orderItems.reduce((acc, item) => acc + item.product.price * item.quantity, 0);
    if (!discount) return { subtotal, total: subtotal, discountAmount: 0 };
    let discountAmount = discount.type === 'percentage' ? (subtotal * discount.value) / 100 : discount.value;
    const total = Math.max(0, subtotal - discountAmount);
    return { subtotal, total, discountAmount };
};
const resetStateOnShiftStart = () => {
    state.tables = [];
    state.orderHistory = [];
    state.activeWaiters = [];
    state.shiftStartTime = Date.now();
    state.shiftActive = true;
};
const resetStateOnShiftEnd = () => {
    state.shiftActive = false;
    state.shiftStartTime = null;
    state.tables = [];
    state.orderHistory = [];
    state.activeWaiters = [];
};

app.use(cors());
app.use(express.json());

const emitStateUpdate = () => io.emit('state_update', state);
io.on('connection', (socket) => {
  console.log('Клиент подключен по WebSocket');
  socket.emit('state_update', state);
  socket.on('disconnect', () => console.log('Клиент отключен'));
});

// --- API Маршруты ---
app.get('/api/state', (req, res) => res.json(state));

async function isValidManagerKey(managerKey) {
    if (!managerKey || typeof managerKey !== 'string') return false;
    try {
        const keyDocRef = db.collection('managerKeys').doc(managerKey);
        const doc = await keyDocRef.get();
        return doc.exists;
    } catch (error) {
        console.error("Ошибка при проверке ключа в Firestore:", error);
        return false;
    }
}

app.post('/api/auth/manager', async (req, res) => {
    try {
        const { managerKey } = req.body;
        const isValid = await isValidManagerKey(managerKey);
        if (isValid) {
            const token = jwt.sign({ role: 'manager' }, JWT_SECRET, { expiresIn: '8h' });
            res.json({ success: true, token });
        } else {
            res.status(403).json({ success: false, message: 'Неверный ключ доступа' });
        }
    } catch (error) {
        console.error("Критическая ошибка в /api/auth/manager:", error);
        res.status(500).json({ success: false, message: 'Ошибка на сервере' });
    }
});

app.post('/api/shift/start', (req, res) => {
  if (!state.shiftActive) {
    resetStateOnShiftStart();
    emitStateUpdate();
  }
  res.sendStatus(200);
});

app.post('/api/shift/end', async (req, res) => {
    try {
        const { managerKey, duration } = req.body;
        if (!state.shiftActive) return res.status(400).json({ message: 'Смена не активна' });
        const isValid = await isValidManagerKey(managerKey);
        if (isValid) {
            const totalRevenue = state.orderHistory.reduce((acc, order) => acc + order.total, 0);
            state.shiftHistory.unshift({
                id: `shift-${state.shiftStartTime}`, startTime: state.shiftStartTime, endTime: Date.now(),
                duration, orders: state.orderHistory, totalRevenue, waiters: state.activeWaiters
            });
            resetStateOnShiftEnd();
            emitStateUpdate();
            res.status(200).json({ success: true });
        } else {
            res.status(403).json({ success: false, message: 'Неверный ключ доступа' });
        }
    } catch (error) {
        console.error("Критическая ошибка в /api/shift/end:", error);
        res.status(500).json({ success: false, message: 'Ошибка на сервере' });
    }
});

app.post('/api/waiter/login', (req, res) => {
    const { name } = req.body;
    if (name && !state.activeWaiters.includes(name)) {
        state.activeWaiters.push(name);
        emitStateUpdate();
    }
    res.sendStatus(200);
});

// --- УПРАВЛЕНИЕ СТОЛАМИ И ЗАКАЗАМИ ---
app.post('/api/tables', (req, res) => {
  const { name } = req.body;
  if (!name) return res.status(400).json({ message: 'Название стола не указано' });
  const newTable = { id: `table-${Date.now()}`, name, orderItems: [], discount: null, createdAt: Date.now() };
  state.tables.push(newTable);
  emitStateUpdate();
  res.status(201).json(newTable);
});

app.put('/api/tables/:id/order', (req, res) => {
    const { id } = req.params;
    const { orderItems } = req.body;
    const tableIndex = state.tables.findIndex(t => t.id === id);
    if (tableIndex > -1) {
        state.tables[tableIndex].orderItems = orderItems;
        emitStateUpdate();
        res.sendStatus(200);
    } else {
        res.status(404).json({ message: "Стол не найден" });
    }
});

app.put('/api/tables/:id/discount', (req, res) => {
    const { id } = req.params;
    const { type, value } = req.body;
    const tableIndex = state.tables.findIndex(t => t.id === id);

    if (tableIndex > -1) {
        const table = state.tables[tableIndex];
        const subtotal = table.orderItems.reduce((acc, item) => acc + item.product.price * item.quantity, 0);
        if (type === 'fixed' && value > subtotal) {
            return res.status(400).json({ message: `Скидка не может быть больше суммы заказа (${subtotal} руб.)` });
        }
        if (type === 'percentage' && value > 100) {
            return res.status(400).json({ message: 'Процентная скидка не может быть больше 100%' });
        }
        state.tables[tableIndex].discount = { type, value };
        emitStateUpdate();
        res.sendStatus(200);
    } else {
        res.status(404).json({ message: "Стол не найден" });
    }
});

app.delete('/api/tables/:id/discount', (req, res) => {
    const { id } = req.params;
    const tableIndex = state.tables.findIndex(t => t.id === id);
    if (tableIndex > -1) {
        state.tables[tableIndex].discount = null;
        emitStateUpdate();
        res.sendStatus(200);
    } else {
        res.status(404).json({ message: "Стол не найден" });
    }
});

app.post('/api/orders/complete', (req, res) => {
    const { tableId, waiterName } = req.body;
    const table = state.tables.find(t => t.id === tableId);
    if (table) {
        const { subtotal, total, discountAmount } = calculateTotal(table.orderItems, table.discount);
        const completedOrder = {
            id: `order-${Date.now()}`, tableName: table.name, orderItems: table.orderItems, discount: table.discount,
            subtotal, total, discountAmount, completedAt: Date.now(), waiterName,
        };
        state.orderHistory.unshift(completedOrder);
        state.tables = state.tables.filter(t => t.id !== tableId);
        emitStateUpdate();
        res.sendStatus(200);
    } else {
        res.status(404).json({ message: "Стол не найден" });
    }
});

// --- Оставшиеся маршруты ---
app.post('/api/menu', async (req, res) => {
    // ... ваша логика
});
app.delete('/api/menu/:type/:id', async (req, res) => {
    // ... ваша логика
});
app.delete('/api/shift/:id', (req, res) => {
    // ... ваша логика
});

// --- ФУНКЦИЯ ЗАПУСКА СЕРВЕРА ---
const startServer = async () => {
    try {
        const menuDoc = await menuRef.get();
        if (menuDoc.exists) {
            state.menu = menuDoc.data().menuData;
            console.log('✅ Меню успешно загружено из Firestore.');
        } else {
            console.warn('⚠️ Документ меню не найден в Firestore. Запустите `npm run seed:menu -w server` для его создания.');
        }

        // Этот блок будет работать только в продакшн-среде на Render
        if (process.env.NODE_ENV === 'production') {
            // Отдаем статичные файлы собранного клиента (React)
            app.use(express.static(path.join(__dirname, '..', 'client', 'dist')));

            // На все остальные запросы отдаем index.html, чтобы работал роутинг на стороне клиента
            app.get('*', (req, res) => {
                res.sendFile(path.resolve(__dirname, '..', 'client', 'dist', 'index.html'));
            });
        }

        server.listen(PORT, () => {
            // Render использует переменную PORT, поэтому порт будет назначен автоматически
            console.log(`✅ Сервер запущен на порту ${PORT}`);
        });
    } catch (error) {
        console.error("❌ Не удалось запустить сервер:", error);
        process.exit(1);
    }
};

startServer();