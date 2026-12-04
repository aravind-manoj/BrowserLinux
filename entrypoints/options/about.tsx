import { ArrowUpRight, Bug, CodeXml } from 'lucide-react';
import { browser } from 'wxt/browser';
import { BrandLogo } from '@/components/brand-logo';
import { SettingsGroup } from '@/components/settings-controls';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { bundledDebian, bundledUnkernelRelease } from '@/lib/bundled-debian';

const repository = 'https://github.com/aravind-manoj/BrowserLinux';

export function AboutSettings() {
  const manifest = browser.runtime.getManifest();

  return (
    <div className="grid gap-4 pb-8">
      <Card className="gap-4 bg-surface py-0 shadow-none">
        <div className="flex items-center gap-3 px-4 pt-4 sm:px-5">
          <BrandLogo className="size-12 border" />
          <div>
            <h3 className="text-base font-semibold">{manifest.name}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{manifest.description}</p>
          </div>
        </div>
        <dl className="grid gap-4 border-t px-4 py-4 sm:grid-cols-2 sm:px-5">
          <div>
            <dt className="text-xs text-muted-foreground">Extension version</dt>
            <dd className="mt-1 font-mono text-sm">{manifest.version}</dd>
          </div>
          {manifest.minimum_chrome_version && <div>
            <dt className="text-xs text-muted-foreground">Browser requirement</dt>
            <dd className="mt-1 font-mono text-sm">Chrome {manifest.minimum_chrome_version}+</dd>
          </div>}
        </dl>
      </Card>
      <SettingsGroup title="Project">
        <div className="flex flex-wrap gap-2 px-4 py-4 sm:px-5">
          <Button asChild variant="outline">
            <a href={repository} target="_blank" rel="noreferrer">
              <CodeXml aria-hidden="true" />GitHub repository<ArrowUpRight aria-hidden="true" />
            </a>
          </Button>
          <Button asChild variant="outline">
            <a href={repository + '/issues'} target="_blank" rel="noreferrer">
              <Bug aria-hidden="true" />Report an issue
            </a>
          </Button>
        </div>
      </SettingsGroup>
      <SettingsGroup title="Bundled software">
        <dl className="grid gap-3 px-4 py-4 text-sm sm:px-5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <dt>Guest OS</dt>
            <dd><Button asChild variant="link" className="h-auto p-0 font-normal">
              <a href="https://www.debian.org/" target="_blank" rel="noreferrer">Debian 13 · ARM64<ArrowUpRight aria-hidden="true" /></a>
            </Button></dd>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <dt>Runtime</dt>
            <dd><Button asChild variant="link" className="h-auto p-0 font-normal">
              <a href={bundledUnkernelRelease} target="_blank" rel="noreferrer">Unkernel {bundledDebian.release}<ArrowUpRight aria-hidden="true" /></a>
            </Button></dd>
          </div>
        </dl>
      </SettingsGroup>
    </div>
  );
}
