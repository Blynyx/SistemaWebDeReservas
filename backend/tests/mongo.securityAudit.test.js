import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'mongo-security-audit-31b4-secret';

const TEST_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/?replicaSet=rs0';
const TEST_DB_NAME = 'reservas_security_audit_31b4_test';

const { closeMongo, connectMongo, getMongoDb } = await import(
  '../src/database/mongodb/client.js'
);
const { ensureIndexes } = await import('../src/database/mongodb/indexes.js');
const { JWT_SECRET } = await import('../src/config/env.js');
const { default: app } = await import('../src/app.js');

function assertNoInternalMongoId(payload, label) {
  assert.ok(
    !JSON.stringify(payload).includes('"_id"'),
    `Respuesta pública de ${label} no debe exponer _id interno de MongoDB`
  );
}

describe('Etapa 31B-4 — Auditoría puntual de seguridad (JWT, cuentas desactivadas y _id)', () => {
  let server;
  let baseUrl;
  let orgId;
  let orgSlug;
  let adminHeaders;
  let adminUserId;

  async function api(path, { method = 'GET', headers, body } = {}) {
    const res = await fetch(`${baseUrl}/api/v1${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, data: text ? JSON.parse(text) : null };
  }

  async function login(email, password) {
    const res = await api('/auth/login', {
      method: 'POST',
      body: { organizationSlug: orgSlug, email, password },
    });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    return {
      headers: { Authorization: `Bearer ${res.data.token}` },
      user: res.data.user,
    };
  }

  before(async () => {
    await connectMongo({ uri: TEST_URI, dbName: TEST_DB_NAME });
    await getMongoDb().dropDatabase();
    await ensureIndexes(getMongoDb());

    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const ob = await api('/onboarding/organizations', {
      method: 'POST',
      body: {
        organizationName: 'Org Security Audit 31B4',
        adminEmail: 'admin@sec31b4.test',
        adminPassword: 'Password123!',
      },
    });
    assert.equal(ob.status, 201);
    orgId = ob.data.organization.id;
    orgSlug = ob.data.organization.slug;
    const session = await login('admin@sec31b4.test', 'Password123!');
    adminHeaders = session.headers;
    adminUserId = session.user.id;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await getMongoDb().dropDatabase();
    await closeMongo();
  });

  it('rechaza JWT inválido, malformado y expirado con HTTP 401', async () => {
    const missing = await api('/auth/me');
    assert.equal(missing.status, 401);

    const invalid = await api('/auth/me', {
      headers: { Authorization: 'Bearer token.invalido.firma' },
    });
    assert.equal(invalid.status, 401);

    const expiredToken = jwt.sign(
      { sub: adminUserId, organizationId: orgId, role: 'ADMIN' },
      JWT_SECRET,
      { expiresIn: -10 }
    );
    const expired = await api('/auth/me', {
      headers: { Authorization: `Bearer ${expiredToken}` },
    });
    assert.equal(expired.status, 401);
  });

  it('rechaza con 401 un JWT previamente emitido cuando la cuenta es desactivada', async () => {
    const createRec = await api('/receptionists', {
      method: 'POST',
      headers: adminHeaders,
      body: { email: 'recep.revoked@sec31b4.test', password: 'Password123!' },
    });
    assert.equal(createRec.status, 201);

    const recSession = await login('recep.revoked@sec31b4.test', 'Password123!');
    assert.equal((await api('/auth/me', { headers: recSession.headers })).status, 200);

    // Desactivar cuenta
    const deactivate = await api(`/receptionists/${createRec.data.id}/status`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: { isActive: false },
    });
    assert.equal(deactivate.status, 200);

    // El JWT previamente emitido deja de ser aceptado de inmediato
    assert.equal((await api('/auth/me', { headers: recSession.headers })).status, 401);
    assert.equal((await api('/dashboard', { headers: recSession.headers })).status, 401);
  });

  it('ningún endpoint público expone _id interno de MongoDB', async () => {
    const svc = (
      await api('/services', {
        method: 'POST',
        headers: adminHeaders,
        body: { name: 'Servicio Sec', durationMinutes: 30, priceMinorUnits: 3000 },
      })
    ).data;
    const pro = (
      await api('/professionals', {
        method: 'POST',
        headers: adminHeaders,
        body: { name: 'Pro Sec', email: 'pro@sec31b4.test' },
      })
    ).data;
    await api(`/professionals/${pro.id}/services`, {
      method: 'POST',
      headers: adminHeaders,
      body: { serviceId: svc.id },
    });
    await api(`/professionals/${pro.id}/schedules`, {
      method: 'POST',
      headers: adminHeaders,
      body: { dayOfWeek: 1, startTime: '09:00', endTime: '12:00' },
    });
    await api(`/professionals/${pro.id}/account`, {
      method: 'POST',
      headers: adminHeaders,
      body: { email: 'pro@sec31b4.test', password: 'Password123!' },
    });

    const cli = (
      await api('/clients', {
        method: 'POST',
        headers: adminHeaders,
        body: { name: 'Cli Sec', email: 'cli@sec31b4.test' },
      })
    ).data;
    await api(`/clients/${cli.id}/account`, {
      method: 'POST',
      headers: adminHeaders,
      body: { email: 'cli@sec31b4.test', password: 'Password123!' },
    });

    const proSession = await login('pro@sec31b4.test', 'Password123!');
    const cliSession = await login('cli@sec31b4.test', 'Password123!');

    const apt = await api('/me/client/appointments', {
      method: 'POST',
      headers: cliSession.headers,
      body: { professionalId: pro.id, serviceId: svc.id, startAt: '2030-06-10T09:00' },
    });
    assert.equal(apt.status, 201);

    const endpoints = [
      ['/auth/me', adminHeaders],
      ['/services', adminHeaders],
      ['/professionals', adminHeaders],
      ['/clients', adminHeaders],
      ['/appointments', adminHeaders],
      ['/dashboard?date=2030-06-10', adminHeaders],
      ['/me/client/appointments', cliSession.headers],
      ['/me/professional/appointments', proSession.headers],
      ['/me/notifications', cliSession.headers],
      ['/me/notifications', proSession.headers],
    ];

    for (const [path, headers] of endpoints) {
      const res = await api(path, { headers });
      assert.equal(res.status, 200, path);
      assertNoInternalMongoId(res.data, path);
    }
  });
});
