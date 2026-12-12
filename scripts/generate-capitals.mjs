import { execFileSync } from 'node:child_process';
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const cache = '/tmp/geonames-capitals';
const zip = join(cache, 'cities500.zip');
const cities = join(cache, 'cities500.txt');

await mkdir(cache, { recursive: true });
if (!existsSync(cities)) {
  if (!existsSync(zip)) {
    const res = await fetch('https://download.geonames.org/export/dump/cities500.zip');
    if (!res.ok) throw new Error(`cities500 download failed: ${res.status}`);
    await writeFile(zip, Buffer.from(await res.arrayBuffer()));
  }
  execFileSync('unzip', ['-o', '-q', zip, 'cities500.txt', '-d', cache]);
}

async function text(name) {
  const res = await fetch(`https://download.geonames.org/export/dump/${name}`);
  if (!res.ok) throw new Error(`${name} download failed: ${res.status}`);
  return res.text();
}

const [admin1Raw, admin2Raw, countryRaw] = await Promise.all([
  text('admin1CodesASCII.txt'),
  text('admin2Codes.txt'),
  text('countryInfo.txt'),
]);

const countries = new Map();
for (const line of countryRaw.split('\n')) {
  if (!line || line.startsWith('#')) continue;
  const f = line.split('\t');
  if (f.length < 9) continue;
  countries.set(f[0], {
    name: f[4],
    continent: f[8],
  });
}

const admin1 = new Map();
for (const line of admin1Raw.split('\n')) {
  if (!line) continue;
  const f = line.split('\t');
  if (f.length < 2) continue;
  admin1.set(f[0], f[1]);
}

const admin2 = new Map();
for (const line of admin2Raw.split('\n')) {
  if (!line) continue;
  const f = line.split('\t');
  if (f.length < 2) continue;
  admin2.set(f[0], f[1]);
}

const CONTINENT = {
  EU: 'Europe',
  NA: 'North America',
  SA: 'South America',
  AS: 'Asia',
  AF: 'Africa',
  OC: 'Oceania',
  AN: 'Antarctica',
};

const STOP = new Set([
  'de', 'del', 'la', 'las', 'los', 'el', 'the', 'of', 'and', 'y', 'e',
  'region', 'región', 'province', 'provincia', 'comunidad', 'community',
  'foral', 'autonoma', 'autónoma', 'autonomous', 'state', 'city', 'ciudad',
]);

function tokens(value) {
  const normalized = String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return new Set(normalized.split(' ').filter((t) => t && !STOP.has(t)));
}

function sameName(a, b) {
  const left = tokens(a);
  const right = tokens(b);
  if (left.size === 0 || right.size === 0) return false;
  let overlap = 0;
  for (const token of left) if (right.has(token)) overlap += 1;
  return overlap >= Math.max(1, Math.ceil(Math.min(left.size, right.size) * 0.5));
}

function normalize(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function containsName(city, adm) {
  const left = normalize(city);
  const right = normalize(adm);
  return left.length > 2 && right.includes(left);
}

const LEVELS = new Map([
  ['PPLC', { tier: 0, level: 0 }],
  ['PPLA', { tier: 1, level: 1 }],
  ['PPLA2', { tier: 2, level: 2 }],
]);

const features = [];
const seen = new Set();
const raw = execFileSync('cat', [cities], { maxBuffer: 128 * 1024 * 1024 }).toString('utf8');
for (const line of raw.split('\n')) {
  const f = line.split('\t');
  if (f.length < 15) continue;
  const featureCode = f[7];
  const info = LEVELS.get(featureCode);
  if (!info && featureCode !== 'PPLA3') continue;
  const iso2 = f[8];
  const country = countries.get(iso2);
  if (!country) continue;
  const name = f[1];
  const adm1Code = f[10];
  const adm2Code = f[11];
  const adm1 =
    admin1.get(`${iso2}.${adm1Code}`) ??
    admin1.get(`${iso2}.${adm2Code}`) ??
    '';
  const adm2 = admin2.get(`${iso2}.${adm1Code}.${adm2Code}`) ?? '';
  let tier = info?.tier;
  if (featureCode === 'PPLA3') {
    if (!adm2 || !containsName(name, adm2)) continue;
    tier = 2;
  }
  if (
    (featureCode === 'PPLC' || featureCode === 'PPLA') &&
    adm2 &&
    containsName(name, adm2) &&
    !/county|parish|borough/i.test(adm2)
  ) {
    tier = 2;
  }
  const lat = Number(f[4]);
  const lng = Number(f[5]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
  const key = `${name}|${iso2}|${lat}|${lng}`;
  if (seen.has(key)) continue;
  seen.add(key);
  features.push({
    type: 'Feature',
    properties: {
      name,
      nameAscii: f[2],
      country: country.name,
      countryCode: iso2,
      continent: CONTINENT[country.continent] ?? country.continent,
      adm1,
      adm2,
      tier,
      level: info?.level ?? 3,
      population: Number(f[14]) || 0,
      lat,
      lng,
    },
    geometry: { type: 'Point', coordinates: [lng, lat] },
  });
}

features.sort((a, b) => a.properties.name.localeCompare(b.properties.name));

const byCountry = new Map();
for (const feature of features) {
  const code = feature.properties.countryCode;
  if (!byCountry.has(code)) byCountry.set(code, []);
  byCountry.get(code).push(feature);
}

const outDir = join(root, 'public/data/capitals');
await mkdir(outDir, { recursive: true });
for (const [code, list] of byCountry) {
  await writeFile(
    join(outDir, `${code}.geojson`),
    JSON.stringify({ type: 'FeatureCollection', features: list }),
    'utf8',
  );
}
console.log(`[capitals] wrote ${features.length} administrative capitals in ${byCountry.size} country files`);
const byTier = {};
for (const f of features) byTier[f.properties.tier] = (byTier[f.properties.tier] ?? 0) + 1;
console.log('[capitals] tiers', byTier);
