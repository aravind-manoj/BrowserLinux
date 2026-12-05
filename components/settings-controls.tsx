import { cloneElement, useId, type ReactElement, type ReactNode } from 'react';
import { Alert, AlertDescription } from './ui/alert';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Label } from './ui/label';
import { NativeSelect, NativeSelectOption } from './ui/native-select';
import { Switch } from './ui/switch';

export function SettingsAlert({ message, variant = 'destructive', className }: {
  message?: string;
  variant?: 'destructive' | 'warning';
  className?: string;
}) {
  if (!message) return null;
  return <Alert variant={variant} className={className}>
    <AlertDescription className="wrap-anywhere">{message}</AlertDescription>
  </Alert>;
}

export function SettingsMenuButton({ current, disabled, onClick, children }: {
  current?: 'page' | 'step';
  disabled?: boolean;
  onClick(): void;
  children: ReactNode;
}) {
  return (
    <Button type="button" variant="ghost" aria-current={current} disabled={disabled} onClick={onClick}
      className="w-full justify-start hover:bg-foreground/5 aria-[current]:bg-foreground/10 aria-[current]:hover:bg-foreground/15">
      {children}
    </Button>
  );
}

export function SettingsGroup({ title, children, heading: Heading = 'h3' }: {
  title?: string;
  children: ReactNode;
  heading?: 'h2' | 'h3';
}) {
  return (
    <Card className="gap-0 overflow-hidden bg-surface py-0 shadow-none">
      {title && <Heading className="border-b px-4 py-3 text-sm font-semibold sm:px-5">{title}</Heading>}
      <div className="divide-y">{children}</div>
    </Card>
  );
}

export function SettingRow({ label, hint, variant = 'field', children }: {
  label: ReactNode;
  hint?: string;
  variant?: 'field' | 'action';
  children: ReactElement<{ id?: string; 'aria-describedby'?: string }>;
}) {
  const id = useId();
  const inputId = children.props.id ?? id;
  const hintId = hint ? id + '-hint' : undefined;
  const layout = variant === 'action'
    ? 'flex items-center justify-between'
    : 'grid sm:grid-cols-[minmax(0,1fr)_minmax(10rem,36%)] sm:items-center sm:gap-7';
  return (
    <div className={`gap-3 px-4 py-3.5 sm:px-5 ${layout}`}>
      <div className="min-w-0">
        {variant === 'action' ? <p className="wrap-anywhere text-sm">{label}</p> : <Label htmlFor={inputId}>{label}</Label>}
        {hint && <p id={hintId} className="mt-1 max-w-lg text-xs leading-relaxed text-muted-foreground">{hint}</p>}
      </div>
      {cloneElement(children, { id: inputId, 'aria-describedby': hintId })}
    </div>
  );
}

export function Toggle({
  label, hint, checked, onChange, disabled,
}: { label: string; hint?: string; checked: boolean; onChange(value: boolean): void; disabled?: boolean }) {
  const id = useId();
  const hintId = hint ? id + '-hint' : undefined;
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-5">
      <div>
        <Label htmlFor={id}>{label}</Label>
        {hint && <p id={hintId} className="mt-1 max-w-lg text-xs leading-relaxed text-muted-foreground">{hint}</p>}
      </div>
      <Switch id={id} checked={checked} disabled={disabled} aria-describedby={hintId} onCheckedChange={onChange} />
    </div>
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
      <NativeSelect value={value} onChange={(event) => onChange(Number(event.target.value))}>
        {choices.map(([number, name]) => <NativeSelectOption value={number} key={number}>{name}</NativeSelectOption>)}
      </NativeSelect>
    </SettingRow>
  );
}
