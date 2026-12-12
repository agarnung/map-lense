import { ArrowDown, Layers, MapPin, ScanFace, Sparkles } from 'lucide-react';
import { appText } from '../config';
import { useI18n } from '../i18n';

interface HeroProps {
  onSurprise: () => void;
}

export function Hero({ onSurprise }: HeroProps) {
  const { t, lang } = useI18n();
  const app = appText(lang);

  return (
    <div className="hero">
      <span className="hero__eyebrow">{t('hero.eyebrow')}</span>
      <h1 className="hero__title">{app.name}</h1>
      <p className="hero__text">{t('hero.text')}</p>

      <div className="hero__features">
        <span>
          <Layers size={14} /> {t('hero.sources')}
        </span>
        <span>
          <ScanFace size={14} /> {t('hero.faces')}
        </span>
        <span>
          <MapPin size={14} /> {t('hero.browser')}
        </span>
      </div>

      <button type="button" className="btn btn--primary btn--wide" onClick={onSurprise}>
        <Sparkles size={16} /> {t('topbar.surprise')}
      </button>

      <p className="hero__hint">
        <ArrowDown size={14} /> {t('hero.hint')}
      </p>
    </div>
  );
}
