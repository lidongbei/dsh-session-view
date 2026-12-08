import { createPortal } from 'react-dom';
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { STYLES } from './styles.js';
import { SidebarWorkspacePane } from './sidebar-workspace.jsx';
import { getPrefs, subscribePrefs } from './prefs.js';

const NARROW_WIDTH = 150;

function usePrefs() {
  return useSyncExternalStore(subscribePrefs, getPrefs, getPrefs);
}

/**
 * Invisible sidebar action that hosts the session pane.
 *
 * The top-level panel menu is gone, so nothing in `sidebar.panellist` mounts
 * this plugin. The footer action is the one stable mount point: it renders a
 * zero-size anchor and portals the full session pane after the panel nav,
 * hiding the native workspace region while the session mode is active. The
 * mode switch lives in Settings, so the sidebar keeps no extra bottom button.
 */
export function SidebarHost({
  t,
  useSessions,
  useSessionStatus,
  useWorkspaces,
  ...paneProps
}) {
  const prefs = usePrefs();
  const anchorRef = useRef(null);
  const regionRef = useRef(null);
  const [host, setHost] = useState(null);
  const [narrow, setNarrow] = useState(false);

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return undefined;

    // The footer lives in the sidebar's last row, not inside the panel nav.
    // Walk up until this subtree owns the nav, then anchor the pane directly
    // after that nav and before the native workspace region.
    let root = anchor;
    let nav = null;
    while (root && !(nav = root.querySelector?.('nav'))) root = root.parentElement;
    if (!nav || !nav.parentElement) return undefined;

    const region = nav.nextElementSibling;
    regionRef.current = region;

    const node = document.createElement('div');
    node.className = 'dsv-boardHost';
    // Start directly below the panel nav. If dsh-ssh renders its remote panel
    // inside the native region, the effect below moves the host under it.
    nav.insertAdjacentElement('afterend', node);
    setHost(node);

    let observer;
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver((entries) => {
        const width = entries[0]?.contentRect?.width ?? 0;
        setNarrow(width > 0 && width < NARROW_WIDTH);
      });
      observer.observe(nav.parentElement);
    }

    return () => {
      observer?.disconnect();
      if (region) region.style.display = '';
      node.remove();
      regionRef.current = null;
      setHost(null);
    };
  }, []);

  const active = prefs.mode === 'session' && !narrow && host !== null;

  useLayoutEffect(() => {
    const region = regionRef.current;
    if (!host) return undefined;
    host.hidden = false;
    if (!region) return undefined;

    // The native region is not a pure workspace list: dsh-ssh prepends its
    // remote panel as `.dsh-ssh-sidebar`. Hiding the whole region would take
    // that panel away, so keep it visible and hide only the native browser
    // nodes; our pane then sits right below the SSH panel.
    const HIDDEN = 'data-dsv-native-hidden';

    const restoreRegion = () => {
      for (const node of region.querySelectorAll(`[${HIDDEN}]`)) {
        node.style.display = node.getAttribute(HIDDEN) ?? '';
        node.removeAttribute(HIDDEN);
      }
      region.style.display = '';
      region.style.flex = '';
      region.style.overflow = '';
      region.style.minHeight = '';
      region.style.height = '';
      region.style.maxHeight = '';
    };

    // dsh >= 0.2.2 lays the sidebar scroll area out as a grid whose rows/columns
    // are explicit (rail gutter 4px, nav, gap, region). A node inserted after the
    // nav without a placement is auto-placed into the 4x8 gutter, so the pane
    // collapses to nothing. Mirror the region's own placement instead: the grid
    // then sizes the cell from our content exactly like the native region.
    const placeHost = () => {
      const parent = host.parentElement;
      if (!parent || !region || !region.isConnected) {
        host.classList.remove('dsv-boardHost--grid');
        host.style.gridColumn = '';
        host.style.gridRow = '';
        return;
      }
      const layout = getComputedStyle(parent);
      const cell = getComputedStyle(region);
      if (layout.display === 'grid' && cell.gridColumn !== 'auto' && cell.gridRow !== 'auto') {
        host.classList.add('dsv-boardHost--grid');
        host.style.gridColumn = cell.gridColumn;
        host.style.gridRow = cell.gridRow;
        return;
      }
      host.classList.remove('dsv-boardHost--grid');
      host.style.gridColumn = '';
      host.style.gridRow = '';
    };

    // dsh >= 0.2.2 wraps region children in `display: contents` nodes, so the
    // SSH panel is no longer a direct child of `.regionArea`. Flatten those
    // wrappers to see the real flex items of the region.
    const flattenContents = (root) => {
      const items = [];
      const visit = (el) => {
        for (const child of el.children) {
          if (getComputedStyle(child).display === 'contents') visit(child);
          else items.push(child);
        }
      };
      visit(root);
      return items;
    };

    const applyLayout = () => {
      const nav = region.parentElement?.querySelector('nav') ?? region.previousElementSibling;
      if (!active) {
        restoreRegion();
        host.classList.remove('dsv-boardHost--inline');
        if (nav) nav.insertAdjacentElement('afterend', host);
        host.style.flex = '0 0 auto';
        host.style.height = 'auto';
        return;
      }

      const ssh = region.querySelector('.dsh-ssh-sidebar');
      if (ssh) {
        if (host.parentElement !== region) region.appendChild(host);
        host.classList.add('dsv-boardHost--inline');
        for (const node of flattenContents(region)) {
          if (node === host || node === ssh || node.contains(ssh) || node.contains(host)) continue;
          node.setAttribute(HIDDEN, node.style.display);
          node.style.display = 'none';
        }
        ssh.style.display = '';
        region.style.display = '';
        region.style.flex = '1 1 auto';
        region.style.overflow = 'visible';
        region.style.minHeight = '0';
        region.style.height = 'auto';
        // The region is a max-content grid row; without a cap the pane would
        // grow with the session list and push the panel navigation away.
        region.style.maxHeight = getComputedStyle(region.parentElement).display === 'grid' ? '100cqh' : '';
        host.style.flex = '1 1 auto';
        host.style.height = 'auto';
        return;
      }

      restoreRegion();
      host.classList.remove('dsv-boardHost--inline');
      if (nav) nav.insertAdjacentElement('afterend', host);
      region.style.display = 'none';
      host.style.flex = '1 1 auto';
      host.style.height = 'auto';
    };

    const apply = () => {
      applyLayout();
      placeHost();
    };

    apply();
    let observer;
    if (typeof MutationObserver === 'function') {
      observer = new MutationObserver(apply);
      observer.observe(region, { childList: true });
    }
    return () => {
      observer?.disconnect();
      restoreRegion();
    };
  }, [active, host]);

  return (
    <>
      <span ref={anchorRef} className="dsv-footAnchor" aria-hidden="true" />
      {active &&
        createPortal(
          <div
            className="dsv-workarea"
            onClick={(event) => {
              // Portal React events still bubble through the footer row.
              event.stopPropagation();
            }}
          >
            <style>{STYLES}</style>
            <SidebarWorkspacePane
              t={t}
              useSessions={useSessions}
              useSessionStatus={useSessionStatus}
              useWorkspaces={useWorkspaces}
              {...paneProps}
            />
          </div>,
          host,
        )}
    </>
  );
}
