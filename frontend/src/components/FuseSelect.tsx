import { useState } from 'react';
import { FUSE_VALUES } from '../lib/network';

interface Props {
  value: number | null;
  onChange: (v: number | null) => void;
  disabled?: boolean;
  small?: boolean;
  id?: string;
}

/** Wartość zabezpieczenia: najczęstsze wkładki albo „inna…” z polem liczbowym. */
export function FuseSelect({ value, onChange, disabled, small, id }: Props) {
  const [custom, setCustom] = useState(value != null && !FUSE_VALUES.includes(value));
  const sz = small ? '-sm' : '';
  return (
    <div className="input-group">
      <select
        id={id}
        className={`select select${sz}`}
        value={custom ? 'other' : value ?? ''}
        disabled={disabled}
        aria-label="Wartość zabezpieczenia"
        onChange={(e) => {
          const v = e.target.value;
          setCustom(v === 'other');
          if (v !== 'other') onChange(v ? Number(v) : null);
        }}
      >
        <option value="">—</option>
        {FUSE_VALUES.map((a) => (
          <option key={a} value={a}>
            {a} A
          </option>
        ))}
        <option value="other">inna…</option>
      </select>
      {custom && (
        <input
          className={`input input${sz} tabular fuse-custom`}
          type="number"
          min={1}
          max={630}
          step={1}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
          placeholder="A"
          aria-label="Inna wartość zabezpieczenia w amperach"
          disabled={disabled}
          autoFocus
        />
      )}
    </div>
  );
}
