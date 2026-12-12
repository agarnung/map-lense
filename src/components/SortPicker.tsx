import { SORT_MODES, sortModeText } from '../config';
import { useI18n } from '../i18n';
import type { SortMode } from '../types';

interface SortPickerProps {
  value: SortMode;
  onChange: (value: SortMode) => void;
}

export function SortPicker({ value, onChange }: SortPickerProps) {
  const { t, lang } = useI18n();

  return (
    <div className="sort-picker" role="tablist" aria-label={t('sort.aria')}>
      <span className="sort-picker__label">{t('sort.label')}</span>
      {SORT_MODES.map((mode) => {
        const text = sortModeText(mode, lang);
        return (
          <button
            key={mode.id}
            type="button"
            role="tab"
            aria-selected={value === mode.id}
            title={text.hint}
            className={`sort-picker__item ${value === mode.id ? 'is-active' : ''}`}
            onClick={() => onChange(mode.id)}
          >
            {text.label}
          </button>
        );
      })}
    </div>
  );
}
