import { getMongoDb } from '../client.js';
import { buildAppointmentFilterQuery } from './appointment.repository.js';
import { mapAppointmentToLegacy, requireOrganizationId } from './mappers.js';

export async function getDashboardAnalyticsByFilters(
  organizationId,
  filters = {},
  { limit = 5, session } = {}
) {
  const match = buildAppointmentFilterQuery(organizationId, filters);
  const [facetResult] = await getMongoDb()
    .collection('appointments')
    .aggregate(
      [
        { $match: match },
        {
          $facet: {
            byStatus: [
              { $group: { _id: '$status', total: { $sum: 1 } } },
              { $project: { _id: 0, status: '$_id', total: 1 } },
            ],
            topServices: [
              { $group: { _id: '$serviceId', total: { $sum: 1 } } },
              { $sort: { total: -1, _id: 1 } },
              { $limit: limit },
              { $project: { _id: 0, serviceId: '$_id', total: 1 } },
            ],
            frequentClients: [
              { $group: { _id: '$clientId', total: { $sum: 1 } } },
              { $sort: { total: -1, _id: 1 } },
              { $limit: limit },
              { $project: { _id: 0, clientId: '$_id', total: 1 } },
            ],
            items: [
              { $sort: { startAt: 1, id: 1 } },
              { $project: { _id: 0 } },
            ],
          },
        },
      ],
      { session }
    )
    .toArray();

  return {
    byStatus: facetResult?.byStatus ?? [],
    topServices: facetResult?.topServices ?? [],
    frequentClients: facetResult?.frequentClients ?? [],
    items: (facetResult?.items ?? []).map(mapAppointmentToLegacy),
  };
}

export async function countAppointmentsByStatusInRange(
  organizationId,
  rangeStart,
  rangeEnd,
  { session } = {}
) {
  requireOrganizationId(organizationId);
  return getMongoDb()
    .collection('appointments')
    .aggregate(
      [
        {
          $match: {
            organizationId,
            startAt: { $lt: rangeEnd },
            endAt: { $gt: rangeStart },
          },
        },
        {
          $group: {
            _id: '$status',
            total: { $sum: 1 },
          },
        },
        {
          $project: {
            _id: 0,
            status: '$_id',
            total: 1,
          },
        },
      ],
      { session }
    )
    .toArray();
}

export async function countActiveClients(organizationId, { session } = {}) {
  requireOrganizationId(organizationId);
  return getMongoDb()
    .collection('clients')
    .countDocuments({ organizationId, isActive: true }, { session });
}

export async function countActiveProfessionals(organizationId, { session } = {}) {
  requireOrganizationId(organizationId);
  return getMongoDb()
    .collection('professionals')
    .countDocuments({ organizationId, isActive: true }, { session });
}

export async function countActiveServices(organizationId, { session } = {}) {
  requireOrganizationId(organizationId);
  return getMongoDb()
    .collection('services')
    .countDocuments({ organizationId, isActive: true }, { session });
}

export async function findTopServicesInRange(
  organizationId,
  rangeStart,
  rangeEnd,
  { limit = 5, session } = {}
) {
  requireOrganizationId(organizationId);
  return getMongoDb()
    .collection('appointments')
    .aggregate(
      [
        {
          $match: {
            organizationId,
            startAt: { $lt: rangeEnd },
            endAt: { $gt: rangeStart },
          },
        },
        {
          $group: {
            _id: '$serviceId',
            total: { $sum: 1 },
          },
        },
        {
          $sort: {
            total: -1,
            _id: 1,
          },
        },
        {
          $limit: limit,
        },
        {
          $project: {
            _id: 0,
            serviceId: '$_id',
            total: 1,
          },
        },
      ],
      { session }
    )
    .toArray();
}

export async function findFrequentClientsInRange(
  organizationId,
  rangeStart,
  rangeEnd,
  { limit = 5, session } = {}
) {
  requireOrganizationId(organizationId);
  return getMongoDb()
    .collection('appointments')
    .aggregate(
      [
        {
          $match: {
            organizationId,
            startAt: { $lt: rangeEnd },
            endAt: { $gt: rangeStart },
          },
        },
        {
          $group: {
            _id: '$clientId',
            total: { $sum: 1 },
          },
        },
        {
          $sort: {
            total: -1,
            _id: 1,
          },
        },
        {
          $limit: limit,
        },
        {
          $project: {
            _id: 0,
            clientId: '$_id',
            total: 1,
          },
        },
      ],
      { session }
    )
    .toArray();
}
