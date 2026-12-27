// The map files the game is made from, as one zip that its credits page offers: the licence of the map they came from asks that whoever is
// given the game can have them, free and in a form a program can read. tools/release.mjs makes it afresh for each build, so it is never
// behind the files it holds. Nothing in it is packed smaller, since two versions of a packer may differ and a build is the same on any machine.
import { crc32 } from 'node:zlib';

export const NAME = 'rebuild/game/map-data.zip';
const TOWN = ['berths.bin.gz', 'buildings.bin.gz', 'districts.json', 'extract.json.gz', 'lamps.bin.gz', 'landmarks.bin.gz', 'landmarks.json', 'light4.bin.gz', 'light8.bin.gz', 'lightcolour.bin.gz', 'paths.bin.gz', 'sealights.json', 'storeys.bin.gz', 'streaks.bin.gz', 'town.json', 'traffic.bin.gz'];
export const FILES = {
  ...Object.fromEntries(['airport_geometry', 'bunkers', 'east_coast_geometry', 'landmarks', 'map_refinement', 'settlement', 'shore'].map((n) => [`map/${n}.json`, `assets/${n}.json`])),
  ...Object.fromEntries(TOWN.map((n) => [`town/${n}`, `rebuild/shared/town/${n}`])), 'airfield/lights.json': 'rebuild/shared/ground/lights.json', 'airfield/pavement.json': 'rebuild/shared/ground/pave.json',
};

export const ABOUT = `RANGE: map data

Contains information from OpenStreetMap, © OpenStreetMap contributors, https://www.openstreetmap.org/copyright
Source: Geofabrik Guernsey/Jersey extract, 10 September 2026.
These files are shared under the Open Database Licence 1.0: https://opendatacommons.org/licenses/odbl/1-0/

town/extract.json.gz
  The roads, buildings, land outlines, piers, lamps, sea lights and parishes taken from the map. The id of each is its OpenStreetMap way,
  or minus the relation.
map/
  The same map cut down for the game: settlement (houses), landmarks, shore (coast and sea walls), bunkers (forts and gun pits),
  airport_geometry and map_refinement (runway, taxiways, aprons and piers), east_coast_geometry (Gorey and St Catherine).
town/
  Tables worked out from the extract: house heights and lighting, street lamps and the light they throw, traffic, boats and sea lights.
  town.json says what each .bin.gz holds and where each field stands. Many of the values are estimates.
airfield/
  The runway and taxiway lamps, and how the pavement map is laid out.

What was changed: places are in metres from the airfield, x to the south and z to the west, with the plan at 0.85 of its real size;
outlines are rounded to between a centimetre and a decimetre; heights are added, and estimated where the map has none.
The game also carries these data as painted ground, pavement pictures and packed shapes, in the files under /game/ at its own address.

Not for navigation.
`;

// A zip whose files are stored as they are, all with the same date.
export function zip(files) {
  const parts = [], list = []; let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46), sum = crc32(data);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(0x21, 12); h.writeUInt32LE(sum, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(at, 42); parts.push(h, n, data); list.push(c, n); at += 30 + n.length + data.length;
  }
  const middle = Buffer.concat(list), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(middle.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, middle, end]);
}
export const mapData = (read) => zip([['README.txt', Buffer.from(ABOUT)], ...Object.entries(FILES).map(([to, from]) => [to, read(from)])]);
