import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { closeMongo, connectMongo, getMongoDb } from '../src/database/mongodb/client.js';
import { ensureIndexes } from '../src/database/mongodb/indexes.js';
import {
  BELLEZA_NOVA_SEED_CONFIG,
  PRESENTATION_SEED_CONFIG,
  seedDemoData,
} from '../src/database/mongodb/scripts/seedDemo.js';

const TEST_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/?replicaSet=rs0';
const TEST_DB_NAME = 'reservas_seed_26f_test';

describe('MongoDB Presentation Seed Multi-Tenant (Etapa 31B-2)', () => {
  before(async () => {
    await connectMongo({ uri: TEST_URI, dbName: TEST_DB_NAME });
    await getMongoDb().dropDatabase();
    await ensureIndexes(getMongoDb());
  });

  after(async () => {
    await getMongoDb().dropDatabase().catch(() => {});
    await closeMongo();
  });

  it('crea Centro Médico San Rafael y Studio Belleza Nova con todos los estados y es idempotente en la segunda ejecución', async () => {
    const first = await seedDemoData();
    assert.equal(first.skipped, false);
    assert.equal(first.organizations.length, 2);

    const db = getMongoDb();
    const sanRafaelOrg = await db
      .collection('organizations')
      .findOne({ slug: PRESENTATION_SEED_CONFIG.organizationSlug });
    const bellezaNovaOrg = await db
      .collection('organizations')
      .findOne({ slug: BELLEZA_NOVA_SEED_CONFIG.organizationSlug });
    assert.ok(sanRafaelOrg);
    assert.ok(bellezaNovaOrg);
    assert.notEqual(sanRafaelOrg.id, bellezaNovaOrg.id);

    // San Rafael: 8 cuentas, 4 servicios, 2 profesionales, 4 clientes, 2 bloqueos, 11 citas
    assert.equal(
      await db.collection('userAccounts').countDocuments({ organizationId: sanRafaelOrg.id }),
      8
    );
    assert.equal(
      await db.collection('services').countDocuments({ organizationId: sanRafaelOrg.id }),
      4
    );
    assert.equal(
      await db.collection('professionals').countDocuments({ organizationId: sanRafaelOrg.id }),
      2
    );
    assert.equal(
      await db.collection('clients').countDocuments({ organizationId: sanRafaelOrg.id }),
      4
    );
    assert.equal(
      await db.collection('availabilityBlocks').countDocuments({ organizationId: sanRafaelOrg.id }),
      2
    );
    assert.equal(
      await db.collection('appointments').countDocuments({ organizationId: sanRafaelOrg.id }),
      11
    );

    // Studio Belleza Nova: 8 cuentas (1 ADMIN + 1 RECEPTIONIST + 3 PRO + 3 CLIENT), 6 servicios, 3 profesionales, 6 clientes, 36 horarios, 2 bloqueos, 15 citas
    assert.equal(
      await db.collection('userAccounts').countDocuments({ organizationId: bellezaNovaOrg.id }),
      8
    );
    assert.equal(
      await db.collection('services').countDocuments({ organizationId: bellezaNovaOrg.id }),
      6
    );
    assert.equal(
      await db.collection('professionals').countDocuments({ organizationId: bellezaNovaOrg.id }),
      3
    );
    assert.equal(
      await db.collection('clients').countDocuments({ organizationId: bellezaNovaOrg.id }),
      6
    );
    assert.equal(
      await db.collection('weeklySchedules').countDocuments({ organizationId: bellezaNovaOrg.id }),
      36
    );
    assert.equal(
      await db
        .collection('availabilityBlocks')
        .countDocuments({ organizationId: bellezaNovaOrg.id }),
      2
    );

    const bnAppointments = await db
      .collection('appointments')
      .find({ organizationId: bellezaNovaOrg.id })
      .toArray();
    assert.equal(bnAppointments.length, 15);
    const countByStatus = (status) => bnAppointments.filter((a) => a.status === status).length;
    assert.equal(countByStatus('PROGRAMADA'), 5);
    assert.equal(countByStatus('CONFIRMADA'), 4);
    assert.equal(countByStatus('COMPLETADA'), 3);
    assert.equal(countByStatus('CANCELADA'), 2);
    assert.equal(countByStatus('NO_ASISTIO'), 1);

    // Notificaciones generadas en ambas organizaciones
    assert.ok(
      (await db.collection('notifications').countDocuments({ organizationId: sanRafaelOrg.id })) > 0
    );
    assert.ok(
      (await db.collection('notifications').countDocuments({ organizationId: bellezaNovaOrg.id })) >
        0
    );

    // Segunda ejecución: idempotente para ambas organizaciones
    const second = await seedDemoData();
    assert.equal(second.skipped, true);
    assert.equal(second.message, 'Datos de presentación ya existentes; no se duplicaron.');
    assert.equal(await db.collection('organizations').countDocuments({}), 2);
    assert.equal(await db.collection('userAccounts').countDocuments({}), 16);
    assert.equal(await db.collection('appointments').countDocuments({}), 26);
  });
});
