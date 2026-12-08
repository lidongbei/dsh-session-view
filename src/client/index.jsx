import { SessionView } from './session-view.jsx';
import { SessionViewSettings } from './settings-section.jsx';
import { SidebarHost } from './sidebar-board.jsx';
import { en, zh } from './locales.js';

/** Stable key shared by the sidebar entry and the main panel. */
export const PANEL_ID = 'dsh-session-view';
const NS = PANEL_ID;

/** Services needed by this UI contribution. */
export const inject = ['slots', 'locale', 'uiWorkspace', 'layout', 'sessions', 'workspaces', 'remote', 'remote.session'];

export function apply(ctx) {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-session-view: dictionaries');
  const t = ctx.locale.bind(NS);
  const ui = ctx.uiWorkspace;

  const renameSession = async (sessionId, title) => {
    const result = await ctx.sessions.using(
      sessionId,
      { source: 'workspaceOperation' },
      (reference) => reference.binding.session.rename(title),
    );
    if (!result.ok) throw new Error(result.error.message);
  };

  const searchSessions = async (query, signal) => {
    const result = await ctx.sessions.search(query, signal);
    if (!result.ok) throw new Error(result.error.message);
    return result.value;
  };

  const workspaceActions = {
    renameWorkspace: (workspaceId, title) => ctx.workspaces.rename(workspaceId, title),
    deleteWorkspace: (workspaceId) => ctx.workspaces.delete(workspaceId),
    createWorkspace: (options) => ctx.workspaces.create(options),
    insertWorkspaceBefore: (workspaceId, beforeWorkspaceId) => ctx.workspaces.insertBefore(workspaceId, beforeWorkspaceId),
  };

  const openInExplorer = async (target) => {
    const result = await ctx.remote.session.openWorkspacePath({ path: target });
    if (!result?.ok) throw new Error(result?.error?.message ?? 'open failed');
    return result.value;
  };

  const paneActions = {
    openInExplorer,
    openSession: (target) => ui.openSession(target),
    openWorkspace: (workspaceId, options) => ui.openWorkspace(workspaceId, options),
    pinSession: (sessionId) => ui.pinSession(sessionId),
    unpinSession: (sessionId) => ui.unpinSession(sessionId),
    archiveSession: (sessionId, options) => ui.archiveSession(sessionId, options),
    unarchiveSession: (sessionId) => ui.unarchiveSession(sessionId),
    startSession: (workspaceId, options) => {
      ctx.layout.selectPanel(null);
      return ui.startSession(workspaceId, options);
    },
    forkSession: (sessionId, onCreated, options) => ui.forkSession(sessionId, onCreated, options),
    pickDirectory: () => ui.pickDirectory(),
    renameSession,
    searchSessions,
    ...workspaceActions,
  };

  ctx.slots.inject('main', () =>
    ctx.slots.register(
      {
        name: 'main',
        key: PANEL_ID,
        locale: NS,
        inject: () => ({
          openSession: paneActions.openSession,
          pinSession: paneActions.pinSession,
          unpinSession: paneActions.unpinSession,
          archiveSession: paneActions.archiveSession,
          unarchiveSession: paneActions.unarchiveSession,
          openInExplorer: paneActions.openInExplorer,
        }),
      },
      SessionView,
    ),
  );

  ctx.slots.inject('sidebar.footer.action', () =>
    ctx.slots.register(
      {
        name: 'sidebar.footer.action',
        id: `${PANEL_ID}-mode`,
        locale: NS,
        order: 10,
        inject: () => ({
          ...paneActions,
          openPanel: () => ctx.layout.selectPanel(PANEL_ID),
        }),
      },
      SidebarHost,
    ),
  );

  ctx.slots.inject('settings.section', () =>
    ctx.slots.register(
      {
        name: 'settings.section',
        id: PANEL_ID,
        order: 60,
        locale: NS,
        label: () => t('settings.nav'),
      },
      SessionViewSettings,
    ),
  );
}
