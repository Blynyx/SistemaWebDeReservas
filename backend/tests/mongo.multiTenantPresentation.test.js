import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'mongo-multitenant-31b2-secret';

const TEST_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/?replicaSet=rs0';
const TEST_DB_NAME = 'reservas_multitenant_31b2_test';

const { closeMongo, connectMongo, getMongoDb } = await import(
  '../src/database/mongodb/client.js'
);
const { ensureIndexes } = await import('../src/database/mongodb/indexes.js');
const {
  BELLEZA_NOVA_SEED_CONFIG,
  PRESENTATION_SEED_CONFIG,
  seedDemoData,
} = await import('../src/database/mongodb/scripts/seedDemo.js');
const { default: app } = await import('../src/app.js');

describe('Multi-Tenant Isolation: Centro Médico San Rafael vs Studio Belleza Nova (Etapa 31B-2)', () => {
  let server;
  let baseUrl;
  let srAdmin;
  let bnAdmin;
  let srPro;
  let bnPro;
  let srClient;
  let bnClient;

  async function api(path, { method = 'GET', headers, body } = {}) {
    const res = await fetch(`${baseUrl}/api/v1${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, data: text ? JSON.parse(text) : null };
  }

  async function login(slug, email, password) {
    const res = await api('/auth/login', {
      method: 'POST',
      body: { organizationSlug: slug, email, password },
    });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    return { Authorization: `Bearer ${res.data.token}` };
  }

  before(async () => {
    await connectMongo({ uri: TEST_URI, dbName: TEST_DB_NAME });
    await getMongoDb().dropDatabase();
    await ensureIndexes(getMongoDb());
    await seedDemoData();

    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    srAdmin = await login(
      PRESENTATION_SEED_CONFIG.organizationSlug,
      PRESENTATION_SEED_CONFIG.admin.email,
      PRESENTATION_SEED_CONFIG.admin.password
    );
    bnAdmin = await login(
      BELLEZA_NOVA_SEED_CONFIG.organizationSlug,
      BELLEZA_NOVA_SEED_CONFIG.admin.email,
      BELLEZA_NOVA_SEED_CONFIG.admin.password
    );
    srPro = await login(
      PRESENTATION_SEED_CONFIG.organizationSlug,
      PRESENTATION_SEED_CONFIG.professionals[0].email,
      PRESENTATION_SEED_CONFIG.professionals[0].password
    );
    bnPro = await login(
      BELLEZA_NOVA_SEED_CONFIG.organizationSlug,
      BELLEZA_NOVA_SEED_CONFIG.professionals[0].email,
      BELLEZA_NOVA_SEED_CONFIG.professionals[0].password
    );
    srClient = await login(
      PRESENTATION_SEED_CONFIG.organizationSlug,
      PRESENTATION_SEED_CONFIG.clients[0].email,
      PRESENTATION_SEED_CONFIG.clients[0].password
    );
    bnClient = await login(
      BELLEZA_NOVA_SEED_CONFIG.organizationSlug,
      BELLEZA_NOVA_SEED_CONFIG.clients[0].email,
      BELLEZA_NOVA_SEED_CONFIG.clients[0].password
    );
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await getMongoDb().dropDatabase();
    await closeMongo();
  });

  it('ADMIN de San Rafael y ADMIN de Belleza Nova están aislados en listados y accesos directos por ID (404)', async () => {
    const srServices = (await api('/services', { headers: srAdmin })).data.services;
    const bnServices = (await api('/services', { headers: bnAdmin })).data.services;
    assert.equal(srServices.length, 4);
    assert.equal(bnServices.length, 6);
    assert.ok(srServices.every((s) => !bnServices.some((b) => b.id === s.id)));

    const srPros = (await api('/professionals', { headers: srAdmin })).data.professionals;
    const bnPros = (await api('/professionals', { headers: bnAdmin })).data.professionals;
    assert.equal(srPros.length, 2);
    assert.equal(bnPros.length, 3);
    assert.ok(srPros.every((p) => !bnPros.some((b) => b.id === p.id)));

    const srClients = (await api('/clients', { headers: srAdmin })).data.clients;
    const bnClients = (await api('/clients', { headers: bnAdmin })).data.clients;
    assert.equal(srClients.length, 4);
    assert.equal(bnClients.length, 6);

    const srApts = (await api('/appointments', { headers: srAdmin })).data.appointments;
    const bnApts = (await api('/appointments', { headers: bnAdmin })).data.appointments;
    assert.equal(srApts.length, 11);
    assert.equal(bnApts.length, 15);

    // Accesos directos cross-tenant deben responder 404 en ambas direcciones
    assert.equal((await api(`/services/${bnServices[0].id}`, { headers: srAdmin })).status, 404);
    assert.equal((await api(`/professionals/${bnPros[0].id}`, { headers: srAdmin })).status, 404);
    assert.equal((await api(`/clients/${bnClients[0].id}`, { headers: srAdmin })).status, 404);
    assert.equal((await api(`/appointments/${bnApts[0].id}`, { headers: srAdmin })).status, 404);

    assert.equal((await api(`/services/${srServices[0].id}`, { headers: bnAdmin })).status, 404);
    assert.equal((await api(`/professionals/${srPros[0].id}`, { headers: bnAdmin })).status, 404);
    assert.equal((await api(`/clients/${srClients[0].id}`, { headers: bnAdmin })).status, 404);
    assert.equal((await api(`/appointments/${srApts[0].id}`, { headers: bnAdmin })).status, 404);
  });

  it('Dashboard y disponibilidad muestran exclusivamente datos de su propia organización', async () => {
    const srDash = await api('/dashboard', { headers: srAdmin });
    const bnDash = await api('/dashboard', { headers: bnAdmin });
    assert.equal(srDash.status, 200);
    assert.equal(bnDash.status, 200);

    assert.equal(srDash.data.activeResources.services, 4);
    assert.equal(srDash.data.activeResources.professionals, 2);
    assert.equal(srDash.data.activeResources.clients, 4);

    assert.equal(bnDash.data.activeResources.services, 6);
    assert.equal(bnDash.data.activeResources.professionals, 3);
    assert.equal(bnDash.data.activeResources.clients, 6);

    assert.ok(!JSON.stringify(srDash.data).includes('Coloración'));
    assert.ok(!JSON.stringify(bnDash.data).includes('Evaluación Cardiológica'));

    // Disponibilidad con serviceId de otra organización -> 404
    const srServices = (await api('/services', { headers: srAdmin })).data.services;
    const bnServices = (await api('/services', { headers: bnAdmin })).data.services;

    const crossAvail1 = await api(
      `/availability?serviceId=${bnServices[0].id}&date=2030-06-10`,
      { headers: srAdmin }
    );
    assert.equal(crossAvail1.status, 404);

    const crossAvail2 = await api(
      `/availability?serviceId=${srServices[0].id}&date=2030-06-10`,
      { headers: bnAdmin }
    );
    assert.equal(crossAvail2.status, 404);
  });

  it('Clientes y profesionales solo acceden a sus propias citas y notificaciones dentro de su organización', async () => {
    const srClientApts = (await api('/me/client/appointments', { headers: srClient })).data
      .appointments;
    const bnClientApts = (await api('/me/client/appointments', { headers: bnClient })).data
      .appointments;
    assert.ok(srClientApts.length > 0);
    assert.ok(bnClientApts.length > 0);
    assert.ok(srClientApts.every((a) => !bnClientApts.some((b) => b.id === a.id)));
    assert.ok(!JSON.stringify(srClientApts).includes('Camila Flores'));
    assert.ok(!JSON.stringify(bnClientApts).includes('Dra. Ana Torres'));

    // Cliente de San Rafael no puede cancelar cita de Belleza Nova (404)
    const crossCancel = await api(`/me/client/appointments/${bnClientApts[0].id}/cancel`, {
      method: 'PATCH',
      headers: srClient,
    });
    assert.equal(crossCancel.status, 404);

    // Profesional de Belleza Nova no ve citas de San Rafael ni puede marcar notificaciones ajenas
    const srProApts = (await api('/me/professional/appointments', { headers: srPro })).data
      .appointments;
    const bnProApts = (await api('/me/professional/appointments', { headers: bnPro })).data
      .appointments;
    assert.ok(srProApts.length > 0);
    assert.ok(bnProApts.length > 0);
    assert.ok(srProApts.every((a) => !bnProApts.some((b) => b.id === a.id)));

    const srNotifs = (await api('/me/notifications', { headers: srPro })).data.notifications;
    assert.ok(srNotifs.length > 0);
    const crossNotifPatch = await api(`/me/notifications/${srNotifs[0].id}`, {
      method: 'PATCH',
      headers: bnPro,
      body: { isRead: true },
    });
    assert.equal(crossNotifPatch.status, 404);
  });
});
