import { cp, mkdir, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const wasmSrc = join(root, 'node_modules/@mediapipe/tasks-vision/wasm');
const wasmDst = join(root, 'public/mediapipe/wasm');
const modelsDir = join(root, 'public/models');

const MODELS = [
  {
    file: 'blaze_face_short_range.tflite',
    url: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
  },
  {
    file: 'blaze_face_full_range.tflite',
    url: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_full_range/float16/1/blaze_face_full_range.tflite',
  },
  {
    file: 'face_landmarker.task',
    url: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
  },
];

async function copyWasm() {
  if (!existsSync(wasmSrc)) {
    console.error('[assets] MediaPipe wasm not found. Run `npm install` first.');
    process.exit(1);
  }
  await mkdir(wasmDst, { recursive: true });
  await cp(wasmSrc, wasmDst, { recursive: true });
  console.log('[assets] MediaPipe wasm -> public/mediapipe/wasm');
}

async function downloadModels() {
  await mkdir(modelsDir, { recursive: true });
  for (const model of MODELS) {
    const dest = join(modelsDir, model.file);
    if (existsSync(dest)) {
      const s = await stat(dest);
      if (s.size > 100_000) {
        console.log(`[assets] ${model.file} already present (${(s.size / 1024).toFixed(0)} KB)`);
        continue;
      }
    }
    console.log(`[assets] downloading ${model.file} ...`);
    const res = await fetch(model.url);
    if (!res.ok) throw new Error(`Failed to download ${model.url}: ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    await writeFile(dest, buf);
    console.log(`[assets] ${model.file} (${(buf.length / 1024).toFixed(0)} KB)`);
  }
}

await copyWasm();
await downloadModels();
console.log('[assets] ready.');
