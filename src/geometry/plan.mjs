export function fretPosition(scale, fret) {
  return scale * -Math.expm1(-Math.LN2 * fret / 12);
}

export function stringY(string, x) {
  return string.nutY + x / string.saddleX * (string.saddleY - string.nutY);
}

function interpolate(from, to, fraction) {
  return from + (to - from) * fraction;
}

export function makePlan(project) {
  const { scale, fretCount, nutWidth, endWidth, endAllowance, nutSpread, bridgeSpread } = project;
  const endX = fretPosition(scale, fretCount) + endAllowance;
  const strings = project.strings.map((string, index) => {
    const lane = index / (project.strings.length - 1) - 0.5;
    const line = {
      ...string,
      number: index + 1,
      nutY: nutSpread * lane,
      saddleY: bridgeSpread * lane,
      saddleX: scale + string.setback,
    };
    const endY = stringY(line, endX);
    return {
      ...line,
      endY,
      nutClearance: nutWidth / 2 - Math.abs(line.nutY) - string.gauge / 2,
      endClearance: endWidth / 2 - Math.abs(endY) - string.gauge / 2,
    };
  });

  const frets = Array.from({ length: fretCount }, (_, index) => {
    const number = index + 1;
    const x = fretPosition(scale, number);
    return {
      number,
      x,
      halfWidth: interpolate(nutWidth, endWidth, x / endX) / 2,
      crossings: strings.map((string) => ({ stringId: string.id, x, y: stringY(string, x) })),
    };
  });

  // A linear string envelope stays inside linear board edges if both ends fit.
  const conflicts = [];
  for (const string of strings) {
    if (string.nutClearance < 0) conflicts.push(`第 ${string.number} 弦在琴枕处压过板边。`);
    if (string.endClearance < 0) conflicts.push(`第 ${string.number} 弦在板尾压过板边。`);
    if (endX >= string.saddleX) conflicts.push(`第 ${string.number} 弦鞍须位于板尾之后。`);
  }
  for (let index = 1; index < strings.length; index++) {
    const left = strings[index - 1];
    const right = strings[index];
    const radii = (left.gauge + right.gauge) / 2;
    if (right.nutY - left.nutY < radii || right.endY - left.endY < radii) {
      conflicts.push(`第 ${left.number}、${right.number} 弦在板面范围内相碰。`);
    }
  }
  return { nutWidth, endWidth, endX, strings, frets, conflicts };
}
