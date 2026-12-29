const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createServerApp, calculateTotal } = require('./server');

describe('calculateTotal', () => {
  const sampleItems = [
    { product: { id: 'p1', name: 'Coffee', price: 150 }, quantity: 2 },
    { product: { id: 'p2', name: 'Steak', price: 700 }, quantity: 1 },
  ];

  it('calculates subtotal and total without discount', () => {
    assert.deepEqual(calculateTotal(sampleItems, null), {
      subtotal: 1000,
      total: 1000,
      discountAmount: 0,
    });
  });

  it('applies percentage discount accurately', () => {
    assert.deepEqual(calculateTotal(sampleItems, { type: 'percentage', value: 15 }), {
      subtotal: 1000,
      total: 850,
      discountAmount: 150,
    });
  });

  it('applies fixed discount and clamps total to 0', () => {
    assert.deepEqual(calculateTotal(sampleItems, { type: 'fixed', value: 1500 }), {
      subtotal: 1000,
      total: 0,
      discountAmount: 1500,
    });
  });
});

describe('Multi-Tenant SaaS POS API (SQLite)', () => {
  let instance;
  let baseUrl;
  let adminToken;
  const adminKey = 'test-super-admin';

  before(async () => {
    instance = createServerApp({
      dbPath: ':memory:',
      superAdminKey: adminKey,
      demoManagerKey: 'demo-key',
    });
    await new Promise((resolve) => {
      instance.server.listen(0, () => {
        const { port } = instance.server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => instance.io.close(() => resolve()));
    instance.store.close();
  });

  it('GET /api/health returns sqlite-saas mode with seeded demo venue', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.status, 'ok');
    assert.equal(data.mode, 'sqlite-saas');
    assert.equal(data.venuesCount, 1);
  });

  it('Super-Admin login, venue provisioning, suspension, and renewal', async () => {
    const badLogin = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminKey: 'wrong' }),
    });
    assert.equal(badLogin.status, 403);

    const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminKey }),
    });
    assert.equal(loginRes.status, 200);
    adminToken = (await loginRes.json()).token;
    assert.ok(adminToken);

    // Create a paid client venue
    const createRes = await fetch(`${baseUrl}/api/admin/venues`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        name: 'Cafe Luna',
        slug: 'cafe-luna',
        currency: 'AED',
        plan: 'pro',
        days: 30,
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.venue.slug, 'cafe-luna');
    assert.equal(created.venue.currency, 'AED');
    assert.ok(created.managerKey);

    // Suspend venue -> POS access blocked with 403
    const suspendRes = await fetch(`${baseUrl}/api/admin/venues/cafe-luna`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status: 'suspended' }),
    });
    assert.equal(suspendRes.status, 200);

    const blockedState = await fetch(`${baseUrl}/api/v/cafe-luna/state`);
    assert.equal(blockedState.status, 403);

    // Expire venue -> POS access blocked with 402
    await fetch(`${baseUrl}/api/admin/venues/cafe-luna`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status: 'active', expiresAt: Date.now() - 1000 }),
    });
    const expiredState = await fetch(`${baseUrl}/api/v/cafe-luna/state`);
    assert.equal(expiredState.status, 402);

    // Renew +30 days -> POS access restored
    await fetch(`${baseUrl}/api/admin/venues/cafe-luna`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ extendDays: 30 }),
    });
    const activeState = await fetch(`${baseUrl}/api/v/cafe-luna/state`);
    assert.equal(activeState.status, 200);
  });

  it('supports self-serve 7-day trial registration and strict tenant isolation', async () => {
    const regRes = await fetch(`${baseUrl}/api/venues/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Bistro Nova',
        slug: 'bistro-nova',
        currency: 'BYN',
        managerKey: 'nova-secret',
      }),
    });
    assert.equal(regRes.status, 201);
    const regData = await regRes.json();
    assert.equal(regData.venue.plan, 'trial');

    // Auth as Bistro Nova manager
    const authRes = await fetch(`${baseUrl}/api/v/bistro-nova/auth/manager`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ managerKey: 'nova-secret' }),
    });
    assert.equal(authRes.status, 200);
    const novaToken = (await authRes.json()).token;

    // Bistro Nova manager CANNOT modify Demo venue's menu (403)
    const crossTenant = await fetch(`${baseUrl}/api/v/demo/menu`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${novaToken}`,
      },
      body: JSON.stringify({ type: 'category', name: 'Hacked' }),
    });
    assert.equal(crossTenant.status, 403);

    // Bistro Nova manager CAN modify Bistro Nova's menu (201)
    const ownMenu = await fetch(`${baseUrl}/api/v/bistro-nova/menu`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${novaToken}`,
      },
      body: JSON.stringify({ type: 'category', name: 'Desserts' }),
    });
    assert.equal(ownMenu.status, 201);

    // Demo venue does NOT see Bistro Nova's category
    const demoState = await (await fetch(`${baseUrl}/api/v/demo/state`)).json();
    assert.equal(demoState.menu.some((c) => c.name === 'Desserts'), false);
  });

  it('runs complete tenant POS workflow with card payment and shift archival', async () => {
    const authRes = await fetch(`${baseUrl}/api/v/demo/auth/manager`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ managerKey: 'demo-key' }),
    });
    const managerToken = (await authRes.json()).token;

    await fetch(`${baseUrl}/api/v/demo/shift/start`, { method: 'POST' });
    await fetch(`${baseUrl}/api/v/demo/waiter/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Alex' }),
    });

    const table = await (
      await fetch(`${baseUrl}/api/v/demo/tables`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Table 5' }),
      })
    ).json();

    await fetch(`${baseUrl}/api/v/demo/tables/${table.id}/order`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderItems: [{ product: { id: 'prod1', name: 'Кофе', price: 150 }, quantity: 2 }],
      }),
    });

    await fetch(`${baseUrl}/api/v/demo/tables/${table.id}/discount`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'percentage', value: 10 }),
    });

    const completed = await (
      await fetch(`${baseUrl}/api/v/demo/orders/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tableId: table.id,
          waiterName: 'Alex',
          paymentMethod: 'card',
        }),
      })
    ).json();
    assert.equal(completed.total, 270);
    assert.equal(completed.paymentMethod, 'card');

    const endRes = await fetch(`${baseUrl}/api/v/demo/shift/end`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ managerKey: 'demo-key', duration: '00:20:00' }),
    });
    assert.equal(endRes.status, 200);

    const state = await (await fetch(`${baseUrl}/api/v/demo/state`)).json();
    assert.equal(state.shiftHistory.length, 1);
    assert.equal(state.shiftHistory[0].totalRevenue, 270);

    const delShift = await fetch(
      `${baseUrl}/api/v/demo/shift/${state.shiftHistory[0].id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${managerToken}` },
      }
    );
    assert.equal(delShift.status, 200);
  });
});
