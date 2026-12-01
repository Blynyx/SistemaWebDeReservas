import dayjs from 'dayjs';

export function toRangeFromDatesSet(info) {
  // En vista mensual (dayGridMonth), FullCalendar incluye días de relleno de meses adyacentes
  // en startStr/endStr. Usamos view.currentStart/currentEnd para acotar exactamente al mes activo.
  if (info.view?.type === 'dayGridMonth' && info.view.currentStart && info.view.currentEnd) {
    const from = dayjs(info.view.currentStart).format('YYYY-MM-DD');
    const to = dayjs(info.view.currentEnd).subtract(1, 'day').format('YYYY-MM-DD');
    return { from, to };
  }

  // En vistas diaria y semanal, startStr/endStr corresponden exactamente al período activo
  // (endStr es exclusivo; el backend espera "to" inclusivo).
  const from = info.startStr.slice(0, 10);
  const endExclusive = info.endStr.slice(0, 10);
  const to = dayjs(endExclusive).subtract(1, 'day').format('YYYY-MM-DD');
  return { from, to };
}
