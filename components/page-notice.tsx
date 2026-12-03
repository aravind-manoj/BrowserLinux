import { BrandLogo } from './brand-logo';
import { Alert, AlertDescription } from './ui/alert';

export function PageNotice({ message, error = false }: { message: string; error?: boolean }) {
  return (
    <div className="mx-auto w-full max-w-lg p-4">
      <Alert role={error ? 'alert' : 'status'} variant={error ? 'destructive' : 'default'} className={error ? undefined : 'bg-surface'}>
        <AlertDescription className="flex items-center gap-3">
          <BrandLogo className="size-8" />
          <span className="min-w-0 wrap-anywhere">{message}</span>
        </AlertDescription>
      </Alert>
    </div>
  );
}
