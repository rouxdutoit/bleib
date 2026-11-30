// After an update the worker injects the new version into open AI tabs. The old version's
// script stays behind with no connection to bleib, so one instance per extension version runs in a tab, and the old
// one's controls go before the new one draws its own.

type ContentInstance = { version: string; live: () => boolean };
type Isolated = { bleibContent?: ContentInstance };

// Whether the old script's extension context is gone: Chrome clears runtime.id, and calls into it throw.
export function extensionLive() {
  try { return Boolean(chrome.runtime?.id); } catch { return false; }
}

// Claims this tab for `version`: false while a live instance of the same version runs (a second injection, as a late
// site grant makes), true when nothing runs or only an old or orphaned one does.
export function claimTab(isolated: Isolated, version: string, live: () => boolean = extensionLive) {
  const running = isolated.bleibContent;
  if (running && running.version === version && running.live()) return false;
  isolated.bleibContent = { version, live };
  return true;
}

// bleib's controls are a popover host at the root whose (closed) shadow root holds an aside.surface. An earlier
// version's are removed by shape, since an old script left no other mark.
// A shadow root has no :scope element, so its top-level children are read directly: `:scope >` in a shadow root's
// querySelector matches nothing, which left an old version's card under the new one's (LOOPFIX 8, P1).
export function orphanHosts(root: ParentNode, shadowOf: (host: HTMLElement) => ShadowRoot | null | undefined) {
  return [...root.querySelectorAll<HTMLElement>(':scope > div[popover]')]
    .filter(host => [...shadowOf(host)?.children ?? []].some(child => child.matches('aside.surface')));
}

export function openShadow(host: HTMLElement) {
  // Firefox gives content scripts the element's own method; Chrome has chrome.dom.
  const firefox = (host as HTMLElement & { openOrClosedShadowRoot?: () => ShadowRoot | null }).openOrClosedShadowRoot;
  return firefox ? firefox.call(host) : chrome.dom?.openOrClosedShadowRoot(host);
}
