export function cutList(plan, { first, last, spare, kerf, bundle }) {
  if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || last > plan.frets.length || first > last) {
    throw new Error("请选择工件上的一个连续品位范围。");
  }
  if (!Number.isFinite(spare) || spare < 0 || spare > 18 || !Number.isFinite(kerf) || kerf < 0 || kerf > 5) {
    throw new Error("夹持余量须在 0–18 mm，剪切损耗须在 0–5 mm。");
  }
  if (!Number.isFinite(bundle) || bundle < 30 || bundle > 2500) throw new Error("输入 30–2500 mm 的料条长度。");
  const pieces = plan.frets.slice(first - 1, last).map(fret => {
    const width = fret.halfWidth * 2;
    return { fret: fret.number, width, cut: width + spare * 2, used: width + spare * 2 + kerf };
  });
  const bars = [];
  const tooLong = [];
  for (const part of pieces.slice().sort((left, right) => right.used - left.used)) {
    if (part.used > bundle + 1e-8) {
      tooLong.push(part);
      continue;
    }
    let bar = bars.find(row => row.left >= part.used - 1e-8);
    if (!bar) {
      bar = { left: bundle, pieces: [] };
      bars.push(bar);
    }
    bar.left = Math.max(0, bar.left - part.used);
    bar.pieces.push(part);
  }
  const consumed = bars.reduce((length, bar) => length + bundle - bar.left, 0);
  return { bars, pieces, tooLong, consumed, leftover: bars.length * bundle - consumed, bundle, spare, kerf };
}

export function wireCsv(data) {
  const rows = [["料条", "剪切顺序", "品位", "品冠成品宽 mm", "下料 mm", "含剪切损耗用料 mm", "料条最终余料 mm"]];
  for (const [index, bar] of data.bars.entries()) {
    for (const [order, piece] of bar.pieces.entries()) {
      rows.push([index + 1, order + 1, piece.fret, piece.width.toFixed(3), piece.cut.toFixed(3),
        piece.used.toFixed(3), order === bar.pieces.length - 1 ? bar.left.toFixed(3) : ""]);
    }
  }
  return "\uFEFF" + rows.map(row => row.join(",")).join("\r\n") + "\r\n";
}
