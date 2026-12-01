import { createRoot } from 'react-dom/client';
import { ExtensionPage } from '@/components/extension-page';
import { OpenTerminalButton } from '@/components/open-terminal-button';
import '@/styles/global.css';

function Setup() {
  return (
    <ExtensionPage page="setup">
      <div className="grid items-center gap-6 pb-9 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] md:gap-12 md:pb-14">
        <div>
          <h1 className="page-title">Set up Debian</h1>
          <p className="mt-4 max-w-md text-pretty leading-relaxed text-muted">
            Run Debian 13 alongside your tabs. Your files are saved in this browser profile.
          </p>
        </div>
        <section aria-labelledby="terminal-title" className="rounded-xl border border-line bg-surface p-5 sm:p-6">
          <h2 id="terminal-title" className="text-lg font-semibold tracking-tight">Debian terminal</h2>
          <p className="mt-1 mb-4 text-sm leading-relaxed text-muted">Ready to use offline on first install.</p>
          <div className="flex flex-wrap items-center gap-3">
            <OpenTerminalButton className="button-primary" />
          </div>
        </section>
      </div>

      <section aria-labelledby="tailscale-title" className="grid items-start gap-6 border-t border-line pt-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] md:gap-12 md:pt-10">
        <div>
          <h2 id="tailscale-title" className="text-2xl font-semibold tracking-tight">Tailscale networking</h2>
          <p className="mt-2 mb-4 max-w-xs text-sm leading-relaxed text-muted">
            Route Debian’s IPv4 traffic and DNS through an exit node in your tailnet.
          </p>
          <a href="./options.html" className="button">Configure networking</a>
        </div>
        <ol className="list-decimal divide-y divide-line rounded-xl border border-line bg-surface pr-5 pl-9 text-sm marker:font-mono marker:text-muted sm:pr-6 sm:pl-10">
          <li className="py-4 pl-1">
            <h3 className="font-semibold">Enable an exit node</h3>
            <p className="mt-1 leading-relaxed text-muted">
              Install Tailscale on your exit device and enable <strong>Run as exit node</strong>.
              If it’s already enabled, continue to the next step.{' '}
              <a className="text-link" href="https://tailscale.com/docs/features/exit-nodes/configure" target="_blank" rel="noreferrer">Setup by platform</a>
            </p>
          </li>
          <li className="py-4 pl-1">
            <h3 className="font-semibold">Find the device address</h3>
            <p className="mt-1 leading-relaxed text-muted">
              Check that the exit route is approved and copy the device name or Tailscale IPv4 address.{' '}
              <a className="text-link" href="https://login.tailscale.com/admin/machines" target="_blank" rel="noreferrer">Tailscale Machines</a>
            </p>
          </li>
          <li className="py-4 pl-1">
            <h3 className="font-semibold">Save the exit node</h3>
            <p className="mt-1 leading-relaxed text-muted">
              In <strong>Settings</strong>, select <strong>Tailscale exit node</strong>, enter the device address, and save.
            </p>
          </li>
          <li className="py-4 pl-1">
            <h3 className="font-semibold">Sign in from the terminal</h3>
            <p className="mt-1 leading-relaxed text-muted">
              Open the terminal and select <strong>Sign in to Tailscale</strong>. Join the same tailnet and approve
              the <strong>browserlinux</strong> device if required. The access rules must allow it to use the exit node.
            </p>
          </li>
        </ol>
      </section>
    </ExtensionPage>
  );
}

createRoot(document.getElementById('root')!).render(<Setup />);
