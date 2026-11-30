import { pathToFileURL } from 'node:url';
import { closeMongo, connectMongo, getMongoDb } from '../client.js';
import { ensureIndexes } from '../indexes.js';
import { findBySlug } from '../../../modules/organizations/organization.repository.js';
import { onboardOrganization } from '../../../modules/onboarding/onboarding.service.js';
import { createService } from '../../../modules/services/service.service.js';
import {
  createProfessional,
  provisionProfessionalAccount,
} from '../../../modules/professionals/professional.service.js';
import { assignServiceToProfessional } from '../../../modules/professionalServices/professionalService.service.js';
import { createWeeklySchedule } from '../../../modules/weeklySchedules/weeklySchedule.service.js';
import { createAvailabilityBlock } from '../../../modules/availabilityBlocks/availabilityBlock.service.js';
import {
  createClient,
  provisionClientAccount,
} from '../../../modules/clients/client.service.js';
import { createReceptionist } from '../../../modules/receptionists/receptionist.service.js';
import {
  cancelAppointment,
  completeAppointment,
  confirmAppointment,
  createAppointment,
  markNoShowAppointment,
} from '../../../modules/appointments/appointment.service.js';

export const PRESENTATION_SEED_CONFIG = {
  organizationName: 'Centro Médico San Rafael',
  organizationSlug: 'centro-medico-san-rafael',
  admin: {
    name: 'María Torres',
    email: 'maria.torres@sanrafael.pe',
    password: 'Admin123!',
  },
  receptionist: {
    name: 'Carla Rojas',
    email: 'carla.rojas@sanrafael.pe',
    password: 'Recepcion123!',
  },
  services: [
    {
      key: 'general',
      name: 'Consulta Medicina General',
      durationMinutes: 30,
      priceMinorUnits: 8000,
    },
    {
      key: 'pediatria',
      name: 'Control Pediátrico',
      durationMinutes: 45,
      priceMinorUnits: 11000,
    },
    {
      key: 'cardiologia',
      name: 'Evaluación Cardiológica',
      durationMinutes: 60,
      priceMinorUnits: 16000,
    },
    {
      key: 'terapia',
      name: 'Terapia Física y Rehabilitación',
      durationMinutes: 45,
      priceMinorUnits: 9500,
    },
  ],
  professionals: [
    {
      key: 'ana',
      name: 'Dra. Ana Torres',
      email: 'ana.torres@sanrafael.pe',
      phone: '+51 987 654 321',
      password: 'Profesional123!',
      serviceKeys: ['general', 'pediatria', 'terapia'],
    },
    {
      key: 'luis',
      name: 'Dr. Luis Mendoza',
      email: 'luis.mendoza@sanrafael.pe',
      phone: '+51 984 321 765',
      password: 'Profesional123!',
      serviceKeys: ['general', 'cardiologia', 'terapia'],
    },
  ],
  clients: [
    {
      key: 'juan',
      name: 'Juan Pérez',
      email: 'juan.perez@correo.pe',
      phone: '+51 912 345 678',
      password: 'Cliente123!',
    },
    {
      key: 'lucia',
      name: 'Lucía Ramos',
      email: 'lucia.ramos@correo.pe',
      phone: '+51 923 456 789',
      password: 'Cliente123!',
    },
    {
      key: 'carlos',
      name: 'Carlos Vega',
      email: 'carlos.vega@correo.pe',
      phone: '+51 934 567 890',
      password: 'Cliente123!',
    },
    {
      key: 'elena',
      name: 'Elena Díaz',
      email: 'elena.diaz@correo.pe',
      phone: '+51 945 678 901',
      password: 'Cliente123!',
    },
  ],
};

export const BELLEZA_NOVA_SEED_CONFIG = {
  organizationName: 'Studio Belleza Nova',
  organizationSlug: 'studio-belleza-nova',
  admin: {
    name: 'Valeria Romero',
    email: 'valeria.romero@bellezanova.example',
    password: 'Admin123!',
  },
  receptionist: {
    name: 'Sofía Ramírez',
    email: 'sofia.ramirez@bellezanova.example',
    password: 'Recepcion123!',
  },
  services: [
    {
      key: 'corte',
      name: 'Corte de cabello',
      durationMinutes: 30,
      priceMinorUnits: 3500,
    },
    {
      key: 'coloracion',
      name: 'Coloración',
      durationMinutes: 120,
      priceMinorUnits: 15000,
    },
    {
      key: 'manicure',
      name: 'Manicure',
      durationMinutes: 45,
      priceMinorUnits: 4000,
    },
    {
      key: 'pedicure',
      name: 'Pedicure',
      durationMinutes: 45,
      priceMinorUnits: 4500,
    },
    {
      key: 'tratamiento',
      name: 'Tratamiento capilar',
      durationMinutes: 60,
      priceMinorUnits: 8000,
    },
    {
      key: 'peinado',
      name: 'Peinado',
      durationMinutes: 30,
      priceMinorUnits: 4500,
    },
  ],
  professionals: [
    {
      key: 'camila',
      name: 'Camila Flores',
      email: 'camila.flores@bellezanova.example',
      phone: '+51 961 100 201',
      password: 'Profesional123!',
      serviceKeys: ['coloracion', 'tratamiento', 'corte'],
    },
    {
      key: 'diego',
      name: 'Diego Vargas',
      email: 'diego.vargas@bellezanova.example',
      phone: '+51 961 100 202',
      password: 'Profesional123!',
      serviceKeys: ['corte', 'peinado', 'tratamiento'],
    },
    {
      key: 'natalia',
      name: 'Natalia Rojas',
      email: 'natalia.rojas@bellezanova.example',
      phone: '+51 961 100 203',
      password: 'Profesional123!',
      serviceKeys: ['manicure', 'pedicure'],
    },
  ],
  clients: [
    {
      key: 'andrea',
      name: 'Andrea Salazar',
      email: 'andrea.salazar@bellezanova.example',
      phone: '+51 962 200 301',
      password: 'Cliente123!',
    },
    {
      key: 'paula',
      name: 'Paula Morales',
      email: 'paula.morales@bellezanova.example',
      phone: '+51 962 200 302',
      password: 'Cliente123!',
    },
    {
      key: 'mateo',
      name: 'Mateo Castillo',
      email: 'mateo.castillo@bellezanova.example',
      phone: '+51 962 200 303',
      password: 'Cliente123!',
    },
    {
      key: 'fernanda',
      name: 'Fernanda Silva',
      email: 'fernanda.silva@bellezanova.example',
      phone: '+51 962 200 304',
      password: null,
    },
    {
      key: 'gabriel',
      name: 'Gabriel Ortiz',
      email: 'gabriel.ortiz@bellezanova.example',
      phone: '+51 962 200 305',
      password: null,
    },
    {
      key: 'renata',
      name: 'Renata Paredes',
      email: 'renata.paredes@bellezanova.example',
      phone: '+51 962 200 306',
      password: null,
    },
  ],
};

function formatLocalDate(date) {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getWorkingDateOffset(offsetWorkingDays) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);

  if (offsetWorkingDays === 0) {
    if (d.getDay() === 0) {
      d.setDate(d.getDate() + 1);
    }
    return formatLocalDate(d);
  }

  const step = offsetWorkingDays > 0 ? 1 : -1;
  let remaining = Math.abs(offsetWorkingDays);
  while (remaining > 0) {
    d.setDate(d.getDate() + step);
    if (d.getDay() !== 0) {
      remaining -= 1;
    }
  }
  return formatLocalDate(d);
}

async function provisionOrganizationBase(config, scheduleFactory) {
  const { organization } = await onboardOrganization({
    organizationName: config.organizationName,
    adminEmail: config.admin.email,
    adminPassword: config.admin.password,
  });

  const organizationId = organization.id;

  await createReceptionist(organizationId, {
    email: config.receptionist.email,
    password: config.receptionist.password,
  });

  const servicesByKey = new Map();
  for (const svcDef of config.services) {
    const svc = await createService(organizationId, {
      name: svcDef.name,
      durationMinutes: svcDef.durationMinutes,
      priceMinorUnits: svcDef.priceMinorUnits,
    });
    servicesByKey.set(svcDef.key, svc);
  }

  const professionalsByKey = new Map();
  for (const proDef of config.professionals) {
    const pro = await createProfessional(organizationId, {
      name: proDef.name,
      email: proDef.email,
      phone: proDef.phone,
    });

    await provisionProfessionalAccount(organizationId, pro.id, {
      email: proDef.email,
      password: proDef.password,
    });

    for (const serviceKey of proDef.serviceKeys) {
      await assignServiceToProfessional(organizationId, pro.id, {
        serviceId: servicesByKey.get(serviceKey).id,
      });
    }

    for (const sched of scheduleFactory()) {
      await createWeeklySchedule(organizationId, pro.id, sched);
    }

    professionalsByKey.set(proDef.key, pro);
  }

  const clientsByKey = new Map();
  for (const cliDef of config.clients) {
    const cli = await createClient(organizationId, {
      name: cliDef.name,
      email: cliDef.email,
      phone: cliDef.phone,
    });

    if (cliDef.password) {
      await provisionClientAccount(organizationId, cli.id, {
        email: cliDef.email,
        password: cliDef.password,
      });
    }

    clientsByKey.set(cliDef.key, cli);
  }

  return { organization, organizationId, servicesByKey, professionalsByKey, clientsByKey };
}

async function seedSanRafael() {
  const existing = await findBySlug(PRESENTATION_SEED_CONFIG.organizationSlug);
  if (existing) {
    return {
      skipped: true,
      organizationSlug: existing.slug,
      organizationName: existing.name,
    };
  }

  const { organization, organizationId, servicesByKey, professionalsByKey, clientsByKey } =
    await provisionOrganizationBase(PRESENTATION_SEED_CONFIG, () => {
      const blocks = [];
      for (let dayOfWeek = 1; dayOfWeek <= 5; dayOfWeek += 1) {
        blocks.push({ dayOfWeek, startTime: '08:00', endTime: '13:00' });
        blocks.push({ dayOfWeek, startTime: '14:00', endTime: '18:00' });
      }
      blocks.push({ dayOfWeek: 6, startTime: '08:00', endTime: '13:00' });
      return blocks;
    });

  const past2 = getWorkingDateOffset(-2);
  const past1 = getWorkingDateOffset(-1);
  const today = getWorkingDateOffset(0);
  const next1 = getWorkingDateOffset(1);
  const next2 = getWorkingDateOffset(2);
  const next3 = getWorkingDateOffset(3);

  await createAvailabilityBlock(organizationId, professionalsByKey.get('ana').id, {
    startAt: `${next2}T12:00`,
    endAt: `${next2}T13:00`,
    reason: 'Junta médica semanal',
  });
  await createAvailabilityBlock(organizationId, professionalsByKey.get('luis').id, {
    startAt: `${next3}T16:00`,
    endAt: `${next3}T18:00`,
    reason: 'Capacitación en cardiología',
  });

  // 3 COMPLETADA + 1 NO_ASISTIO (pasadas)
  const a1 = await createAppointment(organizationId, {
    clientId: clientsByKey.get('juan').id,
    professionalId: professionalsByKey.get('ana').id,
    serviceId: servicesByKey.get('general').id,
    startAt: `${past2}T09:00`,
  });
  await confirmAppointment(organizationId, a1.id);
  await completeAppointment(organizationId, a1.id);

  const a2 = await createAppointment(organizationId, {
    clientId: clientsByKey.get('lucia').id,
    professionalId: professionalsByKey.get('luis').id,
    serviceId: servicesByKey.get('cardiologia').id,
    startAt: `${past2}T10:00`,
  });
  await confirmAppointment(organizationId, a2.id);
  await completeAppointment(organizationId, a2.id);

  const a3 = await createAppointment(organizationId, {
    clientId: clientsByKey.get('carlos').id,
    professionalId: professionalsByKey.get('ana').id,
    serviceId: servicesByKey.get('pediatria').id,
    startAt: `${past1}T09:00`,
  });
  await confirmAppointment(organizationId, a3.id);
  await completeAppointment(organizationId, a3.id);

  const a4 = await createAppointment(organizationId, {
    clientId: clientsByKey.get('elena').id,
    professionalId: professionalsByKey.get('luis').id,
    serviceId: servicesByKey.get('terapia').id,
    startAt: `${past1}T11:00`,
  });
  await markNoShowAppointment(organizationId, a4.id);

  // Día actual: CONFIRMADA, PROGRAMADA, CANCELADA
  const a5 = await createAppointment(organizationId, {
    clientId: clientsByKey.get('juan').id,
    professionalId: professionalsByKey.get('ana').id,
    serviceId: servicesByKey.get('general').id,
    startAt: `${today}T10:00`,
  });
  await confirmAppointment(organizationId, a5.id);

  await createAppointment(organizationId, {
    clientId: clientsByKey.get('lucia').id,
    professionalId: professionalsByKey.get('luis').id,
    serviceId: servicesByKey.get('cardiologia').id,
    startAt: `${today}T11:00`,
  });

  const a7 = await createAppointment(organizationId, {
    clientId: clientsByKey.get('elena').id,
    professionalId: professionalsByKey.get('ana').id,
    serviceId: servicesByKey.get('terapia').id,
    startAt: `${today}T11:30`,
  });
  await cancelAppointment(organizationId, a7.id);

  // Futuras: 2 CONFIRMADA + 2 PROGRAMADA
  const a8 = await createAppointment(organizationId, {
    clientId: clientsByKey.get('juan').id,
    professionalId: professionalsByKey.get('ana').id,
    serviceId: servicesByKey.get('pediatria').id,
    startAt: `${next1}T09:00`,
  });
  await confirmAppointment(organizationId, a8.id);

  await createAppointment(organizationId, {
    clientId: clientsByKey.get('carlos').id,
    professionalId: professionalsByKey.get('luis').id,
    serviceId: servicesByKey.get('general').id,
    startAt: `${next1}T10:00`,
  });

  await createAppointment(organizationId, {
    clientId: clientsByKey.get('lucia').id,
    professionalId: professionalsByKey.get('ana').id,
    serviceId: servicesByKey.get('general').id,
    startAt: `${next2}T09:00`,
  });

  const a11 = await createAppointment(organizationId, {
    clientId: clientsByKey.get('juan').id,
    professionalId: professionalsByKey.get('luis').id,
    serviceId: servicesByKey.get('cardiologia').id,
    startAt: `${next2}T10:00`,
  });
  await confirmAppointment(organizationId, a11.id);

  return {
    skipped: false,
    organizationName: organization.name,
    organizationSlug: organization.slug,
    summary: {
      services: PRESENTATION_SEED_CONFIG.services.length,
      professionals: PRESENTATION_SEED_CONFIG.professionals.length,
      clients: PRESENTATION_SEED_CONFIG.clients.length,
      availabilityBlocks: 2,
      appointments: 11,
    },
  };
}

async function seedBellezaNova() {
  const existing = await findBySlug(BELLEZA_NOVA_SEED_CONFIG.organizationSlug);
  if (existing) {
    return {
      skipped: true,
      organizationSlug: existing.slug,
      organizationName: existing.name,
    };
  }

  const { organization, organizationId, servicesByKey, professionalsByKey, clientsByKey } =
    await provisionOrganizationBase(BELLEZA_NOVA_SEED_CONFIG, () => {
      const blocks = [];
      for (let dayOfWeek = 1; dayOfWeek <= 6; dayOfWeek += 1) {
        blocks.push({ dayOfWeek, startTime: '09:00', endTime: '13:00' });
        blocks.push({ dayOfWeek, startTime: '14:00', endTime: '19:00' });
      }
      return blocks;
    });

  const past2 = getWorkingDateOffset(-2);
  const past1 = getWorkingDateOffset(-1);
  const today = getWorkingDateOffset(0);
  const next1 = getWorkingDateOffset(1);
  const next2 = getWorkingDateOffset(2);
  const next3 = getWorkingDateOffset(3);

  // 2 bloqueos excepcionales futuros
  await createAvailabilityBlock(organizationId, professionalsByKey.get('camila').id, {
    startAt: `${next2}T17:00`,
    endAt: `${next2}T19:00`,
    reason: 'Capacitación en colorimetría',
  });
  await createAvailabilityBlock(organizationId, professionalsByKey.get('natalia').id, {
    startAt: `${next3}T11:00`,
    endAt: `${next3}T13:00`,
    reason: 'Mantenimiento de estación de uñas',
  });

  // 3 COMPLETADA (pasadas)
  const b1 = await createAppointment(organizationId, {
    clientId: clientsByKey.get('andrea').id,
    professionalId: professionalsByKey.get('camila').id,
    serviceId: servicesByKey.get('coloracion').id,
    startAt: `${past2}T09:00`,
  });
  await confirmAppointment(organizationId, b1.id);
  await completeAppointment(organizationId, b1.id);

  const b2 = await createAppointment(organizationId, {
    clientId: clientsByKey.get('paula').id,
    professionalId: professionalsByKey.get('diego').id,
    serviceId: servicesByKey.get('corte').id,
    startAt: `${past2}T10:00`,
  });
  await confirmAppointment(organizationId, b2.id);
  await completeAppointment(organizationId, b2.id);

  const b3 = await createAppointment(organizationId, {
    clientId: clientsByKey.get('mateo').id,
    professionalId: professionalsByKey.get('natalia').id,
    serviceId: servicesByKey.get('manicure').id,
    startAt: `${past1}T09:00`,
  });
  await confirmAppointment(organizationId, b3.id);
  await completeAppointment(organizationId, b3.id);

  // 1 NO_ASISTIO (pasada)
  const b4 = await createAppointment(organizationId, {
    clientId: clientsByKey.get('fernanda').id,
    professionalId: professionalsByKey.get('diego').id,
    serviceId: servicesByKey.get('peinado').id,
    startAt: `${past1}T11:00`,
  });
  await markNoShowAppointment(organizationId, b4.id);

  // 2 CANCELADA (hoy y +1)
  const b5 = await createAppointment(organizationId, {
    clientId: clientsByKey.get('gabriel').id,
    professionalId: professionalsByKey.get('natalia').id,
    serviceId: servicesByKey.get('pedicure').id,
    startAt: `${today}T15:00`,
  });
  await cancelAppointment(organizationId, b5.id);

  const b6 = await createAppointment(organizationId, {
    clientId: clientsByKey.get('renata').id,
    professionalId: professionalsByKey.get('camila').id,
    serviceId: servicesByKey.get('tratamiento').id,
    startAt: `${next1}T16:00`,
  });
  await cancelAppointment(organizationId, b6.id);

  // 4 CONFIRMADA (hoy y futuras +1, +2)
  const b7 = await createAppointment(organizationId, {
    clientId: clientsByKey.get('andrea').id,
    professionalId: professionalsByKey.get('camila').id,
    serviceId: servicesByKey.get('tratamiento').id,
    startAt: `${today}T09:00`,
  });
  await confirmAppointment(organizationId, b7.id);

  const b8 = await createAppointment(organizationId, {
    clientId: clientsByKey.get('paula').id,
    professionalId: professionalsByKey.get('diego').id,
    serviceId: servicesByKey.get('peinado').id,
    startAt: `${today}T10:00`,
  });
  await confirmAppointment(organizationId, b8.id);

  const b9 = await createAppointment(organizationId, {
    clientId: clientsByKey.get('andrea').id,
    professionalId: professionalsByKey.get('natalia').id,
    serviceId: servicesByKey.get('manicure').id,
    startAt: `${next1}T09:00`,
  });
  await confirmAppointment(organizationId, b9.id);

  const b10 = await createAppointment(organizationId, {
    clientId: clientsByKey.get('paula').id,
    professionalId: professionalsByKey.get('camila').id,
    serviceId: servicesByKey.get('coloracion').id,
    startAt: `${next2}T09:00`,
  });
  await confirmAppointment(organizationId, b10.id);

  // 5 PROGRAMADA (hoy y futuras +1, +2, +3)
  await createAppointment(organizationId, {
    clientId: clientsByKey.get('mateo').id,
    professionalId: professionalsByKey.get('natalia').id,
    serviceId: servicesByKey.get('pedicure').id,
    startAt: `${today}T11:00`,
  });

  await createAppointment(organizationId, {
    clientId: clientsByKey.get('gabriel').id,
    professionalId: professionalsByKey.get('diego').id,
    serviceId: servicesByKey.get('corte').id,
    startAt: `${today}T14:00`,
  });

  await createAppointment(organizationId, {
    clientId: clientsByKey.get('andrea').id,
    professionalId: professionalsByKey.get('diego').id,
    serviceId: servicesByKey.get('corte').id,
    startAt: `${next1}T10:00`,
  });

  await createAppointment(organizationId, {
    clientId: clientsByKey.get('fernanda').id,
    professionalId: professionalsByKey.get('natalia').id,
    serviceId: servicesByKey.get('manicure').id,
    startAt: `${next2}T14:00`,
  });

  await createAppointment(organizationId, {
    clientId: clientsByKey.get('renata').id,
    professionalId: professionalsByKey.get('camila').id,
    serviceId: servicesByKey.get('corte').id,
    startAt: `${next3}T10:00`,
  });

  return {
    skipped: false,
    organizationName: organization.name,
    organizationSlug: organization.slug,
    summary: {
      services: BELLEZA_NOVA_SEED_CONFIG.services.length,
      professionals: BELLEZA_NOVA_SEED_CONFIG.professionals.length,
      clients: BELLEZA_NOVA_SEED_CONFIG.clients.length,
      availabilityBlocks: 2,
      appointments: 15,
    },
  };
}

export async function seedDemoData() {
  const sanRafael = await seedSanRafael();
  const bellezaNova = await seedBellezaNova();
  const allSkipped = sanRafael.skipped && bellezaNova.skipped;

  return {
    skipped: allSkipped,
    database: getMongoDb().databaseName,
    organizations: [sanRafael, bellezaNova],
    message: allSkipped
      ? 'Datos de presentación ya existentes; no se duplicaron.'
      : 'Seed de presentación procesado correctamente.',
  };
}

const isCliEntrypoint =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCliEntrypoint) {
  try {
    await connectMongo();
    await ensureIndexes();
    const result = await seedDemoData();

    if (result.skipped) {
      console.log(result.message, {
        database: result.database,
        organizations: result.organizations.map((o) => o.organizationSlug),
      });
    } else {
      console.log('Seed de presentación creado correctamente:', JSON.stringify(result, null, 2));
    }
  } catch (error) {
    console.error('Error al ejecutar seed MongoDB:', error.message);
    process.exitCode = 1;
  } finally {
    await closeMongo();
  }
}
