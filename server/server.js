const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');
const jwt = require('jsonwebtoken');
const { createDatabase, DEFAULT_MENU } = require('./db');

const JWT_SECRET = process.env.JWT_SECRET || 'waiter-pos-dev-secret-change-in-production';
const SUPER_ADMIN_KEY = process.env.SUPER_ADMIN_KEY || 'admin-master-key';
const DEMO_MANAGER_KEY = process.env.DEMO_MANAGER_KEY || 'demo-manager';
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';
const PORT = process.env.PORT || 5000;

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

function summarizeVenue(venue) {
  const totalRevenue = venue.state.shiftHistory.reduce(
    (acc, s) => acc + (s.totalRevenue || 0),
    0
  );
  const currentShiftRevenue = venue.state.orderHistory.reduce(
    (acc, o) => acc + (o.total || 0),
    0
  );
  return {
    slug: venue.slug,
    name: venue.name,
    currency: venue.currency,
    status: venue.status,
    plan: venue.plan,
    expiresAt: venue.expiresAt,
    isExpired: venue.expiresAt < Date.now(),
    createdAt: venue.createdAt,
    stats: {
      shiftActive: venue.state.shiftActive,
      activeTables: venue.state.tables.length,
      activeWaiters: venue.state.activeWaiters.length,
      completedShifts: venue.state.shiftHistory.length,
      totalRevenue: totalRevenue + currentShiftRevenue,
    },
  };
}

function createServerApp(options = {}) {
  const store = options.store || createDatabase(options.dbPath);
  const superAdminKey = options.superAdminKey || SUPER_ADMIN_KEY;
  const demoManagerKey = options.demoManagerKey || DEMO_MANAGER_KEY;

  if (options.seedDemo !== false) {
    store.seedDemoIfEmpty(demoManagerKey);
  }

  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin: CORS_ORIGIN,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    },
  });

  app.use(cors({ origin: CORS_ORIGIN }));
  app.use(express.json());

  const emitVenueState = (slug, state) => {
    io.to(`venue:${slug}`).emit('state_update', state);
  };

  io.on('connection', (socket) => {
    const joinVenue = (slug) => {
      if (!slug || typeof slug !== 'string') return;
      for (const room of socket.rooms) {
        if (room.startsWith('venue:')) socket.leave(room);
      }
      const venue = store.getVenue(slug);
      if (!venue || venue.status !== 'active' || venue.expiresAt < Date.now()) {
        return;
      }
      socket.join(`venue:${slug}`);
      socket.emit('state_update', venue.state);
    };

    if (socket.handshake.query?.venue) {
      joinVenue(String(socket.handshake.query.venue));
    }

    socket.on('join_venue', (slug) => joinVenue(slug));
  });

  // --- Auth Middlewares ---
  function requireSuperAdmin(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Требуется авторизация супер-админа' });
    }
    try {
      const payload = jwt.verify(authHeader.slice(7), JWT_SECRET);
      if (payload.role !== 'superadmin') {
        return res.status(403).json({ message: 'Недостаточно прав' });
      }
      req.user = payload;
      return next();
    } catch {
      return res.status(401).json({ message: 'Недействительный токен' });
    }
  }

  function requireActiveVenue(req, res, next) {
    const { slug } = req.params;
    const venue = store.getVenue(slug);
    if (!venue) {
      return res.status(404).json({ message: 'Заведение не найдено' });
    }
    if (venue.status !== 'active') {
      return res.status(403).json({
        code: 'VENUE_SUSPENDED',
        message: 'Доступ к заведению приостановлен. Свяжитесь с администратором.',
      });
    }
    if (venue.expiresAt < Date.now()) {
      return res.status(402).json({
        code: 'SUBSCRIPTION_EXPIRED',
        message: 'Срок подписки истёк. Продлите доступ для продолжения работы.',
      });
    }
    req.venue = venue;
    return next();
  }

  function requireVenueManager(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Требуется авторизация менеджера' });
    }
    try {
      const payload = jwt.verify(authHeader.slice(7), JWT_SECRET);
      const isAllowed =
        payload.role === 'superadmin' ||
        (payload.role === 'manager' && payload.venueSlug === req.params.slug);
      if (!isAllowed) {
        return res.status(403).json({ message: 'Нет доступа к этому заведению' });
      }
      req.user = payload;
      return next();
    } catch {
      return res.status(401).json({ message: 'Недействительный или просроченный токен' });
    }
  }

  // --- Health ---
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      mode: 'sqlite-saas',
      venuesCount: store.listVenues().length,
    });
  });

  // --- Super Admin Routes ---
  app.post('/api/admin/login', (req, res) => {
    const { adminKey } = req.body || {};
    if (typeof adminKey === 'string' && adminKey.trim() === superAdminKey) {
      const token = jwt.sign({ role: 'superadmin' }, JWT_SECRET, { expiresIn: '12h' });
      return res.json({ success: true, token });
    }
    return res.status(403).json({ success: false, message: 'Неверный ключ супер-админа' });
  });

  app.get('/api/admin/venues', requireSuperAdmin, (req, res) => {
    const venues = store.listVenues().map(summarizeVenue);
    return res.json({ venues });
  });

  app.post('/api/admin/venues', requireSuperAdmin, (req, res) => {
    try {
      const { name, slug, currency, plan, days, managerKey, includeDefaultMenu } = req.body || {};
      const { venue, managerKey: generatedKey } = store.createVenue({
        name,
        slug,
        currency: currency || '₽',
        plan: plan || 'pro',
        days: Number(days) || 30,
        managerKey,
        includeDefaultMenu: includeDefaultMenu !== false,
      });
      return res.status(201).json({
        venue: summarizeVenue(venue),
        managerKey: generatedKey,
      });
    } catch (error) {
      return res.status(400).json({ message: error.message });
    }
  });

  app.patch('/api/admin/venues/:slug', requireSuperAdmin, (req, res) => {
    const result = store.updateVenue(req.params.slug, req.body || {});
    if (!result) {
      return res.status(404).json({ message: 'Заведение не найдено' });
    }
    return res.json({
      venue: summarizeVenue(result.venue),
      newManagerKey: result.newManagerKey,
    });
  });

  app.delete('/api/admin/venues/:slug', requireSuperAdmin, (req, res) => {
    const deleted = store.deleteVenue(req.params.slug);
    if (!deleted) {
      return res.status(404).json({ message: 'Заведение не найдено' });
    }
    return res.sendStatus(200);
  });

  // --- Public Self-Serve Trial Onboarding & Venue Info ---
  app.post('/api/venues/register', (req, res) => {
    try {
      const { name, slug, currency, managerKey } = req.body || {};
      const { venue, managerKey: createdKey } = store.createVenue({
        name,
        slug,
        currency: currency || '₽',
        plan: 'trial',
        days: 7,
        managerKey,
        includeDefaultMenu: true,
      });
      return res.status(201).json({
        venue: summarizeVenue(venue),
        managerKey: createdKey,
      });
    } catch (error) {
      return res.status(400).json({ message: error.message });
    }
  });

  app.get('/api/venues/:slug/info', (req, res) => {
    const venue = store.getVenue(req.params.slug);
    if (!venue) {
      return res.status(404).json({ message: 'Заведение не найдено' });
    }
    return res.json({
      slug: venue.slug,
      name: venue.name,
      currency: venue.currency,
      status: venue.status,
      plan: venue.plan,
      expiresAt: venue.expiresAt,
      isExpired: venue.expiresAt < Date.now(),
    });
  });

  // --- Tenant-Scoped POS Routes (/api/v/:slug/...) ---
  const tenantRouter = express.Router({ mergeParams: true });
  tenantRouter.use(requireActiveVenue);

  tenantRouter.get('/state', (req, res) => {
    res.json(req.venue.state);
  });

  tenantRouter.post('/auth/manager', (req, res) => {
    const { managerKey } = req.body || {};
    if (store.verifyVenueManagerKey(req.venue.slug, managerKey)) {
      const token = jwt.sign(
        { role: 'manager', venueSlug: req.venue.slug },
        JWT_SECRET,
        { expiresIn: '12h' }
      );
      return res.json({ success: true, token });
    }
    return res.status(403).json({ success: false, message: 'Неверный ключ доступа' });
  });

  tenantRouter.post('/waiter/login', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) {
      return res.status(400).json({ message: 'Имя официанта не указано' });
    }
    const { state } = req.venue;
    if (!state.activeWaiters.includes(name)) {
      state.activeWaiters.push(name);
      store.saveVenueState(req.venue.slug, state);
      emitVenueState(req.venue.slug, state);
    }
    return res.sendStatus(200);
  });

  tenantRouter.post('/shift/start', (req, res) => {
    const { state } = req.venue;
    if (!state.shiftActive) {
      state.tables = [];
      state.orderHistory = [];
      state.activeWaiters = [];
      state.shiftStartTime = Date.now();
      state.shiftActive = true;
      store.saveVenueState(req.venue.slug, state);
      emitVenueState(req.venue.slug, state);
    }
    return res.sendStatus(200);
  });

  tenantRouter.post('/shift/end', (req, res) => {
    const { managerKey, duration } = req.body || {};
    const { state } = req.venue;
    if (!state.shiftActive) {
      return res.status(400).json({ message: 'Смена не активна' });
    }
    if (!store.verifyVenueManagerKey(req.venue.slug, managerKey)) {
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
    state.shiftActive = false;
    state.shiftStartTime = null;
    state.tables = [];
    state.orderHistory = [];
    state.activeWaiters = [];
    store.saveVenueState(req.venue.slug, state);
    emitVenueState(req.venue.slug, state);
    return res.status(200).json({ success: true });
  });

  tenantRouter.delete('/shift/:id', requireVenueManager, (req, res) => {
    const { state } = req.venue;
    const prev = state.shiftHistory.length;
    state.shiftHistory = state.shiftHistory.filter((s) => s.id !== req.params.id);
    if (state.shiftHistory.length === prev) {
      return res.status(404).json({ message: 'Смена не найдена' });
    }
    store.saveVenueState(req.venue.slug, state);
    emitVenueState(req.venue.slug, state);
    return res.sendStatus(200);
  });

  tenantRouter.post('/tables', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name) {
      return res.status(400).json({ message: 'Название стола не указано' });
    }
    const { state } = req.venue;
    const now = Date.now();
    const newTable = {
      id: `table-${now}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      orderItems: [],
      discount: null,
      createdAt: now,
    };
    state.tables.push(newTable);
    store.saveVenueState(req.venue.slug, state);
    emitVenueState(req.venue.slug, state);
    return res.status(201).json(newTable);
  });

  tenantRouter.delete('/tables/:id', (req, res) => {
    const { state } = req.venue;
    const table = state.tables.find((t) => t.id === req.params.id);
    if (!table) {
      return res.status(404).json({ message: 'Стол не найден' });
    }
    if (table.orderItems.length > 0) {
      return res.status(400).json({ message: 'Нельзя удалить стол с активными позициями' });
    }
    state.tables = state.tables.filter((t) => t.id !== req.params.id);
    store.saveVenueState(req.venue.slug, state);
    emitVenueState(req.venue.slug, state);
    return res.sendStatus(200);
  });

  tenantRouter.put('/tables/:id/order', (req, res) => {
    const { orderItems } = req.body || {};
    if (!Array.isArray(orderItems)) {
      return res.status(400).json({ message: 'Некорректный формат заказа' });
    }
    const { state } = req.venue;
    const idx = state.tables.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ message: 'Стол не найден' });
    }
    state.tables[idx].orderItems = orderItems;
    store.saveVenueState(req.venue.slug, state);
    emitVenueState(req.venue.slug, state);
    return res.sendStatus(200);
  });

  tenantRouter.put('/tables/:id/discount', (req, res) => {
    const { type, value } = req.body || {};
    const { state } = req.venue;
    const idx = state.tables.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ message: 'Стол не найден' });
    }
    if (type !== 'percentage' && type !== 'fixed') {
      return res.status(400).json({ message: 'Некорректный тип скидки' });
    }
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      return res.status(400).json({ message: 'Скидка должна быть положительным числом' });
    }
    const subtotal = state.tables[idx].orderItems.reduce(
      (acc, item) => acc + item.product.price * item.quantity,
      0
    );
    if (type === 'fixed' && numericValue > subtotal) {
      return res.status(400).json({
        message: `Скидка не может быть больше суммы заказа (${subtotal} ${req.venue.currency})`,
      });
    }
    if (type === 'percentage' && numericValue > 100) {
      return res.status(400).json({ message: 'Процентная скидка не может быть больше 100%' });
    }
    state.tables[idx].discount = { type, value: numericValue };
    store.saveVenueState(req.venue.slug, state);
    emitVenueState(req.venue.slug, state);
    return res.sendStatus(200);
  });

  tenantRouter.delete('/tables/:id/discount', (req, res) => {
    const { state } = req.venue;
    const idx = state.tables.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ message: 'Стол не найден' });
    }
    state.tables[idx].discount = null;
    store.saveVenueState(req.venue.slug, state);
    emitVenueState(req.venue.slug, state);
    return res.sendStatus(200);
  });

  tenantRouter.post('/orders/complete', (req, res) => {
    const { tableId, waiterName, paymentMethod } = req.body || {};
    const { state } = req.venue;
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
      paymentMethod: paymentMethod === 'card' ? 'card' : 'cash',
      completedAt: Date.now(),
      waiterName: waiterName || 'Неизвестно',
    };
    state.orderHistory.unshift(completedOrder);
    state.tables = state.tables.filter((t) => t.id !== tableId);
    store.saveVenueState(req.venue.slug, state);
    emitVenueState(req.venue.slug, state);
    return res.status(200).json(completedOrder);
  });

  tenantRouter.post('/menu', requireVenueManager, (req, res) => {
    const { type, parentId, name, price } = req.body || {};
    const trimmedName = typeof name === 'string' ? name.trim() : '';
    if (!trimmedName) {
      return res.status(400).json({ message: 'Название не указано' });
    }
    const { state } = req.venue;
    const idSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    if (type === 'category') {
      const newCategory = {
        id: `cat-${idSuffix}`,
        name: trimmedName,
        subcategories: [],
        products: [],
      };
      state.menu.push(newCategory);
      store.saveVenueState(req.venue.slug, state);
      emitVenueState(req.venue.slug, state);
      return res.status(201).json(newCategory);
    }

    if (type === 'subcategory') {
      const category = state.menu.find((c) => c.id === parentId);
      if (!category) {
        return res.status(404).json({ message: 'Категория не найдена' });
      }
      const newSub = { id: `sub-${idSuffix}`, name: trimmedName, products: [] };
      category.subcategories.push(newSub);
      store.saveVenueState(req.venue.slug, state);
      emitVenueState(req.venue.slug, state);
      return res.status(201).json(newSub);
    }

    if (type === 'product') {
      const numericPrice = Number(price);
      if (!Number.isFinite(numericPrice) || numericPrice < 0) {
        return res.status(400).json({ message: 'Цена должна быть неотрицательным числом' });
      }
      const newProduct = { id: `prod-${idSuffix}`, name: trimmedName, price: numericPrice };
      let container = state.menu.find((c) => c.id === parentId);
      if (!container) {
        for (const cat of state.menu) {
          const sub = cat.subcategories.find((s) => s.id === parentId);
          if (sub) {
            container = sub;
            break;
          }
        }
      }
      if (!container) {
        return res.status(404).json({ message: 'Родительская категория или подкатегория не найдена' });
      }
      container.products.push(newProduct);
      store.saveVenueState(req.venue.slug, state);
      emitVenueState(req.venue.slug, state);
      return res.status(201).json(newProduct);
    }

    return res.status(400).json({ message: 'Некорректный тип элемента меню' });
  });

  tenantRouter.delete('/menu/:type/:id', requireVenueManager, (req, res) => {
    const { type, id } = req.params;
    const { state } = req.venue;
    let removed = false;

    if (type === 'category') {
      const prev = state.menu.length;
      state.menu = state.menu.filter((c) => c.id !== id);
      removed = state.menu.length < prev;
    } else if (type === 'subcategory') {
      for (const cat of state.menu) {
        const prev = cat.subcategories.length;
        cat.subcategories = cat.subcategories.filter((s) => s.id !== id);
        if (cat.subcategories.length < prev) {
          removed = true;
          break;
        }
      }
    } else if (type === 'product') {
      for (const cat of state.menu) {
        const prevCat = cat.products.length;
        cat.products = cat.products.filter((p) => p.id !== id);
        if (cat.products.length < prevCat) {
          removed = true;
          break;
        }
        for (const sub of cat.subcategories) {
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
    store.saveVenueState(req.venue.slug, state);
    emitVenueState(req.venue.slug, state);
    return res.sendStatus(200);
  });

  app.use('/api/v/:slug', tenantRouter);

  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.join(__dirname, '..', 'client', 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(__dirname, '..', 'client', 'dist', 'index.html'));
    });
  }

  return { app, server, io, store };
}

const startServer = () => {
  const { server } = createServerApp();
  server.listen(PORT, () => {
    console.log(`Waiter POS SaaS Server running on http://localhost:${PORT}`);
    console.log(`Super-Admin key: "${SUPER_ADMIN_KEY}" | Demo venue slug: "demo" (manager key: "${DEMO_MANAGER_KEY}")`);
  });
};

if (require.main === module) {
  startServer();
}

module.exports = { createServerApp, calculateTotal, DEFAULT_MENU };
