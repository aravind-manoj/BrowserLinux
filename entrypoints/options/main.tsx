import { createRoot } from 'react-dom/client';
import { ExtensionPage } from '@/components/extension-page';
import { NetworkSettingsForm } from './network-settings-form';
import '@/styles/global.css';

function Options() {
  return (
    <ExtensionPage page="settings">
      <h1 className="page-title">Settings</h1>
      <section aria-labelledby="network-title" className="mt-8 grid items-start gap-5 border-t border-line pt-8 md:mt-12 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] md:gap-12">
        <div>
          <h2 id="network-title" className="text-2xl font-semibold tracking-tight">Networking</h2>
          <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted">
            Network changes take effect the next time Debian starts.
          </p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-5 sm:p-6">
          <NetworkSettingsForm />
        </div>
      </section>
    </ExtensionPage>
  );
}

createRoot(document.getElementById('root')!).render(<Options />);
