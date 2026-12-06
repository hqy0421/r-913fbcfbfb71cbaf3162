import { readProject } from './project.mjs';

const guitar = {
  schemaVersion: 1,
  name: '六弦校样 A',
  scale: 648,
  fretCount: 22,
  nutWidth: 43,
  endWidth: 57,
  nutSpread: 35,
  bridgeSpread: 52.5,
  endAllowance: 15,
  toleranceMm: 0.2,
  toleranceCents: 8,
  strings: [
    { id: 's1', gauge: 0.25, setback: 0.6 },
    { id: 's2', gauge: 0.33, setback: 1.1 },
    { id: 's3', gauge: 0.43, setback: 1.8 },
    { id: 's4', gauge: 0.66, setback: 2.2 },
    { id: 's5', gauge: 0.91, setback: 2.9 },
    { id: 's6', gauge: 1.17, setback: 3.6 },
  ],
  measurements: [
    { stringId: 's1', fret: 1, x: 36.38 },
    { stringId: 's6', fret: 1, x: 36.71 },
    { stringId: 's1', fret: 12, x: 324 },
    { stringId: 's3', fret: 12, x: 323.54 },
    { stringId: 's6', fret: 12, x: 324.1 },
  ],
};

const tenor = {
  ...guitar,
  name: '四弦短板 B',
  scale: 432,
  fretCount: 17,
  nutWidth: 36,
  endWidth: 46,
  nutSpread: 28,
  bridgeSpread: 37,
  endAllowance: 10,
  toleranceMm: 0.15,
  toleranceCents: 7,
  strings: [
    { id: 's1', gauge: 0.56, setback: 1 },
    { id: 's2', gauge: 0.71, setback: 1.5 },
    { id: 's3', gauge: 0.85, setback: 2 },
    { id: 's4', gauge: 0.62, setback: 1.3 },
  ],
  measurements: [
    { stringId: 's2', fret: 5, x: 108.53 },
    { stringId: 's2', fret: 12, x: 216.12 },
    { stringId: 's3', fret: 12, x: 215.79 },
  ],
};

export const sampleLabels = ['六弦长板', '四弦短板'];

export function sampleProject(index = 0) {
  return readProject([guitar, tenor][index]);
}
