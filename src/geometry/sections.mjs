import { stringY } from "./plan.mjs";

export function boundsAt(plan, x) {
  if (!Number.isFinite(x) || x < 0 || x > plan.endX) throw new Error("横截面需要落在指板内。");
  const width = plan.nutWidth + (plan.endWidth - plan.nutWidth) * x / plan.endX;
  const bounds = { left: -width / 2, right: width / 2 };
  const wires = plan.strings.map((string) => {
    const center = stringY(string, x);
    const radius = string.gauge / 2;
    return {
      id: string.id, number: string.number, center, gauge: string.gauge,
      left: center - radius, right: center + radius,
      edgeLeft: center - radius - bounds.left, edgeRight: bounds.right - center - radius,
    };
  });
  const gaps = wires.slice(0, -1).map((first, index) => {
    const second = wires[index + 1];
    return { first: first.number, second: second.number, center: second.center - first.center,
      clear: second.left - first.right };
  });
  return {
    x, width, bounds, wires, gaps,
    narrowest: Math.min(wires[0].edgeLeft, wires.at(-1).edgeRight),
    clear: Math.min(...gaps.map(interval => interval.clear)),
  };
}

export function stationList(plan) {
  return [
    { key: "nut", title: "琴枕接触线", x: 0 },
    ...plan.frets.map(point => ({ key: "fret-" + point.number, title: "第 " + point.number + " 品", x: point.x })),
    { key: "tail", title: "板尾", x: plan.endX },
  ];
}

export function fretSpacing(plan) {
  const stations = stationList(plan);
  return stations.slice(1).map((point, index) => {
    const first = stations[index];
    const width = boundsAt(plan, point.x);
    return { ...point, gap: point.x - first.x, previous: first.title, width: width.width,
      edge: width.narrowest, clear: width.clear };
  });
}

export function longitudinalProfile(plan, id, base = stationList(plan)) {
  if (!plan.strings.some(string => string.id === id)) throw new Error("工件中没有所选弦。");
  return base.map(station => {
    const profile = boundsAt(plan, station.x);
    const wire = profile.wires.find(entry => entry.id === id);
    return { ...station, center: wire.center, left: wire.left, right: wire.right,
      gauge: wire.gauge, width: profile.width, edgeLeft: wire.edgeLeft, edgeRight: wire.edgeRight };
  });
}
