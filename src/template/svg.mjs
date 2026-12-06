const margin = 12;
const ruleLength = 100;
const precision = (value) => Number(value.toFixed(6));

function line(x1, y1, x2, y2, attributes = '') {
  return `<line x1="${precision(x1)}" y1="${precision(y1)}" x2="${precision(x2)}" y2="${precision(y2)}" ${attributes}/>`;
}

function boardMarks(plan, interactive) {
  const nut = plan.nutWidth / 2;
  const end = plan.endWidth / 2;
  const polygon = [[0, -nut], [plan.endX, -end], [plan.endX, end], [0, nut]]
    .map((point) => point.map(precision).join(',')).join(' ');
  const frets = plan.frets.map((fret) => [
    line(fret.x, -fret.halfWidth, fret.x, fret.halfWidth, 'class="fret-line"'),
    `<text x="${precision(fret.x)}" y="${precision(fret.halfWidth + 5)}" text-anchor="middle">${fret.number}</text>`,
  ].join('')).join('');
  const strings = plan.strings.map((string) =>
    line(0, string.nutY, plan.endX, string.endY, `class="string-line" stroke-width="${precision(Math.max(0.13, string.gauge * 0.28))}"`),
  ).join('');
  const points = interactive ? plan.frets.flatMap((fret) => fret.crossings.map((crossing) =>
    `<circle class="crossing" data-fret="${fret.number}" data-string="${crossing.stringId}" cx="${precision(crossing.x)}" cy="${precision(crossing.y)}" r="1.45"/>`,
  )).join('') : '';
  return `<polygon class="outline" points="${polygon}"/>${line(0, 0, plan.endX, 0, 'class="axis"')}${strings}${frets}${points}`;
}

const drawingStyle = `
  .outline { fill: #fff; stroke: #162422; stroke-width: .42 }
  .fret-line { stroke: #162422; stroke-width: .32 }
  .string-line { stroke: #47695e }
  .axis { stroke: #b1bcb7; stroke-width: .23; stroke-dasharray: 2 1 }
  text { fill: #162422; font: 3.4px system-ui, sans-serif }
`;

export function previewSvg(plan) {
  const y = Math.max(plan.nutWidth, plan.endWidth) / 2 + margin;
  return `<svg viewBox="-${margin} -${y} ${precision(plan.endX + margin * 2)} ${y * 2}"
      role="img" aria-label="可点击弦品交点的指板俯视图">
    <style>${drawingStyle}
      .outline { fill: #e9f1e8 } .crossing { fill: transparent; cursor: pointer }
      .crossing:hover, .crossing.active { fill: #ac4a20 }
    </style>${boardMarks(plan, true)}</svg>`;
}

export function templateSvg(plan) {
  if (plan.conflicts.length) throw new Error('先处理板面装配冲突，再生成纸样。');
  const halfWidth = Math.max(plan.nutWidth, plan.endWidth) / 2;
  const width = precision(Math.max(plan.endX, ruleLength) + margin * 2);
  const height = precision(halfWidth * 2 + 42);
  const ticks = Array.from({ length: 11 }, (_, index) => {
    const x = index * 10;
    return line(x, 0, x, index % 5 === 0 ? -3 : -1.5);
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}">
    <title>Stringbed 指板校样 · 1:1</title>
    <style>${drawingStyle}</style>
    <g transform="translate(${margin} ${halfWidth + 18})">
      ${boardMarks(plan, false)}
      <text x="0" y="${-halfWidth - 5}">琴枕接触线 · X=0</text>
      <text x="${precision(plan.endX)}" y="${-halfWidth - 5}" text-anchor="end">板尾</text>
    </g>
    <g transform="translate(${margin} ${height - 9})" stroke="#162422" stroke-width=".28">
      ${line(0, 0, ruleLength, 0)}${ticks}
      <text x="0" y="5" stroke="none">100 mm · 请用实际大小输出</text>
    </g>
  </svg>`;
}
