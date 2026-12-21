import { useGet } from '../hooks/useApi';

/** Multi-select of buildings. Nothing selected means "whole society". */
export default function BuildingPicker({ value, onChange, label = 'Applies to' }) {
  const { data = [], isPending } = useGet(['buildings'], '/buildings');
  const toggle = (id) =>
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold text-ink-700">{label}</legend>
      <p className="mb-2 text-xs text-ink-500">Leave all unchecked to include the whole society.</p>
      {isPending ? (
        <p className="text-sm text-ink-500">Loading buildings…</p>
      ) : data.length === 0 ? (
        <p className="text-sm text-ink-500">
          No buildings yet — buildings appear automatically as flat owners register.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {data.map((b) => (
            <label
              key={b._id}
              className="flex cursor-pointer items-center gap-2 rounded-xl border border-ink-200 bg-white px-3 py-2 text-sm has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50"
            >
              <input
                type="checkbox"
                checked={value.includes(b._id)}
                onChange={() => toggle(b._id)}
              />
              Building {b.name}
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}
