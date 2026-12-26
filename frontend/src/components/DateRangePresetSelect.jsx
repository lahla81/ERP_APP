import { useMemo } from 'react';

const pad2 = (n) => String(n).padStart(2, '0');

const toIsoDate = (date) =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

export function getDateRangeForPreset(preset, baseDate = new Date()) {
  const y = baseDate.getFullYear();
  const m = baseDate.getMonth();
  const d = baseDate.getDate();

  switch (preset) {
    case 'all':
      return { from: '', to: '' };
    case 'today': {
      const s = toIsoDate(new Date(y, m, d));
      return { from: s, to: s };
    }
    case 'yesterday': {
      const s = toIsoDate(new Date(y, m, d - 1));
      return { from: s, to: s };
    }
    case 'this_month': {
      return {
        from: toIsoDate(new Date(y, m, 1)),
        to: toIsoDate(new Date(y, m + 1, 0)),
      };
    }
    case 'last_month': {
      return {
        from: toIsoDate(new Date(y, m - 1, 1)),
        to: toIsoDate(new Date(y, m, 0)),
      };
    }
    case 'two_months_ago': {
      return {
        from: toIsoDate(new Date(y, m - 2, 1)),
        to: toIsoDate(new Date(y, m - 1, 0)),
      };
    }
    case 'this_year': {
      return {
        from: `${y}-01-01`,
        to: `${y}-12-31`,
      };
    }
    case 'last_year': {
      const py = y - 1;
      return {
        from: `${py}-01-01`,
        to: `${py}-12-31`,
      };
    }
    default:
      return null;
  }
}

const PRESET_OPTIONS = [
  { value: 'today', label: 'اليوم' },
  { value: 'all', label: 'الكل'},
  { value: 'yesterday', label: 'الأمس' },
  { value: 'this_month', label: 'الشهر الحالي' },
  { value: 'last_month', label: 'الشهر السابق' },
  { value: 'two_months_ago', label: 'الشهر الأسبق' },
  { value: 'this_year', label: 'العام الحالي' },
  { value: 'last_year', label: 'العام السابق' },
];

export default function DateRangePresetSelect({
  value = 'today',
  onChange,
  onRangeChange,
  label = 'الفترة',
  allowCustom = true,
  className = 'df-select',
  labelClassName = 'df-label',
}) {
  const options = useMemo(
    () =>
      allowCustom
        ? [...PRESET_OPTIONS, { value: 'custom', label: 'مخصص' }]
        : PRESET_OPTIONS,
    [allowCustom]
  );

  const handleSelect = (e) => {
    const nextPreset = e.target.value;
    onChange?.(nextPreset);
    const range = getDateRangeForPreset(nextPreset);
    if (range) {
      onRangeChange?.(range);
    }
  };

  return (
    <div>
      {label && <label className={labelClassName}>{label}</label>}
      <select className={className} value={value} onChange={handleSelect}>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}