import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const BASE = 'https://www.geoboundaries.org/api/current/gbOpen';
const LEVELS = [
  { level: 'ADM1', out: 'public/data/regions.geojson', simplify: '8%' },
  { level: 'ADM2', out: 'public/data/provinces.geojson', simplify: '2%' },
];

async function list(level) {
  const res = await fetch(`${BASE}/ALL/${level}/`);
  if (!res.ok) throw new Error(`${level} list ${res.status}`);
  return res.json();
}

async function build({ level, out, simplify }) {
  const entries = await list(level);
  const merged = `/tmp/${level.toLowerCase()}-all.geojson`;
  if (existsSync(merged)) {
    console.log(`[${level}] reuse ${merged}`);
  } else {
  const features = [];
  let index = 0;
  let done = 0;
  const workers = Array.from({ length: 20 }, async () => {
    while (index < entries.length) {
      const entry = entries[index++];
      const url = entry.simplifiedGeometryGeoJSON;
      if (!url) continue;
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const data = await res.json();
        for (const feature of data.features ?? []) {
          features.push(feature);
        }
      } catch {
        // Skip failed country.
      }
      done += 1;
      if (done % 25 === 0) {
        console.log(`[${level}] ${done}/${entries.length} countries, ${features.length} features`);
      }
    }
  });
  await Promise.all(workers);
  await writeFile(merged, JSON.stringify({ type: 'FeatureCollection', features }));
  console.log(`[${level}] merged ${features.length} features -> ${merged}`);
  }
  execFileSync('npx', ['--no-install', 'mapshaper',
    merged,
    '-simplify',
    simplify,
    'keep-shapes',
    '-o',
    out,
    'format=geojson',
  ], { stdio: 'inherit' });
  console.log(`[${level}] wrote ${out}`);
}

for (const config of LEVELS) {
  await build(config);
}
