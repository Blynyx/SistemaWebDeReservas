import { httpError } from '../../utils/httpError.js';
import {
  getDatePart,
  nextDay,
  nowLocalDateTime,
  parseLocalDate,
} from '../../utils/datetime.js';
import { toAppointmentResponse } from '../appointments/appointment.service.js';
import {
  countActiveClients,
  countActiveProfessionals,
  countActiveServices,
  getDashboardAnalyticsByFilters,
} from './dashboard.repository.js';

const VALID_STATUSES = new Set([
  'PROGRAMADA',
  'CONFIRMADA',
  'COMPLETADA',
  'CANCELADA',
  'NO_ASISTIO',
]);

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EMPTY_STATUS_COUNTS = {
  PROGRAMADA: 0,
  CONFIRMADA: 0,
  COMPLETADA: 0,
  CANCELADA: 0,
  NO_ASISTIO: 0,
};

function assertStringParam(value, fieldName) {
  if (typeof value !== 'string') {
    throw httpError(400, `${fieldName} debe ser una cadena de texto`);
  }
}

function parseDashboardDateRange(query) {
  const payload = query ?? {};
  const dateProvided = payload.date !== undefined;
  const fromProvided = payload.from !== undefined;
  const toProvided = payload.to !== undefined;

  if (dateProvided && (fromProvided || toProvided)) {
    throw httpError(400, 'No se puede combinar date con from o to');
  }

  if (dateProvided) {
    assertStringParam(payload.date, 'date');
    const parsed = parseLocalDate(payload.date);
    if (!parsed) {
      throw httpError(400, 'date debe tener el formato YYYY-MM-DD y ser una fecha real');
    }
    return {
      from: parsed.value,
      to: parsed.value,
      rangeStart: `${parsed.value}T00:00`,
      rangeEnd: `${nextDay(parsed.value)}T00:00`,
    };
  }

  if (fromProvided || toProvided) {
    if (!fromProvided || !toProvided) {
      throw httpError(400, 'from y to deben enviarse juntos');
    }

    assertStringParam(payload.from, 'from');
    assertStringParam(payload.to, 'to');

    const from = parseLocalDate(payload.from);
    const to = parseLocalDate(payload.to);

    if (!from || !to) {
      throw httpError(400, 'from y to deben tener el formato YYYY-MM-DD y ser fechas reales');
    }

    if (from.value > to.value) {
      throw httpError(400, 'from debe ser menor o igual que to');
    }

    return {
      from: from.value,
      to: to.value,
      rangeStart: `${from.value}T00:00`,
      rangeEnd: `${nextDay(to.value)}T00:00`,
    };
  }

  const today = getDatePart(nowLocalDateTime());
  return {
    from: today,
    to: today,
    rangeStart: `${today}T00:00`,
    rangeEnd: `${nextDay(today)}T00:00`,
  };
}

function parseOptionalUuid(value, fieldName) {
  if (value === undefined) {
    return null;
  }

  assertStringParam(value, fieldName);
  const trimmed = value.trim();
  if (!UUID_PATTERN.test(trimmed)) {
    throw httpError(400, `${fieldName} debe ser un UUID válido`);
  }

  return trimmed;
}

function parseOptionalStatus(value) {
  if (value === undefined) {
    return null;
  }

  assertStringParam(value, 'status');
  const trimmed = value.trim();
  if (!VALID_STATUSES.has(trimmed)) {
    throw httpError(400, 'status no es válido');
  }

  return trimmed;
}

function toAppointmentCounts(rows) {
  const counts = { ...EMPTY_STATUS_COUNTS };

  for (const row of rows) {
    counts[row.status] = row.total;
  }

  return {
    total:
      counts.PROGRAMADA +
      counts.CONFIRMADA +
      counts.COMPLETADA +
      counts.CANCELADA +
      counts.NO_ASISTIO,
    programada: counts.PROGRAMADA,
    confirmada: counts.CONFIRMADA,
    completada: counts.COMPLETADA,
    cancelada: counts.CANCELADA,
    noAsistio: counts.NO_ASISTIO,
  };
}

export async function getDashboard(organizationId, query) {
  if (query !== undefined && (typeof query !== 'object' || query === null || Array.isArray(query))) {
    throw httpError(400, 'Los parámetros de consulta no son válidos');
  }

  const range = parseDashboardDateRange(query);
  const professionalId = parseOptionalUuid(query?.professionalId, 'professionalId');
  const serviceId = parseOptionalUuid(query?.serviceId, 'serviceId');
  const clientId = parseOptionalUuid(query?.clientId, 'clientId');
  const status = parseOptionalStatus(query?.status);

  const filters = {
    rangeStart: range.rangeStart,
    rangeEnd: range.rangeEnd,
    ...(professionalId ? { professionalId } : {}),
    ...(serviceId ? { serviceId } : {}),
    ...(clientId ? { clientId } : {}),
    ...(status ? { status } : {}),
  };

  const [analytics, clients, professionals, services] = await Promise.all([
    getDashboardAnalyticsByFilters(organizationId, filters, { limit: 5 }),
    countActiveClients(organizationId),
    countActiveProfessionals(organizationId),
    countActiveServices(organizationId),
  ]);

  const items = analytics.items.map(toAppointmentResponse);

  return {
    date: range.from === range.to ? range.from : null,
    range: {
      from: range.from,
      to: range.to,
    },
    filters: {
      from: range.from,
      to: range.to,
      professionalId,
      serviceId,
      clientId,
      status,
    },
    appointments: toAppointmentCounts(analytics.byStatus),
    activeResources: {
      clients,
      professionals,
      services,
    },
    topServices: analytics.topServices,
    frequentClients: analytics.frequentClients,
    today: items,
    items,
  };
}
