import { Building2, Flag, Globe2, Landmark, Map } from 'lucide-react';
import { GRANULARITIES, granularityText } from '../config';
import { useI18n } from '../i18n';
import type { Granularity } from '../types';

const ICONS = {
  continent: Globe2,
  country: Flag,
  region: Map,
  province: Landmark,
  city: Building2,
} as const;

interface GranularityPickerProps {
  value: Granularity;
  onChange: (value: Granularity) => void;
  compact?: boolean;
}

export function GranularityPicker({ value, onChange, compact }: GranularityPickerProps) {
  const { t, lang } = useI18n();

  return (
    <div
      className={`granularity ${compact ? 'granularity--compact' : ''}`}
      role="tablist"
      aria-label={t('granularity.aria')}
    >
      {GRANULARITIES.map((item) => {
        const Icon = ICONS[item.id];
        const active = value === item.id;
        const text = granularityText(item, lang);
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            title={text.hint}
            className={`granularity__item ${active ? 'is-active' : ''}`}
            onClick={() => onChange(item.id)}
          >
            <Icon size={15} strokeWidth={2.2} />
            <span>{text.label}</span>
          </button>
        );
      })}
    </div>
  );
}
