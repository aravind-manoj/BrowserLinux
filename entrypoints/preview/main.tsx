import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { BrandLogo } from '@/components/brand-logo';
import { PageNotice } from '@/components/page-notice';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useExtensionTheme, useGlobalPreferences } from '@/lib/use-settings';
import { useVmView } from '@/lib/use-vm-view';
import { vmPageId } from '@/lib/vm-route';
import { errorMessage, type VmState } from '@/lib/vm-protocol';
import type { VmConnection } from '@/lib/vm-client';
import '@/styles/global.css';

const url = new URL(location.href);
const port = Number(url.searchParams.get('port'));
const guestOrigin = 'http://127.0.0.1:' + port;
const policy = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src blob: data:; font-src blob: data:; form-action \'none\'">';
const frameStyle = '<style>:root{color-scheme:light} body{margin:24px} pre{white-space:pre-wrap;overflow-wrap:anywhere} img{max-width:100%}</style>';

function localPath(input: string, base: string) {
  const url = URL.parse(input, new URL(base, guestOrigin));
  if (!url || url.origin !== guestOrigin) return;
  return url.pathname + url.search;
}

async function getPage(connection: VmConnection, initialPath: string, objectUrls: Set<string>) {
  let path = localPath(initialPath, '/');
  if (!path) throw new Error('Enter a path on the guest server.');
  for (let redirects = 0; redirects < 5; redirects++) {
    const response = await connection.request({ type: 'preview-fetch', path });
    if (response.status >= 300 && response.status < 400 && response.location) {
      path = localPath(response.location, path);
      if (!path) throw new Error('The guest returned an external redirect.');
      continue;
    }

    const documentPart = document.createElement('template');
    const createUrl = (blob: Blob) => {
      const url = URL.createObjectURL(blob);
      objectUrls.add(url);
      return url;
    };
    if (response.contentType.startsWith('text/html')) {
      documentPart.innerHTML = await response.body.text();
      documentPart.content.querySelectorAll('script, iframe, frame, meta, base, object, embed, form, audio, video, source').forEach((node) => node.remove());
      const links = documentPart.content.querySelectorAll<HTMLAnchorElement>('a[href]');
      links.forEach((link) => {
        const destination = localPath(link.getAttribute('href')!, path!);
        link.removeAttribute('target');
        link.removeAttribute('download');
        link.removeAttribute('ping');
        if (destination) {
          link.href = '#';
          link.dataset.guestPath = destination;
        } else link.removeAttribute('href');
      });
      const assets = Array.from(documentPart.content.querySelectorAll<HTMLImageElement | HTMLLinkElement>('img, link'));
      await Promise.all(assets.slice(0, 24).map(async (node) => {
        try {
          const image = node instanceof HTMLImageElement;
          const destination = localPath(node.getAttribute(image ? 'src' : 'href') || '', path!);
          if (!destination || (!image && node.rel !== 'stylesheet')) { node.remove(); return; }
          const resource = await connection.request({ type: 'preview-fetch', path: destination });
          if (resource.status !== 200) { node.remove(); return; }
          if (image && resource.contentType.startsWith('image/')) {
            node.removeAttribute('srcset');
            node.src = createUrl(resource.body);
          } else if (!image && resource.contentType.startsWith('text/css')) {
            const style = document.createElement('style');
            style.textContent = (await resource.body.text()).replace(/<\/style/gi, '');
            node.replaceWith(style);
          } else node.remove();
        } catch {
          node.remove();
        }
      }));
      assets.slice(24).forEach((node) => node.remove());
      documentPart.content.querySelectorAll('link').forEach((link) => link.remove());
      documentPart.content.querySelectorAll('img').forEach((image) => image.removeAttribute('srcset'));
    } else if (response.contentType.startsWith('image/')) {
      const img = document.createElement('img');
      img.src = createUrl(response.body);
      img.alt = 'Guest server response';
      documentPart.content.append(img);
    } else {
      const output = document.createElement('pre');
      output.textContent = await response.body.text();
      documentPart.content.append(output);
    }
    return { html: '<!doctype html>' + policy + frameStyle + documentPart.innerHTML, path, status: response.status };
  }
  throw new Error('The guest server redirected too many times.');
}

function Preview({ vmId }: { vmId: string }) {
  const iframe = useRef<HTMLIFrameElement>(null);
  const [vm, setVm] = useState<VmState>({ phase: 'idle' });
  const [path, setPath] = useState('/');
  const [request, setRequest] = useState({ path: '/' });
  const [html, setHtml] = useState('');
  const [status, setStatus] = useState('');
  const [vmError, setVmError] = useState('');
  const preferences = useGlobalPreferences();
  useExtensionTheme(preferences.appearance.theme);
  const { connection, error } = useVmView(vmId, (event) => {
    if (event.type === 'vm-state') {
      setVm(event.state);
      setVmError('');
    } else if (event.type === 'error') {
      setVmError(event.message);
    }
  });
  const canLoad = !!connection && vm.phase === 'running' && !vmError;

  useEffect(() => {
    if (!connection || !canLoad) return;
    const urls = new Set<string>();
    let active = true;
    setStatus('Loading…');
    void getPage(connection, request.path, urls).then((page) => {
      if (!active) return;
      setHtml(page.html);
      setPath(page.path);
      setStatus('HTTP ' + page.status);
    }).catch((failure: unknown) => {
      if (active) { setHtml(''); setStatus(errorMessage(failure)); }
    }).finally(() => { if (!active) urls.forEach(URL.revokeObjectURL); });
    return () => { active = false; urls.forEach(URL.revokeObjectURL); };
  }, [connection, request, canLoad]);

  function navigate(event: FormEvent) {
    event.preventDefault();
    setRequest({ path });
  }

  return (
    <main className="flex h-dvh flex-col">
      <form className="flex flex-wrap items-center gap-2 border-b bg-surface p-3" onSubmit={navigate}>
        <BrandLogo />
        <Label htmlFor="guest-path" className="font-mono text-xs text-muted-foreground">Guest port {port}</Label>
        <Input id="guest-path" className="min-w-30 flex-1 font-mono" value={path} onChange={(event) => setPath(event.target.value)} />
        <Button type="submit" variant="outline" disabled={!canLoad}>Load</Button>
        <span role="status" className="text-xs text-muted-foreground">{error || vmError || vm.error || (canLoad ? status : 'Waiting for the VM')}</span>
      </form>
      <iframe
        ref={iframe}
        title="Guest server preview"
        className="min-h-0 flex-1 bg-background"
        sandbox="allow-same-origin"
        srcDoc={html}
        onLoad={() => {
          iframe.current?.contentDocument?.addEventListener('click', (event) => {
            const target = event.target as Element | null;
            const destination = target?.closest<HTMLElement>('a[data-guest-path]')?.dataset.guestPath;
            if (destination) {
              event.preventDefault();
              setRequest({ path: destination });
            }
          });
        }}
      />
    </main>
  );
}

const vmId = vmPageId(url);
const hasGuest = !!vmId && Number.isInteger(port) && port >= 1 && port <= 65535;
if (hasGuest) document.title = `Guest port ${port} · BrowserLinux`;
createRoot(document.getElementById('root')!).render(hasGuest
  ? <Preview vmId={vmId} />
  : <PageNotice error message="Open a guest preview from a VM’s Network settings." />);
