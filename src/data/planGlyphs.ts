// Equipment glyphs on the plan. Each lights up when its breaker is on.
// Positions follow Joseph's room-by-room list of 8 Nov 2026 (see data/rooms.ts
// for the container layout and scale).
export type Glyph = { item: string; kind: 'box' | 'disc' | 'fan' | 'ac' | 'light' | 'meter'; x: number; y: number; w?: number; h?: number; r?: number }

const T5_ROW = (y: number): Glyph[] => Array.from({ length: 8 }, (_, i) => ({ item: 't5', kind: 'light' as const, x: 250 + i * 46, y, w: 36, h: 3 }))

export const GLYPHS: Glyph[] = [
  // lab: two FFUs on the back-left table, one in the wall to packing
  { item: 'ffu', kind: 'box', x: 68, y: 52, w: 26, h: 56 },
  { item: 'ffu', kind: 'box', x: 98, y: 52, w: 26, h: 56 },
  { item: 'ffu-wall', kind: 'box', x: 104, y: 313, w: 56, h: 14 },
  { item: 'aa75x', kind: 'disc', x: 150, y: 70, r: 13 },
  { item: 'stir', kind: 'disc', x: 141, y: 151, r: 6 },
  { item: 'stir', kind: 'disc', x: 157, y: 151, r: 6 },
  { item: 'stir', kind: 'disc', x: 141, y: 167, r: 6 },
  { item: 'stir', kind: 'disc', x: 157, y: 167, r: 6 },
  { item: 'zvs', kind: 'box', x: 136, y: 190, w: 18, h: 10 },
  { item: 'sealer', kind: 'box', x: 68, y: 200, w: 40, h: 10 },
  { item: 'chest', kind: 'box', x: 128, y: 250, w: 36, h: 30 },
  { item: 's4-lab', kind: 'fan', x: 76, y: 296, r: 7 },
  { item: 'led-lab', kind: 'light', x: 70, y: 150, w: 40, h: 5 },
  { item: 'led-lab', kind: 'light', x: 70, y: 245, w: 40, h: 5 },
  // packing: two 36k units, storage, bagger, intake
  { item: 'lennox36a', kind: 'ac', x: 68, y: 330, w: 40, h: 40 },
  { item: 'lennox36b', kind: 'ac', x: 68, y: 380, w: 40, h: 40 },
  { item: 'led-pack', kind: 'light', x: 68, y: 440, w: 40, h: 5 },
  { item: 'led-pack', kind: 'light', x: 68, y: 455, w: 40, h: 5 },
  { item: 'thor', kind: 'box', x: 70, y: 522, w: 44, h: 30 },
  { item: 'pump', kind: 'disc', x: 128, y: 537, r: 8 },
  { item: 'co2-pack', kind: 'meter', x: 150, y: 560, w: 8, h: 8 },
  { item: 's10', kind: 'fan', x: 150, y: 586, r: 10 },
  // cook room: boiler with two elements, steam box cart, four MegaChefs
  { item: 'heat-c12', kind: 'box', x: 180, y: 115, w: 44, h: 30 },
  { item: 'heat-c12b', kind: 'box', x: 180, y: 149, w: 44, h: 30 },
  { item: 'mega1', kind: 'disc', x: 199, y: 257, r: 13 },
  { item: 'mega2', kind: 'disc', x: 233, y: 257, r: 13 },
  { item: 'mega3', kind: 'disc', x: 199, y: 291, r: 13 },
  { item: 'mega4', kind: 'disc', x: 233, y: 291, r: 13 },
  // incubation (lower container)
  { item: 'lennox12a', kind: 'ac', x: 330, y: 380, w: 50, h: 14 },
  { item: 'lennox12b', kind: 'ac', x: 560, y: 380, w: 50, h: 14 },
  { item: 'co2-inc', kind: 'meter', x: 186, y: 386, w: 8, h: 8 },
  { item: 's4-inc', kind: 'fan', x: 720, y: 394, r: 8 },
  { item: 'led-inc', kind: 'light', x: 300, y: 428, w: 40, h: 5 },
  { item: 'led-inc', kind: 'light', x: 450, y: 428, w: 40, h: 5 },
  { item: 'led-inc', kind: 'light', x: 600, y: 428, w: 40, h: 5 },
  { item: 'floorfan', kind: 'fan', x: 236, y: 476, r: 9 },
  { item: 'floorfan', kind: 'fan', x: 400, y: 476, r: 9 },
  { item: 'floorfan', kind: 'fan', x: 560, y: 476, r: 9 },
  { item: 'floorfan', kind: 'fan', x: 716, y: 476, r: 9 },
  // fruiting (upper container)
  { item: 'co2-fruit', kind: 'meter', x: 210, y: 494, w: 8, h: 8 },
  { item: 's8', kind: 'fan', x: 188, y: 514, r: 9 },
  { item: 's8', kind: 'fan', x: 188, y: 576, r: 9 },
  { item: 'tac', kind: 'box', x: 206, y: 534, w: 22, h: 20 },
  { item: 'inkbird', kind: 'meter', x: 704, y: 492, w: 8, h: 8 },
  { item: 'hurricane', kind: 'fan', x: 717, y: 514, r: 10 },
  { item: 'hurricane', kind: 'fan', x: 717, y: 576, r: 10 },
  ...T5_ROW(536),
  ...T5_ROW(544),
  // outside under the roof: two Fogel 3-door reach-ins against the fruiting
  // long wall, left of the back door (door about 1 m from the back end)
  { item: 'fogel1', kind: 'box', x: 456, y: 604, w: 90, h: 34 },
  { item: 'fogel2', kind: 'box', x: 550, y: 604, w: 90, h: 34 },
]

