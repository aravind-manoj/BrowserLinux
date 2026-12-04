import { browser } from 'wxt/browser';
import { legacyVmId } from './vm-id';

const vmPages = ['/console.html', '/display.html', '/preview.html', '/machine.html'] as const;
export type VmPage = (typeof vmPages)[number];

export function isVmPage(path: string): path is VmPage {
  return (vmPages as readonly string[]).includes(path);
}

export function vmPageId(url = new URL(location.href)) {
  return url.searchParams.get('vm') ?? legacyVmId;
}

export function vmPageUrl(page: VmPage, vmId: string, params: Record<string, string> = {}) {
  const url = new URL(browser.runtime.getURL(page));
  url.search = new URLSearchParams({ ...params, vm: vmId }).toString();
  return url.href;
}
