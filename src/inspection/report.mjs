import { measurementKey } from '../design/project.mjs';

export function evaluateReading(project, plan, fret, string, measuredX) {
  const idealX = fret.crossings.find((crossing) => crossing.stringId === string.id).x;
  if (measuredX === undefined) {
    return { idealX, measuredX: null, deltaMm: null, cents: null, status: 'missing' };
  }
  const deltaMm = measuredX - idealX;
  if (measuredX >= string.saddleX || measuredX > plan.endX) {
    return { idealX, measuredX, deltaMm, cents: null, status: 'outside' };
  }
  // For a straight projected string the longitudinal ratio equals the along-string ratio.
  const cents = -1200 * Math.log1p(-measuredX / string.saddleX) / Math.LN2 - fret.number * 100;
  const status = Math.abs(deltaMm) <= project.toleranceMm + 1e-9
    && Math.abs(cents) <= project.toleranceCents + 1e-9 ? 'pass' : 'fail';
  return { idealX, measuredX, deltaMm, cents, status };
}

export function makeReport(project, plan) {
  const readings = new Map(project.measurements.map(
    (row) => [measurementKey(row.stringId, row.fret), row.x],
  ));
  const totals = { pass: 0, fail: 0, missing: 0, outside: 0 };
  const rows = plan.frets.map((fret) => ({
    fret: fret.number,
    cells: plan.strings.map((string) => {
      const reading = readings.get(measurementKey(string.id, fret.number));
      const cell = evaluateReading(project, plan, fret, string, reading);
      totals[cell.status]++;
      return { stringId: string.id, ...cell };
    }),
  }));
  return { rows, totals };
}
