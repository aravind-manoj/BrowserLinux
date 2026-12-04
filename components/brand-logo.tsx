import { cn } from '@/lib/utils';

export function BrandLogo({ className, label }: { className?: string; label?: string }) {
  return (
    <span role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      className={cn('inline-grid size-9 shrink-0 place-items-center rounded-lg bg-background text-foreground', className)}>
      <span className="brand-mark size-full bg-current" />
    </span>
  );
}
