import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'mongo-dashboard-31b3-secret';

const TEST_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/?replicaSet=rs0';
const TEST_DB_NAME = 'reservas_dashboard_31b3_test';

const { closeMongo, connectMongo, getMongoDb } = await import(
  '../src/database/mongodb/client.js'
);
const { ensureIndexes } = await import('../src/database/mongodb/indexes.js');
const { default: app } = await import('../src/app.js');

describe('Etapa 31B-3 — Dashboard con filtros combinados en tiempo real', () => {
  let server;
  let baseUrl;
  let adminHeaders;
  let recepHeaders;
  let proHeaders;
  let clientHeaders;
  let otherAdminHeaders;

  const ids = {};
  const D1 = '2026-01-12'; // Monday (1)
  const D2 = '2026-01-13'; // Tuesday (2)
  const D3 = '2026-01-14'; // Wednesday (3)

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

    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    // Organización principal
    const ob1 = await api('/onboarding/organizations', {
      method: 'POST',
      body: {
        organizationName: 'Org Dashboard 31B3',
        adminEmail: 'admin@dash31b3.test',
        adminPassword: 'Password123!',
      },
    });
    assert.equal(ob1.status, 201);
    const slug1 = ob1.data.organization.slug;
    adminHeaders = await login(slug1, 'admin@dash31b3.test', 'Password123!');

    // Recepcionista
    assert.equal(
      (
        await api('/receptionists', {
          method: 'POST',
          headers: adminHeaders,
          body: { email: 'recep@dash31b3.test', password: 'Password123!' },
        })
      ).status,
      201
    );
    recepHeaders = await login(slug1, 'recep@dash31b3.test', 'Password123!');

    // 2 servicios activos
    const svc1 = (
      await api('/services', {
        method: 'POST',
        headers: adminHeaders,
        body: { name: 'Servicio Alpha', durationMinutes: 60, priceMinorUnits: 5000 },
      })
    ).data;
    const svc2 = (
      await api('/services', {
        method: 'POST',
        headers: adminHeaders,
        body: { name: 'Servicio Beta', durationMinutes: 60, priceMinorUnits: 7000 },
      })
    ).data;
    ids.svc1 = svc1.id;
    ids.svc2 = svc2.id;

    // 2 profesionales activos
    async function makePro(name, email, withAccount) {
      const p = (
        await api('/professionals', {
          method: 'POST',
          headers: adminHeaders,
          body: { name, email },
        })
      ).data;
      await api(`/professionals/${p.id}/services`, {
        method: 'POST',
        headers: adminHeaders,
        body: { serviceId: svc1.id },
      });
      await api(`/professionals/${p.id}/services`, {
        method: 'POST',
        headers: adminHeaders,
        body: { serviceId: svc2.id },
      });
      for (let d = 1; d <= 5; d += 1) {
        await api(`/professionals/${p.id}/schedules`, {
          method: 'POST',
          headers: adminHeaders,
          body: { dayOfWeek: d, startTime: '08:00', endTime: '18:00' },
        });
      }
      if (withAccount) {
        await api(`/professionals/${p.id}/account`, {
          method: 'POST',
          headers: adminHeaders,
          body: { email, password: 'Password123!' },
        });
      }
      return p;
    }

    const pro1 = await makePro('Pro Uno', 'pro1@dash31b3.test', true);
    const pro2 = await makePro('Pro Dos', 'pro2@dash31b3.test', false);
    ids.pro1 = pro1.id;
    ids.pro2 = pro2.id;
    proHeaders = await login(slug1, 'pro1@dash31b3.test', 'Password123!');

    // 2 clientes activos
    const cli1 = (
      await api('/clients', {
        method: 'POST',
        headers: adminHeaders,
        body: { name: 'Cliente Uno', email: 'cli1@dash31b3.test' },
      })
    ).data;
    await api(`/clients/${cli1.id}/account`, {
      method: 'POST',
      headers: adminHeaders,
      body: { email: 'cli1@dash31b3.test', password: 'Password123!' },
    });
    const cli2 = (
      await api('/clients', {
        method: 'POST',
        headers: adminHeaders,
        body: { name: 'Cliente Dos', email: 'cli2@dash31b3.test' },
      })
    ).data;
    ids.cli1 = cli1.id;
    ids.cli2 = cli2.id;
    clientHeaders = await login(slug1, 'cli1@dash31b3.test', 'Password123!');

    // Fixture de citas deterministas en D1, D2 y D3 (pasadas, permite todos los estados)
    // A1: D1 09:00 | pro1 | svc1 | cli1 | PROGRAMADA
    const a1 = (
      await api('/appointments', {
        method: 'POST',
        headers: adminHeaders,
        body: { clientId: cli1.id, professionalId: pro1.id, serviceId: svc1.id, startAt: `${D1}T09:00` },
      })
    ).data;
    // A2: D1 10:00 | pro2 | svc2 | cli2 | CONFIRMADA
    const a2 = (
      await api('/appointments', {
        method: 'POST',
        headers: adminHeaders,
        body: { clientId: cli2.id, professionalId: pro2.id, serviceId: svc2.id, startAt: `${D1}T10:00` },
      })
    ).data;
    await api(`/appointments/${a2.id}/confirm`, { method: 'PATCH', headers: adminHeaders });

    // A3: D2 09:00 | pro1 | svc2 | cli1 | COMPLETADA
    const a3 = (
      await api('/appointments', {
        method: 'POST',
        headers: adminHeaders,
        body: { clientId: cli1.id, professionalId: pro1.id, serviceId: svc2.id, startAt: `${D2}T09:00` },
      })
    ).data;
    await api(`/appointments/${a3.id}/complete`, { method: 'PATCH', headers: adminHeaders });

    // A4: D2 11:00 | pro2 | svc1 | cli2 | CANCELADA
    const a4 = (
      await api('/appointments', {
        method: 'POST',
        headers: adminHeaders,
        body: { clientId: cli2.id, professionalId: pro2.id, serviceId: svc1.id, startAt: `${D2}T11:00` },
      })
    ).data;
    await api(`/appointments/${a4.id}/cancel`, { method: 'PATCH', headers: adminHeaders });

    // A5: D3 10:00 | pro1 | svc1 | cli2 | NO_ASISTIO
    const a5 = (
      await api('/appointments', {
        method: 'POST',
        headers: adminHeaders,
        body: { clientId: cli2.id, professionalId: pro1.id, serviceId: svc1.id, startAt: `${D3}T10:00` },
      })
    ).data;
    await api(`/appointments/${a5.id}/no-show`, { method: 'PATCH', headers: adminHeaders });

    ids.a1 = a1.id;
    ids.a2 = a2.id;
    ids.a3 = a3.id;
    ids.a4 = a4.id;
    ids.a5 = a5.id;

    // Segunda organización para pruebas de aislamiento multi-tenant
    const ob2 = await api('/onboarding/organizations', {
      method: 'POST',
      body: {
        organizationName: 'Org Ajena 31B3',
        adminEmail: 'admin@other31b3.test',
        adminPassword: 'Password123!',
      },
    });
    assert.equal(ob2.status, 201);
    otherAdminHeaders = await login(
      ob2.data.organization.slug,
      'admin@other31b3.test',
      'Password123!'
    );
    const otherSvc = (
      await api('/services', {
        method: 'POST',
        headers: otherAdminHeaders,
        body: { name: 'Servicio Ajeno', durationMinutes: 30, priceMinorUnits: 3000 },
      })
    ).data;
    ids.otherSvc = otherSvc.id;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await getMongoDb().dropDatabase();
    await closeMongo();
  });

  it('1-2: sin filtros devuelve día operativo y con ?date=YYYY-MM-DD conserva compatibilidad', async () => {
    const def = await api('/dashboard', { headers: adminHeaders });
    assert.equal(def.status, 200);
    assert.ok(typeof def.data.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(def.data.date));
    assert.deepEqual(def.data.range, { from: def.data.date, to: def.data.date });

    const single = await api(`/dashboard?date=${D1}`, { headers: adminHeaders });
    assert.equal(single.status, 200);
    assert.equal(single.data.date, D1);
    assert.deepEqual(single.data.range, { from: D1, to: D1 });
    assert.equal(single.data.appointments.total, 2);
    assert.equal(single.data.appointments.programada, 1);
    assert.equal(single.data.appointments.confirmada, 1);
    assert.equal(single.data.today.length, 2);
    assert.equal(single.data.items.length, 2);
  });

  it('3, 10, 18: rango inclusivo from..to, consistencia total/estados/rankings/tabla y desempate determinista', async () => {
    const res = await api(`/dashboard?from=${D1}&to=${D3}`, { headers: adminHeaders });
    assert.equal(res.status, 200);
    assert.equal(res.data.date, null);
    assert.deepEqual(res.data.range, { from: D1, to: D3 });

    const a = res.data.appointments;
    assert.equal(a.total, 5);
    assert.equal(a.programada, 1);
    assert.equal(a.confirmada, 1);
    assert.equal(a.completada, 1);
    assert.equal(a.cancelada, 1);
    assert.equal(a.noAsistio, 1);
    assert.equal(
      a.programada + a.confirmada + a.completada + a.cancelada + a.noAsistio,
      a.total
    );

    // Tabla ordenada cronológicamente
    assert.deepEqual(
      res.data.items.map((x) => x.id),
      [ids.a1, ids.a2, ids.a3, ids.a4, ids.a5]
    );

    // Rankings: svc1 tiene 3 (A1, A4, A5), svc2 tiene 2 (A2, A3)
    assert.deepEqual(res.data.topServices, [
      { serviceId: ids.svc1, total: 3 },
      { serviceId: ids.svc2, total: 2 },
    ]);
    // cli2 tiene 3 (A2, A4, A5), cli1 tiene 2 (A1, A3)
    assert.deepEqual(res.data.frequentClients, [
      { clientId: ids.cli2, total: 3 },
      { clientId: ids.cli1, total: 2 },
    ]);

    // En D1..D2 ambos servicios tienen 2 citas: verificar desempate determinista ascendente por ID
    const tieRes = await api(`/dashboard?from=${D1}&to=${D2}`, { headers: adminHeaders });
    assert.equal(tieRes.status, 200);
    assert.equal(tieRes.data.appointments.total, 4);
    const expectedSvcOrder = [ids.svc1, ids.svc2].sort();
    assert.deepEqual(
      tieRes.data.topServices.map((s) => s.serviceId),
      expectedSvcOrder
    );
  });

  it('4-8: filtros individuales (profesional, servicio, cliente, estado) y combinación AND completa', async () => {
    const byPro = await api(`/dashboard?from=${D1}&to=${D3}&professionalId=${ids.pro1}`, {
      headers: adminHeaders,
    });
    assert.equal(byPro.status, 200);
    assert.equal(byPro.data.appointments.total, 3);
    assert.ok(byPro.data.items.every((x) => x.professionalId === ids.pro1));

    const bySvc = await api(`/dashboard?from=${D1}&to=${D3}&serviceId=${ids.svc2}`, {
      headers: adminHeaders,
    });
    assert.equal(bySvc.status, 200);
    assert.equal(bySvc.data.appointments.total, 2);
    assert.ok(bySvc.data.items.every((x) => x.serviceId === ids.svc2));

    const byCli = await api(`/dashboard?from=${D1}&to=${D3}&clientId=${ids.cli1}`, {
      headers: adminHeaders,
    });
    assert.equal(byCli.status, 200);
    assert.equal(byCli.data.appointments.total, 2);
    assert.ok(byCli.data.items.every((x) => x.clientId === ids.cli1));

    const byStatus = await api(`/dashboard?from=${D1}&to=${D3}&status=COMPLETADA`, {
      headers: adminHeaders,
    });
    assert.equal(byStatus.status, 200);
    assert.equal(byStatus.data.appointments.total, 1);
    assert.equal(byStatus.data.appointments.completada, 1);
    assert.equal(byStatus.data.items[0].id, ids.a3);

    // Combinación de todos los filtros -> coincide únicamente con A3
    const combined = await api(
      `/dashboard?from=${D1}&to=${D3}&professionalId=${ids.pro1}&serviceId=${ids.svc2}&clientId=${ids.cli1}&status=COMPLETADA`,
      { headers: adminHeaders }
    );
    assert.equal(combined.status, 200);
    assert.equal(combined.data.appointments.total, 1);
    assert.equal(combined.data.items.length, 1);
    assert.equal(combined.data.items[0].id, ids.a3);
    assert.deepEqual(combined.data.filters, {
      from: D1,
      to: D3,
      professionalId: ids.pro1,
      serviceId: ids.svc2,
      clientId: ids.cli1,
      status: 'COMPLETADA',
    });
  });

  it('9, 11: intersección AND sin resultados devuelve ceros y conserva activeResources de la organización', async () => {
    const empty = await api(
      `/dashboard?from=${D1}&to=${D3}&professionalId=${ids.pro1}&status=CANCELADA`,
      { headers: adminHeaders }
    );
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.data.appointments, {
      total: 0,
      programada: 0,
      confirmada: 0,
      completada: 0,
      cancelada: 0,
      noAsistio: 0,
    });
    assert.deepEqual(empty.data.topServices, []);
    assert.deepEqual(empty.data.frequentClients, []);
    assert.deepEqual(empty.data.items, []);
    assert.deepEqual(empty.data.today, []);

    // Recursos activos generales preservados
    assert.deepEqual(empty.data.activeResources, {
      clients: 2,
      professionals: 2,
      services: 2,
    });
  });

  it('12-14: rechaza fechas inexistentes, incompletas, invertidas, date+from, estado inválido, UUID inválido y arrays con 400', async () => {
    const badQueries = [
      '/dashboard?date=2026-02-30',
      `/dashboard?from=${D1}`,
      `/dashboard?to=${D2}`,
      `/dashboard?from=${D3}&to=${D1}`,
      `/dashboard?date=${D1}&from=${D1}&to=${D2}`,
      `/dashboard?from=${D1}&to=${D2}&status=INEXISTENTE`,
      `/dashboard?from=${D1}&to=${D2}&professionalId=not-a-uuid`,
      `/dashboard?from=${D1}&to=${D2}&serviceId=12345`,
      `/dashboard?from=${D1}&to=${D2}&clientId=`,
      `/dashboard?from=${D1}&to=${D2}&status=PROGRAMADA&status=CONFIRMADA`,
    ];

    for (const q of badQueries) {
      const res = await api(q, { headers: adminHeaders });
      assert.equal(res.status, 400, `Esperado 400 para ${q}, recibido ${res.status}`);
    }
  });

  it('15-17: aislamiento multi-tenant y RBAC (ADMIN/RECEPTIONIST 200, CLIENT/PROFESSIONAL 403)', async () => {
    // RECEPTIONIST permitido
    const recRes = await api(`/dashboard?from=${D1}&to=${D3}`, { headers: recepHeaders });
    assert.equal(recRes.status, 200);
    assert.equal(recRes.data.appointments.total, 5);

    // CLIENT y PROFESSIONAL rechazados con 403
    assert.equal(
      (await api(`/dashboard?from=${D1}&to=${D3}`, { headers: clientHeaders })).status,
      403
    );
    assert.equal(
      (await api(`/dashboard?from=${D1}&to=${D3}`, { headers: proHeaders })).status,
      403
    );

    // UUID válido de otra organización nunca revela datos ajenos
    const cross1 = await api(`/dashboard?from=${D1}&to=${D3}&serviceId=${ids.otherSvc}`, {
      headers: adminHeaders,
    });
    assert.equal(cross1.status, 200);
    assert.equal(cross1.data.appointments.total, 0);
    assert.deepEqual(cross1.data.items, []);

    const cross2 = await api(`/dashboard?from=${D1}&to=${D3}&professionalId=${ids.pro1}`, {
      headers: otherAdminHeaders,
    });
    assert.equal(cross2.status, 200);
    assert.equal(cross2.data.appointments.total, 0);
    assert.deepEqual(cross2.data.items, []);
  });
});
