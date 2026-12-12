import {
  Check,
  Image,
  Layers,
  Loader2,
  MapPin,
  ScanFace,
  Search,
  X,
} from 'lucide-react';
import type { ExploreStatus } from '../hooks/useExplore';
import { useI18n } from '../i18n';
import type { StageState } from '../types';

const ICONS = {
  place: MapPin,
  resolve: Search,
  sources: Layers,
  images: Image,
  faces: ScanFace,
} as const;

interface PipelineStatusProps {
  stages: StageState[];
  status: ExploreStatus;
  error: string | null;
}

export function PipelineStatus({ stages, status, error }: PipelineStatusProps) {
  const { t } = useI18n();
  const faces = stages.find((stage) => stage.id === 'faces');
  const active = status === 'locating' || status === 'running';
  const match = faces?.detail?.match(/^(\d+)\s*\/\s*(\d+)$/);
  const progress =
    match && Number(match[2]) > 0 ? Number(match[1]) / Number(match[2]) : 0;

  return (
    <section className="pipeline" aria-label={t('pipeline.aria')}>
      <ol className="pipeline__steps">
        {stages.map((stage) => {
          const Icon = ICONS[stage.id as keyof typeof ICONS] ?? MapPin;
          return (
            <li key={stage.id} className={`step step--${stage.status}`}>
              <span className="step__icon">
                {stage.status === 'active' ? (
                  <Loader2 size={15} className="spin" />
                ) : stage.status === 'done' ? (
                  <Check size={15} />
                ) : stage.status === 'error' ? (
                  <X size={15} />
                ) : (
                  <Icon size={15} />
                )}
              </span>
              <span className="step__label">{t(`stage.${stage.id}`)}</span>
              {stage.detail && <span className="step__detail">{stage.detail}</span>}
            </li>
          );
        })}
      </ol>

      {active && faces?.status === 'active' && (
        <div className="pipeline__bar" aria-hidden="true">
          <span style={{ width: `${Math.max(progress * 100, 8)}%` }} />
        </div>
      )}

      {error && <p className="pipeline__error">{error}</p>}
    </section>
  );
}
