import { useState } from 'react';
import { Monitor, Pause, Play, Power, RotateCw, SlidersHorizontal, Terminal, Trash2 } from 'lucide-react';
import { browser } from 'wxt/browser';
import { ConfirmAction } from '@/components/confirm-action';
import { Button } from '@/components/ui/button';
import type { VmRecord } from '@/lib/vm-catalog';
import type { VmConnection } from '@/lib/vm-client';
import { errorMessage, type VmControlAction, type VmState } from '@/lib/vm-protocol';
import { vmPageUrl, type VmPage } from '@/lib/vm-route';
import { tailnetEnabled, tailnetLoginUrl } from '@/lib/vm-settings';

function networkStatus({ network, tailscale }: VmState) {
  if (!network || !tailnetEnabled(network)) return network?.mode === 'wisp' ? 'Wisp' : 'Offline';
  if (tailscale?.state === 'needs-login') return 'Sign-in required';
  if (tailscale?.state === 'needs-machine-auth') return `Approve ${network.hostname} in Tailscale Machines.`;
  if (tailscale?.exitNode?.usable) return `Exit node · ${tailscale.exitNode.peer?.name ?? network.exitNode}`;
  if (tailscale?.error) return tailscale.error;
  if (tailscale?.state === 'running') return network.exitNode ? 'Exit node unavailable' : 'Tailnet connected';
  return 'Connecting to Tailscale…';
}

export function VmControls({ machine, state, connection, onInteract }: {
  machine: VmRecord;
  state: VmState;
  connection?: VmConnection;
  onInteract(): void;
}) {
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');
  const { phase } = state;
  const running = phase === 'running';
  const canStart = phase === 'stopped' || phase === 'failed' || phase === 'suspended';
  const blocked = !connection || working;
  const loginUrl = tailnetLoginUrl(state.tailscale?.authURL, state.network?.controlUrl);
  const notice = message || state.error || state.diskNotice || state.identityNotice;

  function open(page: VmPage, section = '') {
    onInteract();
    void browser.tabs.create({ url: vmPageUrl(page, machine.id) + section }).catch((failure: unknown) => setMessage(errorMessage(failure)));
  }

  async function perform(action: VmControlAction) {
    if (!connection || working) return;
    onInteract();
    setWorking(true);
    setMessage('');
    try {
      await connection.request({ type: 'vm-control', vmId: machine.id, action });
    } catch (failure) {
      setMessage(errorMessage(failure));
    } finally {
      setWorking(false);
    }
  }

  if (machine.deleting) {
    return (
      <div className="grid gap-2 border-t px-3 py-2.5">
        <p className="text-xs text-muted-foreground" role={notice ? 'alert' : 'status'}>{notice || 'Removing the VM and its disk…'}</p>
        {!working && <Button type="button" size="sm" variant="destructive-outline" className="justify-self-start" disabled={blocked} onClick={() => void perform('delete')}>
          Retry removal
        </Button>}
      </div>
    );
  }

  const remove = (
    <ConfirmAction
      trigger={
        <Button type="button" variant="ghost" size="icon-sm" className="ml-auto text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={blocked || (!running && !canStart)}
          aria-label="Delete VM" title="Delete VM">
          <Trash2 aria-hidden="true" />
        </Button>
      }
      title={`Delete ${machine.name}?`}
      description="This permanently deletes the VM’s disk and saved session."
      confirmLabel="Delete VM and disk"
      onConfirm={() => void perform('delete')}
      extra={<Button type="button" variant="outline" onClick={() => open('/machine.html', '#storage')}>Back up disk</Button>}
    />
  );

  return (
    <div className="grid gap-2 border-t px-3 py-2.5">
      <div className={running ? 'grid grid-cols-3 gap-1.5' : 'flex flex-wrap items-center gap-1.5'}>
        {canStart && <Button type="button" size="sm" disabled={blocked} onClick={() => void perform('start')}>
          <Play aria-hidden="true" />{phase === 'suspended' ? 'Resume' : 'Start'}
        </Button>}
        {running && <>
          <Button type="button" size="xs" className="h-8" variant="outline" onClick={() => open('/console.html')}><Terminal aria-hidden="true" />Console</Button>
          <Button type="button" size="xs" className="h-8" variant="outline" disabled={!state.hardware?.display} title={state.hardware?.display ? undefined : 'Enable the virtual screen under Display'} onClick={() => open('/display.html')}>
            <Monitor aria-hidden="true" />Display
          </Button>
        </>}
        <Button type="button" size={running ? 'xs' : 'sm'} className="h-8" variant="outline" onClick={() => open('/machine.html')}>
          <SlidersHorizontal aria-hidden="true" />Configure
        </Button>
        {!running && remove}
      </div>
      {running && <div className="flex flex-wrap items-center gap-1.5">
        <Button type="button" size="sm" variant="warning" disabled={blocked} onClick={() => void perform('suspend')}><Pause aria-hidden="true" />Suspend</Button>
        <Button type="button" size="sm" variant="destructive-outline" disabled={blocked} onClick={() => void perform('stop')}><Power aria-hidden="true" />Stop</Button>
        {remove}
      </div>}
      {state.network && state.network.mode !== 'offline' && (running || phase === 'starting') && (
        <div className="flex flex-wrap items-baseline justify-between gap-1 border-t pt-2 text-xs text-muted-foreground">
          <span>Network</span><span className="min-w-0 wrap-anywhere">{networkStatus(state)}</span>
          {loginUrl && <Button asChild variant="link" size="sm" className="h-auto basis-full justify-start px-0">
            <a href={loginUrl} target="_blank" rel="noreferrer">Sign in to Tailscale</a>
          </Button>}
        </div>
      )}
      {running && state.settingsChanged && <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs text-warning">
        <span>Restart to apply saved settings.</span>
        <Button type="button" size="sm" variant="warning" disabled={blocked} onClick={() => void perform('restart')}><RotateCw aria-hidden="true" />Restart</Button>
      </div>}
      {notice && <p role="alert" className={`text-xs leading-relaxed wrap-anywhere ${message || state.error ? 'text-destructive' : 'text-warning'}`}>{notice}</p>}
    </div>
  );
}
