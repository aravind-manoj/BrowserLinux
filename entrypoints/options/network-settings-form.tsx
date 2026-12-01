import { useEffect, useState, type FormEvent } from 'react';
import { OpenTerminalButton } from '@/components/open-terminal-button';
import { isValidExitNode, loadNetworkSettings, saveNetworkSettings, type NetworkSettings } from '@/lib/network-settings';

const networkModes = [
  { value: 'offline', label: 'Offline', description: 'Run Debian with networking disabled.' },
  { value: 'tailscale', label: 'Tailscale exit node', description: 'Route IPv4 traffic and DNS through a device in your tailnet.' },
] as const;

export function NetworkSettingsForm() {
  const [settings, setSettings] = useState<NetworkSettings>();
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'saved' | 'error'; message: string }>();

  useEffect(() => {
    void loadNetworkSettings().then(setSettings).catch(() => {
      setFeedback({ kind: 'error', message: 'Could not load settings. Reload this page to try again.' });
    });
  }, []);

  if (!settings) {
    return (
      <p className="text-sm text-muted" role={feedback ? 'alert' : 'status'}>
        {feedback?.message ?? 'Loading network settings…'}
      </p>
    );
  }

  function updateSettings(changes: Partial<NetworkSettings>) {
    setSettings((current) => current && { ...current, ...changes });
    setFeedback(undefined);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings || saving) return;

    const exitNode = settings.exitNode.trim().toLowerCase();
    if (settings.mode === 'tailscale' && !isValidExitNode(exitNode)) {
      setFeedback({ kind: 'error', message: 'Enter the exit node’s device name, MagicDNS name, or Tailscale IPv4 address.' });
      return;
    }

    setSaving(true);
    setFeedback(undefined);
    try {
      const next = { ...settings, exitNode };
      await saveNetworkSettings(next);
      setSettings(next);
      setFeedback({ kind: 'saved', message: 'Settings saved.' });
    } catch {
      setFeedback({ kind: 'error', message: 'Could not save settings. Try again.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save}>
      <fieldset disabled={saving} className="min-w-0 disabled:opacity-60">
        <legend className="mb-3 text-sm font-semibold">Network mode</legend>
        <div className="grid gap-2">
          {networkModes.map(({ value, label, description }) => (
            <label
              key={value}
              className="flex cursor-pointer items-start gap-3 rounded-lg border border-line px-3.5 py-3 hover:border-muted has-checked:border-muted has-checked:bg-raised"
            >
              <input
                type="radio"
                name="mode"
                value={value}
                checked={settings.mode === value}
                onChange={() => updateSettings({ mode: value })}
                className="mt-1 size-3.5 shrink-0 accent-foreground"
              />
              <span>
                <strong className="block text-sm font-medium">{label}</strong>
                <small className="mt-1 block text-sm text-muted">{description}</small>
              </span>
            </label>
          ))}
        </div>

        {settings.mode === 'tailscale' && (
          <div className="mt-5">
            <label htmlFor="exit-node" className="mb-2 block text-sm font-semibold">Exit node</label>
            <input
              id="exit-node"
              value={settings.exitNode}
              onChange={(event) => updateSettings({ exitNode: event.target.value })}
              placeholder="my-device or 100.64.0.10"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              maxLength={253}
              required
              aria-describedby="exit-node-hint"
              className="w-full rounded-md border border-line bg-canvas px-3 py-2.5 font-mono text-sm placeholder:font-sans placeholder:text-muted"
            />
            <p id="exit-node-hint" className="mt-2 text-xs text-muted">
              Use the device name, MagicDNS name, or Tailscale IPv4 address.
            </p>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-line pt-5">
          <button type="submit" className="button button-primary">
            {saving ? 'Saving…' : 'Save settings'}
          </button>
          <OpenTerminalButton />
        </div>
      </fieldset>
      {feedback && (
        <p className="mt-3 border-l border-muted pl-2.5 text-sm" role={feedback.kind === 'error' ? 'alert' : 'status'}>
          {feedback.message}
        </p>
      )}
    </form>
  );
}
