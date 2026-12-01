import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toRangeFromDatesSet } from '../src/utils/agendaRange.js';

describe('ProfessionalAgenda toRangeFromDatesSet (HU-04)', () => {
  it('en vista mensual (dayGridMonth) acota exactamente al mes seleccionado y excluye días de relleno adyacentes', () => {
    const result = toRangeFromDatesSet({
      startStr: '2026-12-28T00:00:00-05:00',
      endStr: '2027-02-08T00:00:00-05:00',
      view: {
        type: 'dayGridMonth',
        currentStart: new Date(2027, 0, 1),
        currentEnd: new Date(2027, 1, 1),
      },
    });

    assert.deepEqual(result, { from: '2027-01-01', to: '2027-01-31' });
  });

  it('en vista semanal (timeGridWeek) conserva el rango exacto lunes-domingo', () => {
    const result = toRangeFromDatesSet({
      startStr: '2027-01-04T00:00:00-05:00',
      endStr: '2027-01-11T00:00:00-05:00',
      view: { type: 'timeGridWeek' },
    });

    assert.deepEqual(result, { from: '2027-01-04', to: '2027-01-10' });
  });

  it('en vista diaria (timeGridDay) conserva exactamente el día seleccionado', () => {
    const result = toRangeFromDatesSet({
      startStr: '2026-12-31T00:00:00-05:00',
      endStr: '2027-01-01T00:00:00-05:00',
      view: { type: 'timeGridDay' },
    });

    assert.deepEqual(result, { from: '2026-12-31', to: '2026-12-31' });
  });
});
