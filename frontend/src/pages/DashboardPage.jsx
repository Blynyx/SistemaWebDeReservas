import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { listClients } from '../api/clients.api.js';
import { getDashboard } from '../api/dashboard.api.js';
import { listProfessionals } from '../api/professionals.api.js';
import { listServices } from '../api/services.api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { DashboardCharts } from '../components/DashboardCharts.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { getSafeErrorMessage } from '../utils/apiMessages.js';
import { STATUS_LABELS } from '../utils/appointmentStatus.js';
import { formatLocalDate, formatLocalTime, getTodayLocalDate } from '../utils/dateTime.js';
import { createNameLookup } from '../utils/references.js';

const COPY = {
  ADMIN: {
    title: 'Panel administrativo',
    description: 'Resumen operativo y analítico en tiempo real de la organización.',
  },
  RECEPTIONIST: {
    title: 'Panel de recepción',
    description: 'Consulta el estado operativo y analítico de las citas y clientes.',
  },
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const FILTER_DEBOUNCE_MS = 150;

function createDefaultFilters() {
  const today = getTodayLocalDate();
  return {
    from: today,
    to: today,
    professionalId: '',
    serviceId: '',
    clientId: '',
    status: '',
  };
}

function validateFilterDates(from, to) {
  if (!from || !to) {
    return 'Debes seleccionar ambas fechas (Desde y Hasta).';
  }
  if (!DATE_PATTERN.test(from) || !DATE_PATTERN.test(to)) {
    return 'Las fechas deben tener un formato válido (YYYY-MM-DD).';
  }
  if (from > to) {
    return 'La fecha Desde no puede ser posterior a Hasta.';
  }
  return '';
}

function formatResourceOptionLabel(resource) {
  const inactive = resource.isActive === false || resource.isActive === 0;
  return inactive ? `${resource.name} (Inactivo)` : resource.name;
}

export function DashboardPage() {
  const { session } = useAuth();
  const copy = COPY[session?.user?.role] ?? COPY.ADMIN;

  const [filters, setFilters] = useState(() => createDefaultFilters());
  const [catalogs, setCatalogs] = useState({
    clients: [],
    professionals: [],
    services: [],
  });
  const [catalogError, setCatalogError] = useState('');
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const requestIdRef = useRef(0);

  // Cargar catálogos una sola vez por sesión/organización (sin recargar en cada filtro)
  useEffect(() => {
    let active = true;
    setCatalogError('');

    (async () => {
      try {
        const [clientsResult, professionalsResult, servicesResult] = await Promise.all([
          listClients(),
          listProfessionals(),
          listServices(),
        ]);

        if (!active) {
          return;
        }

        setCatalogs({
          clients: clientsResult?.clients ?? [],
          professionals: professionalsResult?.professionals ?? [],
          services: servicesResult?.services ?? [],
        });
      } catch (err) {
        if (!active) {
          return;
        }
        setCatalogError(
          getSafeErrorMessage(err, 'No se pudieron cargar los catálogos de filtros.')
        );
      }
    })();

    return () => {
      active = false;
    };
  }, [session?.user?.organizationId]);

  const names = useMemo(
    () => ({
      clientName: createNameLookup(catalogs.clients, 'Cliente no disponible'),
      professionalName: createNameLookup(catalogs.professionals, 'Profesional no disponible'),
      serviceName: createNameLookup(catalogs.services, 'Servicio no disponible'),
    }),
    [catalogs]
  );

  const dateValidationError = validateFilterDates(filters.from, filters.to);

  const loadDashboard = useCallback(async (targetFilters) => {
    const currentRequest = ++requestIdRef.current;
    setLoading(true);
    setError('');
    setDashboard(null);

    try {
      const result = await getDashboard(targetFilters);

      if (currentRequest !== requestIdRef.current) {
        return;
      }

      setDashboard(result);
    } catch (err) {
      if (currentRequest !== requestIdRef.current) {
        return;
      }
      setError(getSafeErrorMessage(err, 'No se pudo cargar el dashboard.'));
    } finally {
      if (currentRequest === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    // Invalida de inmediato cualquier petición previa antes de esperar el debounce
    requestIdRef.current += 1;

    if (dateValidationError) {
      setLoading(false);
      setError('');
      setDashboard(null);
      return;
    }

    setLoading(true);
    setError('');
    setDashboard(null);

    const timer = setTimeout(() => {
      loadDashboard(filters);
    }, FILTER_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [filters, dateValidationError, loadDashboard]);

  function updateFilter(field, value) {
    setFilters((prev) => ({ ...prev, [field]: value }));
  }

  function handleResetFilters() {
    setFilters(createDefaultFilters());
  }

  const appointmentsList = dashboard?.items ?? dashboard?.today ?? [];

  return (
    <section className="staff-page">
      <h1>{copy.title}</h1>
      <p className="staff-page__lead">{copy.description}</p>

      <section className="dashboard-filters" aria-label="Filtros del dashboard">
        <div className="form-field">
          <label htmlFor="dashboard-from">Desde</label>
          <input
            id="dashboard-from"
            name="from"
            type="date"
            value={filters.from}
            onChange={(e) => updateFilter('from', e.target.value)}
          />
        </div>

        <div className="form-field">
          <label htmlFor="dashboard-to">Hasta</label>
          <input
            id="dashboard-to"
            name="to"
            type="date"
            value={filters.to}
            onChange={(e) => updateFilter('to', e.target.value)}
          />
        </div>

        <div className="form-field">
          <label htmlFor="dashboard-professional">Profesional</label>
          <select
            id="dashboard-professional"
            name="professionalId"
            value={filters.professionalId}
            onChange={(e) => updateFilter('professionalId', e.target.value)}
          >
            <option value="">Todos</option>
            {catalogs.professionals.map((pro) => (
              <option key={pro.id} value={pro.id}>
                {formatResourceOptionLabel(pro)}
              </option>
            ))}
          </select>
        </div>

        <div className="form-field">
          <label htmlFor="dashboard-service">Servicio</label>
          <select
            id="dashboard-service"
            name="serviceId"
            value={filters.serviceId}
            onChange={(e) => updateFilter('serviceId', e.target.value)}
          >
            <option value="">Todos</option>
            {catalogs.services.map((svc) => (
              <option key={svc.id} value={svc.id}>
                {formatResourceOptionLabel(svc)}
              </option>
            ))}
          </select>
        </div>

        <div className="form-field">
          <label htmlFor="dashboard-client">Cliente</label>
          <select
            id="dashboard-client"
            name="clientId"
            value={filters.clientId}
            onChange={(e) => updateFilter('clientId', e.target.value)}
          >
            <option value="">Todos</option>
            {catalogs.clients.map((cli) => (
              <option key={cli.id} value={cli.id}>
                {formatResourceOptionLabel(cli)}
              </option>
            ))}
          </select>
        </div>

        <div className="form-field">
          <label htmlFor="dashboard-status">Estado</label>
          <select
            id="dashboard-status"
            name="status"
            value={filters.status}
            onChange={(e) => updateFilter('status', e.target.value)}
          >
            <option value="">Todos</option>
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="dashboard-filters__actions">
          <button
            type="button"
            className="button button--ghost"
            onClick={handleResetFilters}
          >
            Restablecer filtros
          </button>
        </div>
      </section>

      {catalogError && (
        <p className="panel-error" role="alert">
          {catalogError}
        </p>
      )}

      {dateValidationError && (
        <p className="panel-error" role="alert">
          {dateValidationError}
        </p>
      )}

      <div className="dashboard-content">
        {loading && (
          <p className="panel-status" aria-live="polite">
            Cargando dashboard...
          </p>
        )}

        {!loading && error && (
          <div>
            <p className="panel-error" role="alert">
              {error}
            </p>
            <button
              type="button"
              className="button button--primary"
              onClick={() => loadDashboard(filters)}
            >
              Reintentar
            </button>
          </div>
        )}

        {!loading && !error && !dateValidationError && dashboard && (
          <>
            <section className="dashboard-section" aria-label="Métricas de citas filtradas">
              <h2 className="dashboard-section__title">Métricas de citas filtradas</h2>
              <div className="metric-grid">
                <MetricCard label="Citas totales" value={dashboard.appointments.total} />
                <MetricCard label="Programadas" value={dashboard.appointments.programada} />
                <MetricCard label="Confirmadas" value={dashboard.appointments.confirmada} />
                <MetricCard label="Completadas" value={dashboard.appointments.completada} />
                <MetricCard label="Canceladas" value={dashboard.appointments.cancelada} />
                <MetricCard label="No asistió" value={dashboard.appointments.noAsistio} />
              </div>
            </section>

            <section
              className="dashboard-section"
              aria-label="Recursos activos de la organización"
            >
              <h2 className="dashboard-section__title">Recursos activos de la organización</h2>
              <div className="metric-grid metric-grid--resources">
                <MetricCard label="Clientes activos" value={dashboard.activeResources.clients} />
                <MetricCard
                  label="Profesionales activos"
                  value={dashboard.activeResources.professionals}
                />
                <MetricCard
                  label="Servicios activos"
                  value={dashboard.activeResources.services}
                />
              </div>
            </section>

            <DashboardCharts
              appointments={dashboard.appointments}
              topServices={dashboard.topServices}
              frequentClients={dashboard.frequentClients}
              names={names}
            />

            <section className="today-section">
              <h2 className="dashboard-section__title">Citas del período seleccionado</h2>
              {appointmentsList.length === 0 ? (
                <p className="panel-status">No hay citas para los filtros seleccionados</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Fecha y hora</th>
                        <th scope="col">Cliente</th>
                        <th scope="col">Profesional</th>
                        <th scope="col">Servicio</th>
                        <th scope="col">Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {appointmentsList.map((appointment) => (
                        <tr key={appointment.id}>
                          <td>
                            {formatLocalDate(appointment.startAt)}{' '}
                            {formatLocalTime(appointment.startAt)}
                          </td>
                          <td>{names.clientName(appointment.clientId)}</td>
                          <td>{names.professionalName(appointment.professionalId)}</td>
                          <td>{names.serviceName(appointment.serviceId)}</td>
                          <td>
                            <StatusBadge status={appointment.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </section>
  );
}

function MetricCard({ label, value }) {
  return (
    <article className="metric-card">
      <p className="metric-card__label">{label}</p>
      <p className="metric-card__value">{String(value)}</p>
    </article>
  );
}
