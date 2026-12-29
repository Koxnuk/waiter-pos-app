const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createServerApp, calculateTotal } = require('./server');

describe('calculateTotal', () => {
  const sampleItems = [
    { product: { id: 'p1', name: 'Coffee', price: 150 }, quantity: 2 },
    { product: { id: 'p2', name: 'Steak', price: 700 }, quantity: 1 },
  ];

  it('calculates subtotal and total without discount', () => {
    const res = calculateTotal(sampleItems, null);
    assert.deepEqual(res, { subtotal: 1000, total: 1000, discountAmount: 0 });
  });

  it('applies percentage discount accurately', () => {
    const res = calculateTotal(sampleItems, { type: 'percentage', value: 15 });
    assert.deepEqual(res, { subtotal: 1000, total: 850, discountAmount: 150 });
  });

  it('applies fixed discount and clamps total to 0', () => {
    const res = calculateTotal(sampleItems, { type: 'fixed', value: 1500 });
    assert.deepEqual(res, { subtotal: 1000, total: 0, discountAmount: 1500 });
  });
});

describe('Waiter POS API (in-memory mode)', () => {
  let instance;
  let baseUrl;
  let managerToken;
  const demoKey = 'test-manager-key';

  before(async () => {
    instance = createServerApp({ db: null, demoManagerKey: demoKey });
    await instance.loadInitialData();
    await new Promise((resolve) => {
      instance.server.listen(0, () => {
        const { port } = instance.server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => {
      instance.io.close(() => resolve());
    });
  });

  it('GET /api/health returns ok in memory mode', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.mode, 'memory');
    assert.equal(body.shiftActive, false);
  });

  it('POST /api/auth/manager rejects invalid key and issues JWT for valid key', async () => {
    const badRes = await fetch(`${baseUrl}/api/auth/manager`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ managerKey: 'wrong-key' }),
    });
    assert.equal(badRes.status, 403);

    const okRes = await fetch(`${baseUrl}/api/auth/manager`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ managerKey: demoKey }),
    });
    assert.equal(okRes.status, 200);
    const data = await okRes.json();
    assert.equal(data.success, true);
    assert.ok(data.token);
    managerToken = data.token;
  });

  it('runs full shift, table, order, discount, and completion flow', async () => {
    // Start shift
    const startRes = await fetch(`${baseUrl}/api/shift/start`, { method: 'POST' });
    assert.equal(startRes.status, 200);

    // Waiter login
    const loginRes = await fetch(`${baseUrl}/api/waiter/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Alex' }),
    });
    assert.equal(loginRes.status, 200);

    // Create table
    const tableRes = await fetch(`${baseUrl}/api/tables`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Table 1' }),
    });
    assert.equal(tableRes.status, 201);
    const table = await tableRes.json();
    assert.equal(table.name, 'Table 1');

    // Reject completing empty order
    const emptyComplete = await fetch(`${baseUrl}/api/orders/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tableId: table.id, waiterName: 'Alex' }),
    });
    assert.equal(emptyComplete.status, 400);

    // Update order
    const orderRes = await fetch(`${baseUrl}/api/tables/${table.id}/order`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderItems: [{ product: { id: 'prod1', name: 'Кофе', price: 150 }, quantity: 2 }],
      }),
    });
    assert.equal(orderRes.status, 200);

    // Reject invalid discount (> 100%)
    const badDiscount = await fetch(`${baseUrl}/api/tables/${table.id}/discount`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'percentage', value: 150 }),
    });
    assert.equal(badDiscount.status, 400);

    // Apply valid discount (10%)
    const goodDiscount = await fetch(`${baseUrl}/api/tables/${table.id}/discount`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'percentage', value: 10 }),
    });
    assert.equal(goodDiscount.status, 200);

    // Complete order
    const completeRes = await fetch(`${baseUrl}/api/orders/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tableId: table.id, waiterName: 'Alex' }),
    });
    assert.equal(completeRes.status, 200);
    const completed = await completeRes.json();
    assert.equal(completed.subtotal, 300);
    assert.equal(completed.discountAmount, 30);
    assert.equal(completed.total, 270);

    // End shift
    const endRes = await fetch(`${baseUrl}/api/shift/end`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ managerKey: demoKey, duration: '00:15:00' }),
    });
    assert.equal(endRes.status, 200);

    const stateRes = await fetch(`${baseUrl}/api/state`);
    const state = await stateRes.json();
    assert.equal(state.shiftActive, false);
    assert.equal(state.shiftHistory.length, 1);
    assert.equal(state.shiftHistory[0].totalRevenue, 270);

    // Delete shift requires manager JWT
    const unauthDel = await fetch(`${baseUrl}/api/shift/${state.shiftHistory[0].id}`, {
      method: 'DELETE',
    });
    assert.equal(unauthDel.status, 401);

    const authDel = await fetch(`${baseUrl}/api/shift/${state.shiftHistory[0].id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(authDel.status, 200);
  });

  it('supports manager-authenticated menu CRUD (category, subcategory, product)', async () => {
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${managerToken}`,
    };

    // Unauthenticated rejected
    const unauth = await fetch(`${baseUrl}/api/menu`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'category', name: 'Desserts' }),
    });
    assert.equal(unauth.status, 401);

    // Create category
    const catRes = await fetch(`${baseUrl}/api/menu`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ type: 'category', name: 'Desserts' }),
    });
    assert.equal(catRes.status, 201);
    const cat = await catRes.json();

    // Create subcategory
    const subRes = await fetch(`${baseUrl}/api/menu`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ type: 'subcategory', parentId: cat.id, name: 'Cakes' }),
    });
    assert.equal(subRes.status, 201);
    const sub = await subRes.json();

    // Create product inside subcategory
    const prodRes = await fetch(`${baseUrl}/api/menu`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ type: 'product', parentId: sub.id, name: 'Cheesecake', price: 320 }),
    });
    assert.equal(prodRes.status, 201);
    const prod = await prodRes.json();

    // Delete product, subcategory, category
    const delProd = await fetch(`${baseUrl}/api/menu/product/${prod.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(delProd.status, 200);

    const delSub = await fetch(`${baseUrl}/api/menu/subcategory/${sub.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(delSub.status, 200);

    const delCat = await fetch(`${baseUrl}/api/menu/category/${cat.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(delCat.status, 200);
  });
});
