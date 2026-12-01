import type { ReactNode } from 'react';

interface ExtensionPageProps {
  page: 'setup' | 'settings';
  children: ReactNode;
}

const pages = [
  { id: 'setup', href: './setup.html', label: 'Setup guide' },
  { id: 'settings', href: './options.html', label: 'Settings' },
] as const;

export function ExtensionPage({ page, children }: ExtensionPageProps) {
  return (
    <>
      <header className="border-b border-line">
        <div className="mx-auto flex min-h-17 max-w-6xl flex-wrap items-center justify-between gap-x-5 gap-y-1 px-5 sm:px-8">
          <div className="flex items-center gap-2.5 py-3 font-mono text-sm font-semibold tracking-tight">
            <img src="/icon/32.png" width="30" height="30" alt="" />
            <span>BrowserLinux</span>
          </div>
          <nav className="flex self-stretch" aria-label="BrowserLinux pages">
            {pages.map(({ id, href, label }) => (
              <a
                key={id}
                href={href}
                aria-current={page === id ? 'page' : undefined}
                className="flex items-center border-b-2 border-transparent px-2.5 py-3 text-sm text-muted hover:text-foreground focus-visible:-outline-offset-2 aria-[current=page]:border-foreground aria-[current=page]:text-foreground sm:px-3.5"
              >
                {label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 pt-10 pb-14 sm:px-8 sm:pt-16 sm:pb-20">
        {children}
      </main>
    </>
  );
}
