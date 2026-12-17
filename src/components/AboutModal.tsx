import { useEffect, useRef } from 'react';
import {
  Coffee,
  Database,
  Layers,
  MapPin,
  ScanFace,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { APP, SOURCE_ORDER, SOURCES, sourceText } from '../config';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useI18n } from '../i18n';

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
}

const STEPS = [
  { icon: MapPin, key: 'step1' },
  { icon: SlidersHorizontal, key: 'step2' },
  { icon: Database, key: 'step3' },
  { icon: ScanFace, key: 'step4' },
  { icon: Sparkles, key: 'step5' },
];

const STACK = [
  'React',
  'TypeScript',
  'Vite',
  'MapLibre GL',
  'OpenFreeMap',
  'Esri',
  'MediaPipe',
  'FaceLandmarker',
  'Wikimedia Commons',
  'Wikidata',
  'Openverse',
  'BigDataCloud',
  'Natural Earth',
];

export function AboutModal({ open, onClose }: AboutModalProps) {
  const { t, lang } = useI18n();
  const contentRef = useRef<HTMLDivElement>(null);
  useFocusTrap(open, contentRef);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={t('about.aria')}>
      <button
        type="button"
        className="modal__backdrop"
        onClick={onClose}
        aria-label={t('about.close')}
      />
      <div className="modal__content" ref={contentRef}>
        <button
          type="button"
          className="modal__close icon-button"
          onClick={onClose}
          aria-label={t('about.close')}
        >
          <X size={18} />
        </button>

        <span className="modal__eyebrow">{t('about.eyebrow')}</span>
        <h2 className="modal__title">{t('about.title')}</h2>
        <p className="modal__lead">{t('about.lead')}</p>

        <div className="about-steps">
          {STEPS.map((step) => (
            <div key={step.key} className="about-step">
              <span className="about-step__icon">
                <step.icon size={17} />
              </span>
              <div>
                <h3>{t(`about.${step.key}.title`)}</h3>
                <p>{t(`about.${step.key}.text`)}</p>
              </div>
            </div>
          ))}
        </div>

        <h3 className="modal__section">{t('about.sources')}</h3>
        <ol className="tier-ladder">
          {SOURCE_ORDER.map((id) => {
            const meta = SOURCES[id];
            const source = sourceText(meta, lang);
            return (
              <li key={id} className="tier-ladder__item">
                <span className="tier-ladder__rank" style={{ color: meta.accent }}>
                  {meta.tier}
                </span>
                <span>
                  <strong>{source.name}</strong>
                  <span>{source.description}</span>
                </span>
              </li>
            );
          })}
        </ol>

        <div className="about-columns">
          <section>
            <h3 className="modal__section">
              <ShieldCheck size={16} /> {t('about.privacy')}
            </h3>
            <p>{t('about.privacyText')}</p>
          </section>
          <section>
            <h3 className="modal__section">
              <Layers size={16} /> {t('about.granularity')}
            </h3>
            <p>{t('about.granularityText')}</p>
          </section>
        </div>

        <h3 className="modal__section">{t('about.builtWith')}</h3>
        <div className="chips">
          {STACK.map((item) => (
            <span key={item} className="chip">
              {item}
            </span>
          ))}
        </div>

        <p className="modal__credits">{t('about.credits')}</p>

        <a
          className="btn btn--coffee btn--wide"
          href={APP.coffee}
          target="_blank"
          rel="noreferrer"
        >
          <Coffee size={16} /> {t('about.coffee')}
        </a>
      </div>
    </div>
  );
}
