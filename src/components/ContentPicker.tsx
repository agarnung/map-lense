import {
  Landmark,
  ScanFace,
  Trees,
  UtensilsCrossed,
} from 'lucide-react';
import { CONTENT_TYPES, contentTypeText } from '../config';
import { useI18n } from '../i18n';
import type { ContentType } from '../types';

const ICONS = {
  faces: ScanFace,
  places: Landmark,
  nature: Trees,
  food: UtensilsCrossed,
} as const;

interface ContentPickerProps {
  value: ContentType[];
  onChange: (value: ContentType) => void;
}

export function ContentPicker({ value, onChange }: ContentPickerProps) {
  const { t, lang } = useI18n();

  return (
    <div
      className="content-picker"
      role="group"
      aria-label={t('settings.content')}
    >
      <span className="content-picker__label" title={t('settings.contentHint')}>
        {t('settings.content')}
      </span>
      <div className="content-picker__chips">
        {CONTENT_TYPES.map((item) => {
          const Icon = ICONS[item.id];
          const active = value.includes(item.id);
          const text = contentTypeText(item, lang);
          return (
            <button
              key={item.id}
              type="button"
              role="checkbox"
              aria-checked={active}
              disabled={!item.available}
              title={item.available ? text.hint : t('settings.comingSoon')}
              className={`content-chip ${active ? 'is-active' : ''}`}
              onClick={() => onChange(item.id)}
            >
              <Icon size={14} />
              <span>{text.label}</span>
              {!item.available && (
                <span className="content-chip__soon">
                  {t('settings.comingSoon')}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
