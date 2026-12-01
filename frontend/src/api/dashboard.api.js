import { apiRequest } from './apiClient.js';

export function getDashboard(filtersOrDate) {
  const params = new URLSearchParams();

  if (typeof filtersOrDate === 'string') {
    if (filtersOrDate) {
      params.set('date', filtersOrDate);
    }
  } else if (filtersOrDate && typeof filtersOrDate === 'object') {
    const { date, from, to, professionalId, serviceId, clientId, status } = filtersOrDate;

    if (date) {
      params.set('date', date);
    } else if (from && to) {
      params.set('from', from);
      params.set('to', to);
    }

    if (professionalId) {
      params.set('professionalId', professionalId);
    }
    if (serviceId) {
      params.set('serviceId', serviceId);
    }
    if (clientId) {
      params.set('clientId', clientId);
    }
    if (status) {
      params.set('status', status);
    }
  }

  const query = params.toString();
  return apiRequest(query ? `/dashboard?${query}` : '/dashboard');
}
