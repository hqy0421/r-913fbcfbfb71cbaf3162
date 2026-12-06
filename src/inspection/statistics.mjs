function describe(cells) {
  const measured = cells.filter(cell => cell.measuredX !== null);
  const validCents = measured.map(cell => cell.cents).filter(value => value !== null);
  const values = measured.map(cell => cell.deltaMm);
  const max = measured.reduce((current, cell) =>
    !current || Math.abs(cell.deltaMm) > Math.abs(current.deltaMm) ? cell : current, null);
  const mean = array => array.length ? array.reduce((sum, item) => sum + item, 0) / array.length : null;
  return {
    total: cells.length, read: measured.length, pass: measured.filter(cell => cell.status === "pass").length,
    out: measured.filter(cell => cell.status === "outside").length,
    fail: measured.filter(cell => cell.status === "fail").length,
    average: mean(values), averageCents: mean(validCents),
    rms: values.length ? Math.sqrt(mean(values.map(value => value ** 2))) : null, max,
  };
}

export function summarizePlan(plan, report) {
  const cells = report.rows.flatMap(row => row.cells.map(cell => ({ ...cell, fret: row.fret })));
  const bands = plan.strings.map(string => ({
    id: string.id, title: "弦 " + string.number,
    ...describe(cells.filter(cell => cell.stringId === string.id)),
  }));
  const byFret = report.rows.map(row => ({
    id: row.fret, title: "第 " + row.fret + " 品",
    ...describe(cells.filter(cell => cell.fret === row.fret)),
  }));
  return { all: describe(cells), bands, frets: byFret, cells };
}

export function matchReadings(report, { wire = "", match = "", from = 1, to = 36 } = {}) {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from) {
    throw new Error("请选择有效的起始品位和结束品位。");
  }
  return report.cells.filter(entry => (!wire || wire === entry.stringId) && (!match || match === entry.status) &&
    entry.fret >= from && entry.fret <= to);
}

export function highestOutliers(rows) {
  return rows.filter(row => row.status === "fail" || row.status === "outside")
    .sort((a, b) => Math.abs(b.deltaMm) - Math.abs(a.deltaMm) || a.fret - b.fret || a.stringId.localeCompare(b.stringId));
}
