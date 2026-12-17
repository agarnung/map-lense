import type { FaceDetector, FaceLandmarker } from '@mediapipe/tasks-vision';
import type { FaceBox, FaceInfo } from '../types';
import { abortError } from './http';

const assetBase = new URL(import.meta.env.BASE_URL, window.location.href);

let enginePromise: Promise<FaceEngine> | null = null;

export function getFaceEngine(): Promise<FaceEngine> {
  enginePromise ??= FaceEngine.create().catch((err) => {
    enginePromise = null;
    throw err;
  });
  return enginePromise;
}

interface RawDetection {
  boundingBox?: {
    originX: number;
    originY: number;
    width: number;
    height: number;
  };
  categories: { score: number }[];
  keypoints?: { x: number; y: number; score?: number }[];
}

interface RawDetectionResult {
  detections: RawDetection[];
}

interface RawLandmarkResult {
  faceLandmarks: unknown[][];
}

export class FaceEngine {
  private constructor(
    private readonly shortRange: FaceDetector,
    private readonly fullRange: FaceDetector,
    private readonly landmarker: FaceLandmarker | null,
  ) {}

  static async create(): Promise<FaceEngine> {
    const mediapipe = await import('@mediapipe/tasks-vision');
    const vision = await mediapipe.FilesetResolver.forVisionTasks(
      new URL('mediapipe/wasm', assetBase).href,
    );

    const createDetector = async (model: string): Promise<FaceDetector | null> => {
      const modelAssetPath = new URL(`models/${model}`, assetBase).href;
      for (const delegate of ['CPU'] as const) {
        try {
          return await mediapipe.FaceDetector.createFromOptions(vision, {
            baseOptions: { modelAssetPath, delegate },
            runningMode: 'IMAGE',
            minDetectionConfidence: 0.35,
            minSuppressionThreshold: 0.3,
          });
        } catch {
          // Try the next delegate.
        }
      }
      return null;
    };

    const createLandmarker = async (): Promise<FaceLandmarker | null> => {
      const modelAssetPath = new URL(
        'models/face_landmarker.task',
        assetBase,
      ).href;
      for (const delegate of ['CPU'] as const) {
        try {
          return await mediapipe.FaceLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath, delegate },
            runningMode: 'IMAGE',
            numFaces: 1,
            minFaceDetectionConfidence: 0.5,
            minFacePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
            outputFaceBlendshapes: false,
            outputFacialTransformationMatrixes: false,
          });
        } catch {
          // Try the next delegate.
        }
      }
      return null;
    };

    const [shortRange, fullRange, landmarker] = await Promise.all([
      createDetector('blaze_face_short_range.tflite'),
      createDetector('blaze_face_full_range.tflite'),
      createLandmarker(),
    ]);

    if (!shortRange || !fullRange) {
      throw new Error('No se pudo inicializar el detector de caras');
    }
    return new FaceEngine(shortRange, fullRange, landmarker);
  }

  hasValidator(): boolean {
    return this.landmarker !== null;
  }

  detect(image: HTMLImageElement, model: 'short' | 'full'): FaceBox[] {
    const detector = model === 'short' ? this.shortRange : this.fullRange;
    const result = detector.detect(image) as RawDetectionResult;
    const boxes: FaceBox[] = [];
    for (const detection of result.detections) {
      const box = detection.boundingBox;
      if (!box || box.width <= 0 || box.height <= 0) continue;
      boxes.push({
        x: box.originX,
        y: box.originY,
        w: box.width,
        h: box.height,
        score: detection.categories[0]?.score ?? 0,
        model,
        keypoints: (detection.keypoints ?? []).map((keypoint) => ({
          x: keypoint.x,
          y: keypoint.y,
          score: keypoint.score ?? 0,
        })),
      });
    }
    return boxes;
  }

  validate(image: HTMLImageElement, box: FaceBox, strict: boolean): boolean {
    if (!this.landmarker) {
      return strict ? box.score >= 0.55 && geometryOk(box) : box.score >= 0.4;
    }
    const crop = cropCanvas(image, box, 0.2, 256);
    if (!crop) return false;
    try {
      const result = this.landmarker.detect(crop) as RawLandmarkResult;
      return result.faceLandmarks.length > 0;
    } catch {
      return box.score >= 0.55 && geometryOk(box);
    }
  }

  dispose(): void {
    this.shortRange.close();
    this.fullRange.close();
    this.landmarker?.close();
  }
}

function toArea(box: FaceBox): number {
  return box.w * box.h;
}

function byAreaDesc(a: FaceBox, b: FaceBox): number {
  return toArea(b) - toArea(a);
}

function iou(a: FaceBox, b: FaceBox): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (inter <= 0) return 0;
  return inter / (toArea(a) + toArea(b) - inter);
}

function geometryOk(box: FaceBox): boolean {
  const kp = box.keypoints;
  if (kp.length < 4) return true;
  const [eyeR, eyeL, nose, mouth] = kp;
  const eyeY = (eyeR.y + eyeL.y) / 2;
  if (!(eyeY < nose.y && nose.y < mouth.y)) return false;
  if (mouth.y - nose.y < 0.004) return false;
  if (Math.abs(eyeR.x - eyeL.x) < 0.015) return false;
  const minX = Math.min(eyeR.x, eyeL.x) - 0.08;
  const maxX = Math.max(eyeR.x, eyeL.x) + 0.08;
  if (nose.x < minX || nose.x > maxX) return false;
  return true;
}

function dedupeBoxes(boxes: FaceBox[]): FaceBox[] {
  const sorted = [...boxes].sort(byAreaDesc);
  const kept: FaceBox[] = [];
  for (const box of sorted) {
    if (kept.some((other) => iou(box, other) > 0.35)) continue;
    kept.push(box);
  }
  return kept;
}

export function loadImage(
  url: string,
  crossOrigin: boolean,
  signal?: AbortSignal,
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const image = new Image();
    if (crossOrigin) image.crossOrigin = 'anonymous';
    image.decoding = 'async';
    image.referrerPolicy = 'no-referrer';

    const cleanup = () => {
      image.onload = null;
      image.onerror = null;
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      cleanup();
      image.src = '';
      reject(abortError());
    };

    signal?.addEventListener('abort', onAbort, { once: true });
    image.onload = () => {
      cleanup();
      resolve(image);
    };
    image.onerror = () => {
      cleanup();
      reject(new Error('No se pudo cargar la imagen'));
    };
    image.src = url;
  });
}

export interface AnalysisResult {
  status: 'detected' | 'no-face';
  face: FaceInfo;
}

export function analyzeFaces(
  image: HTMLImageElement,
  engine: FaceEngine,
  validate: boolean,
): AnalysisResult {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;

  const empty: FaceInfo = {
    count: 0,
    confidence: 0,
    areaRatio: 0,
    boxes: [],
    engine: 'short',
    detectionWidth: width,
    detectionHeight: height,
  };

  const evaluate = (model: 'short' | 'full'): FaceBox[] => {
    const boxes = engine
      .detect(image, model)
      .sort(byAreaDesc)
      .slice(0, 12);
    const validated = boxes.filter(
      (box) => geometryOk(box) && engine.validate(image, box, validate),
    );
    return dedupeBoxes(validated);
  };

  let kept = evaluate('short');
  let primaryModel: 'short' | 'full' = 'short';
  if (kept.length === 0) {
    kept = evaluate('full');
    primaryModel = 'full';
  }
  if (kept.length === 0) return { status: 'no-face', face: empty };

  const primary = kept[0];
  const areaRatio = Math.min(toArea(primary) / (width * height), 1);
  const confidence = Math.max(...kept.map((box) => box.score));
  const cropUrl = cropFace(image, primary, 360);

  return {
    status: 'detected',
    face: {
      count: kept.length,
      confidence,
      areaRatio,
      cropUrl,
      boxes: kept,
      engine: primaryModel,
      detectionWidth: width,
      detectionHeight: height,
    },
  };
}

export function cropCanvas(
  image: HTMLImageElement,
  box: FaceBox,
  padding: number,
  size: number,
): HTMLCanvasElement | undefined {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const side = Math.max(box.w, box.h) * (1 + padding * 2);
  const centerX = box.x + box.w / 2;
  const centerY = box.y + box.h / 2 - (padding >= 0.5 ? box.h * 0.08 : 0);

  const sx = Math.max(0, Math.min(centerX - side / 2, width - side));
  const sy = Math.max(0, Math.min(centerY - side / 2, height - side));
  const sw = Math.min(side, width - sx);
  const sh = Math.min(side, height - sy);
  if (sw <= 0 || sh <= 0) return undefined;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, size, size);
  return canvas;
}

export function cropFace(
  image: HTMLImageElement,
  box: FaceBox,
  size = 360,
): string | undefined {
  const canvas = cropCanvas(image, box, 0.9, size);
  if (!canvas) return undefined;
  try {
    return canvas.toDataURL('image/jpeg', 0.86);
  } catch {
    return undefined;
  }
}

export function scorePhoto(
  face: FaceInfo | undefined,
  tier: number,
  scopeWeight: number,
  width?: number,
  height?: number,
): number {
  const tierWeight = (6 - tier) / 5;
  const portrait = width && height && height > width ? 1 : 0;
  if (!face || face.count === 0) {
    return scopeWeight * (tierWeight * 0.5 + portrait * 0.05);
  }
  const confidence = Math.min(face.confidence, 1);
  const area = Math.min(face.areaRatio * 3, 1);
  const group = Math.min(face.count, 3) / 3;
  const crowdPenalty = face.count > 12 ? 0.08 : 0;
  return (
    scopeWeight *
    (tierWeight * 0.42 +
      confidence * 0.22 +
      area * 0.2 +
      portrait * 0.1 +
      group * 0.06 -
      crowdPenalty)
  );
}
