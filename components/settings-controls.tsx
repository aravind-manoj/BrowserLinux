import type { ReactNode } from 'react';

export const fieldClass = 'w-full min-w-0 rounded-lg border border-line bg-canvas px-3 py-2.5 text-sm text-foreground placeholder:text-muted focus:border-foreground outline-none disabled:opacity-45';

export function SettingsGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-surface">
      {title && <h3 className="border-b border-line px-4 py-3 text-sm font-semibold sm:px-5">{title}</h3>}
      <div className="divide-y divide-line">{children}</div>
    </section>
  );
}

export function SettingRow({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="grid gap-3 px-4 py-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,36%)] sm:items-center sm:gap-7 sm:px-5">
      <span className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="mt-1 block max-w-lg text-xs leading-relaxed text-muted">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

export function Toggle({
  label, hint, checked, onChange, disabled,
}: { label: string; hint?: string; checked: boolean; onChange(value: boolean): void; disabled?: boolean }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3.5 has-disabled:cursor-default sm:px-5">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="mt-1 block max-w-lg text-xs leading-relaxed text-muted">{hint}</span>}
      </span>
      <input
        type="checkbox" role="switch" checked={checked} disabled={disabled}
        className="vm-switch"
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

export function CountSelect({
  label, hint, value, choices, onChange,
}: {
  label: string; hint?: string; value: number;
  choices: readonly (readonly [number, string])[]; onChange(value: number): void;
}) {
  return (
    <SettingRow label={label} hint={hint}>
      <select className={fieldClass} value={value} onChange={(event) => onChange(Number(event.target.value))}>
        {choices.map(([number, name]) => <option value={number} key={number}>{name}</option>)}
      </select>
    </SettingRow>
  );
}
