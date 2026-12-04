import { createRoot } from 'react-dom/client';
import { PageNotice } from '@/components/page-notice';
import { VmWizard } from '@/components/vm-wizard';
import { useExtensionTheme, useGlobalPreferences, useVmCatalog, useVmShortcuts } from '@/lib/use-settings';
import { vmPageId } from '@/lib/vm-route';
import { VmEditor } from './vm-editor';
import '@/styles/global.css';

const url = new URL(location.href);
const vmId = vmPageId(url);

function Machine() {
  const preferences = useGlobalPreferences();
  const { catalog, error } = useVmCatalog();
  useExtensionTheme(preferences.appearance.theme);
  useVmShortcuts(preferences.keyboard.shortcuts, vmId);
  if (error || !catalog) return <PageNotice message={error || 'Loading virtual machines…'} error={!!error} />;
  if (!url.searchParams.has('vm')) {
    const names = new Set(catalog.machines.map(({ name }) => name));
    let name = 'Linux VM';
    for (let number = 2; names.has(name); number++) name = `Linux VM ${number}`;
    return <VmWizard initialName={name} />;
  }
  const machine = catalog.machines.find(({ id }) => id === vmId);
  if (!machine) {
    return (
      <main className="grid min-h-dvh place-items-center">
        <PageNotice message="This virtual machine no longer exists." />
      </main>
    );
  }
  return <VmEditor machine={machine} />;
}

createRoot(document.getElementById('root')!).render(<Machine />);
