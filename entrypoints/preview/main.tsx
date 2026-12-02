import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { useVmView } from '@/lib/use-vm-view';
import { errorMessage, type VmState } from '@/lib/vm-protocol';
import type { VmConnection } from '@/lib/vm-client';
import '@/styles/global.css';

const port = Number(new URL(location.href).searchParams.get('port'));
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

function Preview() {
  const iframe = useRef<HTMLIFrameElement>(null);
  const [vm, setVm] = useState<VmState>({ phase: 'idle' });
  const [path, setPath] = useState('/');
  const [request, setRequest] = useState({ path: '/' });
  const [html, setHtml] = useState('');
  const [status, setStatus] = useState('');
  const { connection, error } = useVmView((event) => { if (event.type === 'vm-state') setVm(event.state); });

  useEffect(() => {
    if (!connection || vm.phase !== 'running') return;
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
  }, [connection, request, vm.phase]);

  function navigate(event: FormEvent) {
    event.preventDefault();
    setRequest({ path });
  }

  return (
    <main className="flex h-dvh flex-col">
      <form className="flex flex-wrap items-center gap-2 border-b border-line bg-surface p-3" onSubmit={navigate}>
        <label htmlFor="guest-path" className="font-mono text-xs text-muted">Guest port {port}</label>
        <input id="guest-path" className="min-w-30 flex-1 rounded border border-line bg-canvas px-2 py-1.5 font-mono text-sm" value={path} onChange={(event) => setPath(event.target.value)} />
        <button className="button button-compact" disabled={vm.phase !== 'running'}>Load</button>
        <span role="status" className="text-xs text-muted">{error || (vm.phase === 'running' ? status : 'Waiting for Debian')}</span>
      </form>
      <iframe
        ref={iframe}
        title="Guest server preview"
        className="min-h-0 flex-1 bg-white"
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

document.title = 'Guest port ' + port + ' · BrowserLinux';
createRoot(document.getElementById('root')!).render(<Preview />);
