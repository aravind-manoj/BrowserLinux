import { createRoot } from 'react-dom/client';
import { PageNotice } from '@/components/page-notice';
import { VmWizard } from '@/components/vm-wizard';
import { useExtensionTheme, useGlobalPreferences, useVmCatalog, useVmShortcuts } from '@/lib/use-settings';
import { VmEditor } from './vm-editor';
import '@/styles/global.css';

const vmId = new URL(location.href).searchParams.get('vm');

function Machine() {
  const preferences = useGlobalPreferences();
  const { catalog, error } = useVmCatalog();
  useExtensionTheme(preferences.appearance.theme);
  useVmShortcuts(preferences.keyboard.shortcuts, vmId ?? undefined);
  if (error || !catalog) return <PageNotice message={error || 'Loading virtual machines…'} error={!!error} />;
  if (!vmId) {
    const names = new Set(catalog.machines.map(({ name }) => name));
    let number = 1;
    while (names.has(number === 1 ? 'Debian' : `Debian ${number}`)) number++;
    return <VmWizard initialName={number === 1 ? 'Debian' : `Debian ${number}`} />;
  }
  const machine = catalog.machines.find(({ id }) => id === vmId);
  if (!machine || machine.deleting) {
    return <PageNotice error message={machine ? 'This virtual machine is being removed.' : 'This virtual machine no longer exists.'} />;
  }
  return <VmEditor machine={machine} />;
}

createRoot(document.getElementById('root')!).render(<Machine />);
