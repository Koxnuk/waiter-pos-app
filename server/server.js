const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const admin = require('firebase-admin');
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'waiter-pos-dev-secret-change-in-production';
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';
const PORT = process.env.PORT || 5000;
const DEMO_MANAGER_KEY = process.env.DEMO_MANAGER_KEY || 'demo-manager';

const DEFAULT_MENU = [
  {
    id: 'cat1',
    name: 'Напитки',
    products: [],
    subcategories: [
      {
        id: 'sub1',
        name: 'Горячие',
        products: [
          { id: 'prod1', name: 'Кофе', price: 150 },
          { id: 'prod2', name: 'Чай', price: 100 },
        ],
      },
      {
        id: 'sub2',
        name: 'Холодные',
        products: [
          { id: 'prod3', name: 'Лимонад', price: 120 },
          { id: 'prod4', name: 'Сок', price: 110 },
        ],
      },
    ],
  },
  {
    id: 'cat2',
    name: 'Основные блюда',
    products: [],
    subcategories: [
      {
        id: 'sub3',
        name: 'Супы',
        products: [{ id: 'prod5', name: 'Борщ', price: 250 }],
      },
      {
        id: 'sub4',
        name: 'Горячее',
        products: [
          { id: 'prod6', name: 'Стейк', price: 700 },
          { id: 'prod7', name: 'Паста', price: 450 },
        ],
      },
    ],
  },
  {
    id: 'cat3',
    name: 'Кальян',
    subcategories: [],
    products: [
      { id: 'prod8', name: 'Классический', price: 800 },
      { id: 'prod9', name: 'На грейпфруте', price: 1200 },
    ],
  },
];

function cloneDefaultMenu() {
  return JSON.parse(JSON.stringify(DEFAULT_MENU));
}

function calculateTotal(orderItems, discount) {
  const subtotal = orderItems.reduce(
    (acc, item) => acc + item.product.price * item.quantity,
    0
  );
  if (!discount) return { subtotal, total: subtotal, discountAmount: 0 };

  const discountAmount =
    discount.type === 'percentage'
      ? (subtotal * discount.value) / 100
      : discount.value;
  const total = Math.max(0, subtotal - discountAmount);
  return { subtotal, total, discountAmount };
}

function initFirebase() {
  if (process.env.USE_MEMORY_STORE === 'true') {
    return null;
  }

  let serviceAccount = null;

  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    try {
      serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    } catch (error) {
      console.error('Invalid FIREBASE_SERVICE_ACCOUNT JSON:', error.message);
      return null;
    }
  } else {
    const candidates = [
      path.join(__dirname, 'serviceAccountKey.json'),
      path.join(__dirname, '..', 'serviceAccountKey.json'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        serviceAccount = require(candidate);
        break;
      }
    }
  }

  if (!serviceAccount) {
    return null;
  }

  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
  }
  return admin.firestore();
}

function createServerApp(options = {}) {
  const db = options.db !== undefined ? options.db : initFirebase();
  const isMemoryMode = !db;
  const menuRef = db ? db.collection('appState').doc('menu') : null;
  const managerKey = options.demoManagerKey || DEMO_MANAGER_KEY;

  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin: CORS_ORIGIN,
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
    },
  });

  const state = {
    shiftActive: false,
    shiftStartTime: null,
    shiftHistory: [],
    activeWaiters: [],
    tables: [],
    menu: isMemoryMode ? cloneDefaultMenu() : [],
    orderHistory: [],
  };

  const persistMenu = async () => {
    if (menuRef) {
      await menuRef.set({ menuData: state.menu });
    }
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

  const emitStateUpdate = () => io.emit('state_update', state);

  app.use(cors({ origin: CORS_ORIGIN }));
  app.use(express.json());

  io.on('connection', (socket) => {
    socket.emit('state_update', state);
  });

  async function isValidManagerKey(key) {
    if (!key || typeof key !== 'string') return false;
    const trimmed = key.trim();
    if (!trimmed) return false;

    if (isMemoryMode) {
      return trimmed === managerKey;
    }

    try {
      const doc = await db.collection('managerKeys').doc(trimmed).get();
      return doc.exists;
    } catch (error) {
      console.error('Error verifying manager key in Firestore:', error);
      return false;
    }
  }

  function requireManager(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Требуется авторизация менеджера' });
    }
    const token = authHeader.slice(7);
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      if (payload.role !== 'manager') {
        return res.status(403).json({ message: 'Недостаточно прав доступа' });
      }
      req.user = payload;
      return next();
    } catch {
      return res.status(401).json({ message: 'Недействительный или просроченный токен' });
    }
  }

  // --- Health & State ---
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      mode: isMemoryMode ? 'memory' : 'firestore',
      shiftActive: state.shiftActive,
    });
  });

  app.get('/api/state', (req, res) => res.json(state));

  // --- Auth ---
  app.post('/api/auth/manager', async (req, res) => {
    try {
      const { managerKey: providedKey } = req.body || {};
      const isValid = await isValidManagerKey(providedKey);
      if (isValid) {
        const token = jwt.sign({ role: 'manager' }, JWT_SECRET, { expiresIn: '8h' });
        return res.json({ success: true, token });
      }
      return res.status(403).json({ success: false, message: 'Неверный ключ доступа' });
    } catch (error) {
      console.error('Error in /api/auth/manager:', error);
      return res.status(500).json({ success: false, message: 'Ошибка на сервере' });
    }
  });

  app.post('/api/waiter/login', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) {
      return res.status(400).json({ message: 'Имя официанта не указано' });
    }
    if (!state.activeWaiters.includes(name)) {
      state.activeWaiters.push(name);
      emitStateUpdate();
    }
    return res.sendStatus(200);
  });

  // --- Shifts ---
  app.post('/api/shift/start', (req, res) => {
    if (!state.shiftActive) {
      resetStateOnShiftStart();
      emitStateUpdate();
    }
    return res.sendStatus(200);
  });

  app.post('/api/shift/end', async (req, res) => {
    try {
      const { managerKey: providedKey, duration } = req.body || {};
      if (!state.shiftActive) {
        return res.status(400).json({ message: 'Смена не активна' });
      }
      const isValid = await isValidManagerKey(providedKey);
      if (!isValid) {
        return res.status(403).json({ success: false, message: 'Неверный ключ доступа' });
      }

      const totalRevenue = state.orderHistory.reduce((acc, order) => acc + order.total, 0);
      state.shiftHistory.unshift({
        id: `shift-${state.shiftStartTime}`,
        startTime: state.shiftStartTime,
        endTime: Date.now(),
        duration: typeof duration === 'string' ? duration : '00:00:00',
        orders: state.orderHistory,
        totalRevenue,
        waiters: state.activeWaiters,
      });
      resetStateOnShiftEnd();
      emitStateUpdate();
      return res.status(200).json({ success: true });
    } catch (error) {
      console.error('Error in /api/shift/end:', error);
      return res.status(500).json({ success: false, message: 'Ошибка на сервере' });
    }
  });

  app.delete('/api/shift/:id', requireManager, (req, res) => {
    const { id } = req.params;
    const prevLength = state.shiftHistory.length;
    state.shiftHistory = state.shiftHistory.filter((shift) => shift.id !== id);
    if (state.shiftHistory.length === prevLength) {
      return res.status(404).json({ message: 'Смена не найдена' });
    }
    emitStateUpdate();
    return res.sendStatus(200);
  });

  // --- Tables & Orders ---
  app.post('/api/tables', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) {
      return res.status(400).json({ message: 'Название стола не указано' });
    }
    const now = Date.now();
    const newTable = {
      id: `table-${now}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      orderItems: [],
      discount: null,
      createdAt: now,
    };
    state.tables.push(newTable);
    emitStateUpdate();
    return res.status(201).json(newTable);
  });

  app.put('/api/tables/:id/order', (req, res) => {
    const { id } = req.params;
    const { orderItems } = req.body || {};
    if (!Array.isArray(orderItems)) {
      return res.status(400).json({ message: 'Некорректный формат заказа' });
    }
    const tableIndex = state.tables.findIndex((t) => t.id === id);
    if (tableIndex === -1) {
      return res.status(404).json({ message: 'Стол не найден' });
    }
    state.tables[tableIndex].orderItems = orderItems;
    emitStateUpdate();
    return res.sendStatus(200);
  });

  app.put('/api/tables/:id/discount', (req, res) => {
    const { id } = req.params;
    const { type, value } = req.body || {};
    const tableIndex = state.tables.findIndex((t) => t.id === id);
    if (tableIndex === -1) {
      return res.status(404).json({ message: 'Стол не найден' });
    }

    if (type !== 'percentage' && type !== 'fixed') {
      return res.status(400).json({ message: 'Некорректный тип скидки' });
    }
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      return res.status(400).json({ message: 'Скидка должна быть положительным числом' });
    }

    const table = state.tables[tableIndex];
    const subtotal = table.orderItems.reduce(
      (acc, item) => acc + item.product.price * item.quantity,
      0
    );

    if (type === 'fixed' && numericValue > subtotal) {
      return res.status(400).json({
        message: `Скидка не может быть больше суммы заказа (${subtotal} руб.)`,
      });
    }
    if (type === 'percentage' && numericValue > 100) {
      return res
        .status(400)
        .json({ message: 'Процентная скидка не может быть больше 100%' });
    }

    state.tables[tableIndex].discount = { type, value: numericValue };
    emitStateUpdate();
    return res.sendStatus(200);
  });

  app.delete('/api/tables/:id/discount', (req, res) => {
    const { id } = req.params;
    const tableIndex = state.tables.findIndex((t) => t.id === id);
    if (tableIndex === -1) {
      return res.status(404).json({ message: 'Стол не найден' });
    }
    state.tables[tableIndex].discount = null;
    emitStateUpdate();
    return res.sendStatus(200);
  });

  app.post('/api/orders/complete', (req, res) => {
    const { tableId, waiterName } = req.body || {};
    const table = state.tables.find((t) => t.id === tableId);
    if (!table) {
      return res.status(404).json({ message: 'Стол не найден' });
    }
    if (!table.orderItems.length) {
      return res.status(400).json({ message: 'Нельзя завершить пустой заказ' });
    }
    const { subtotal, total, discountAmount } = calculateTotal(
      table.orderItems,
      table.discount
    );
    const completedOrder = {
      id: `order-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tableName: table.name,
      orderItems: table.orderItems,
      discount: table.discount,
      subtotal,
      total,
      discountAmount,
      completedAt: Date.now(),
      waiterName: waiterName || 'Неизвестно',
    };
    state.orderHistory.unshift(completedOrder);
    state.tables = state.tables.filter((t) => t.id !== tableId);
    emitStateUpdate();
    return res.status(200).json(completedOrder);
  });

  // --- Menu CRUD (Manager only) ---
  app.post('/api/menu', requireManager, async (req, res) => {
    try {
      const { type, parentId, name, price } = req.body || {};
      const trimmedName = typeof name === 'string' ? name.trim() : '';
      if (!trimmedName) {
        return res.status(400).json({ message: 'Название не указано' });
      }

      const idSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      if (type === 'category') {
        const newCategory = {
          id: `cat-${idSuffix}`,
          name: trimmedName,
          subcategories: [],
          products: [],
        };
        state.menu.push(newCategory);
        await persistMenu();
        emitStateUpdate();
        return res.status(201).json(newCategory);
      }

      if (type === 'subcategory') {
        const category = state.menu.find((c) => c.id === parentId);
        if (!category) {
          return res.status(404).json({ message: 'Категория не найдена' });
        }
        const newSubcategory = {
          id: `sub-${idSuffix}`,
          name: trimmedName,
          products: [],
        };
        category.subcategories.push(newSubcategory);
        await persistMenu();
        emitStateUpdate();
        return res.status(201).json(newSubcategory);
      }

      if (type === 'product') {
        const numericPrice = Number(price);
        if (!Number.isFinite(numericPrice) || numericPrice < 0) {
          return res.status(400).json({ message: 'Цена должна быть неотрицательным числом' });
        }
        const newProduct = {
          id: `prod-${idSuffix}`,
          name: trimmedName,
          price: numericPrice,
        };

        let parentContainer = state.menu.find((c) => c.id === parentId);
        if (!parentContainer) {
          for (const category of state.menu) {
            const sub = category.subcategories.find((s) => s.id === parentId);
            if (sub) {
              parentContainer = sub;
              break;
            }
          }
        }

        if (!parentContainer) {
          return res.status(404).json({ message: 'Родительская категория или подкатегория не найдена' });
        }

        parentContainer.products.push(newProduct);
        await persistMenu();
        emitStateUpdate();
        return res.status(201).json(newProduct);
      }

      return res.status(400).json({ message: 'Некорректный тип элемента меню' });
    } catch (error) {
      console.error('Error in POST /api/menu:', error);
      return res.status(500).json({ message: 'Ошибка при сохранении меню' });
    }
  });

  app.delete('/api/menu/:type/:id', requireManager, async (req, res) => {
    try {
      const { type, id } = req.params;
      let removed = false;

      if (type === 'category') {
        const prev = state.menu.length;
        state.menu = state.menu.filter((c) => c.id !== id);
        removed = state.menu.length < prev;
      } else if (type === 'subcategory') {
        for (const category of state.menu) {
          const prev = category.subcategories.length;
          category.subcategories = category.subcategories.filter((s) => s.id !== id);
          if (category.subcategories.length < prev) {
            removed = true;
            break;
          }
        }
      } else if (type === 'product') {
        for (const category of state.menu) {
          const prevCat = category.products.length;
          category.products = category.products.filter((p) => p.id !== id);
          if (category.products.length < prevCat) {
            removed = true;
            break;
          }
          for (const sub of category.subcategories) {
            const prevSub = sub.products.length;
            sub.products = sub.products.filter((p) => p.id !== id);
            if (sub.products.length < prevSub) {
              removed = true;
              break;
            }
          }
          if (removed) break;
        }
      } else {
        return res.status(400).json({ message: 'Некорректный тип элемента меню' });
      }

      if (!removed) {
        return res.status(404).json({ message: 'Элемент меню не найден' });
      }

      await persistMenu();
      emitStateUpdate();
      return res.sendStatus(200);
    } catch (error) {
      console.error('Error in DELETE /api/menu/:type/:id:', error);
      return res.status(500).json({ message: 'Ошибка при удалении элемента меню' });
    }
  });

  // Production static serving
  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.join(__dirname, '..', 'client', 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(__dirname, '..', 'client', 'dist', 'index.html'));
    });
  }

  const loadInitialData = async () => {
    if (menuRef) {
      const menuDoc = await menuRef.get();
      if (menuDoc.exists && Array.isArray(menuDoc.data().menuData)) {
        state.menu = menuDoc.data().menuData;
        console.log('Menu loaded from Firestore.');
      } else {
        console.warn(
          'Menu document not found in Firestore. Run `npm run seed:menu -w server` to initialize it.'
        );
      }
    } else {
      console.log(
        `Running in local in-memory mode (no Firebase credentials found). Demo manager key: "${managerKey}"`
      );
    }
  };

  return { app, server, io, state, loadInitialData, isMemoryMode };
}

const startServer = async () => {
  try {
    const { server, loadInitialData } = createServerApp();
    await loadInitialData();
    server.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
};

if (require.main === module) {
  startServer();
}

module.exports = { createServerApp, calculateTotal, DEFAULT_MENU };
