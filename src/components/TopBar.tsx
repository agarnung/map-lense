import {
  CircleHelp,
  Github,
  Globe2,
  Languages,
  Loader2,
  LocateFixed,
  Moon,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from 'lucide-react';
import { APP, appText } from '../config';
import { useI18n } from '../i18n';
import type { Theme } from '../types';

interface TopBarProps {
  onSurprise: () => void;
  onLocate: () => void;
  onSearch: () => void;
  onAbout: () => void;
  onSettings: () => void;
  settingsOpen: boolean;
  locating: boolean;
  theme: Theme;
  onToggleTheme: () => void;
}

export function TopBar({
  onSurprise,
  onLocate,
  onSearch,
  onAbout,
  onSettings,
  settingsOpen,
  locating,
  theme,
  onToggleTheme,
}: TopBarProps) {
  const { t, lang, setLang } = useI18n();
  const app = appText(lang);

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand__mark">
          <Globe2 size={19} />
        </span>
        <span className="brand__text">
          <span className="brand__name">{app.name}</span>
          <span className="brand__tag">beta</span>
        </span>
      </div>

      <div className="topbar__actions">
        <button
          type="button"
          className="btn btn--ghost"
          onClick={onSurprise}
          aria-label={t('topbar.surprise')}
          title={t('topbar.surprise')}
        >
          <Sparkles size={15} />
          <span>{t('topbar.surprise')}</span>
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          onClick={onLocate}
          disabled={locating}
          aria-label={t('topbar.locate')}
          title={t('topbar.locate')}
        >
          {locating ? (
            <Loader2 size={15} className="spin" />
          ) : (
            <LocateFixed size={15} />
          )}
          <span>{t('topbar.locate')}</span>
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          onClick={onSearch}
          aria-label={t('topbar.searchTitle')}
          title={t('topbar.searchTitle')}
        >
          <Search size={15} />
          <span>{t('topbar.search')}</span>
        </button>
        <button
          type="button"
          className={`btn ${settingsOpen ? 'btn--primary' : 'btn--ghost'}`}
          onClick={onSettings}
          aria-expanded={settingsOpen}
          aria-label={t('topbar.settingsTitle')}
          title={t('topbar.settingsTitle')}
        >
          <SlidersHorizontal size={15} />
          <span>{t('topbar.settings')}</span>
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          onClick={onAbout}
          aria-label={t('topbar.about')}
          title={t('topbar.about')}
        >
          <CircleHelp size={15} />
          <span>{t('topbar.about')}</span>
        </button>
        <a
          className="btn btn--coffee"
          href={APP.coffee}
          target="_blank"
          rel="noreferrer"
          aria-label={t('topbar.coffeeTitle')}
          title={t('topbar.coffeeTitle')}
        >
          <span aria-hidden="true">☕</span>
          <span>{t('topbar.coffee')}</span>
        </a>
        <button
          type="button"
          className="btn btn--ghost btn--lang"
          onClick={() => setLang(lang === 'es' ? 'en' : 'es')}
          aria-label={t('topbar.language')}
          title={t('topbar.language')}
        >
          <Languages size={15} />
          <span>{lang.toUpperCase()}</span>
        </button>
        <button
          type="button"
          className="icon-button"
          onClick={onToggleTheme}
          aria-label={
            theme === 'dark' ? t('topbar.themeLight') : t('topbar.themeDark')
          }
          title={
            theme === 'dark' ? t('topbar.themeLight') : t('topbar.themeDark')
          }
        >
          {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>
        <a
          className="icon-button"
          href={APP.github}
          target="_blank"
          rel="noreferrer"
          aria-label={t('topbar.github')}
          title={t('topbar.github')}
        >
          <Github size={17} />
        </a>
      </div>
    </header>
  );
}
