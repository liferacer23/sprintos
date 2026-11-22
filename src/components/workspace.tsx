'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  LayoutGrid,
  List,
  Inbox as InboxIcon,
  Layers,
  FolderKanban,
  Route,
  ChartNoAxesCombined,
  Users,
  Settings2,
  Search,
  Plus,
  ChevronDown,
  ChevronRight,
  Sun,
  Moon,
  Menu,
  X,
  ArrowUpRight,
  LogOut,
  Command,
  GitBranch,
  RotateCcw,
  Check,
  Calendar,
  Filter,
} from 'lucide-react';
import type { WorkspaceData, IssueRow, Result } from '@/lib/service';
import { statuses, statusLabels, type Action } from '@/lib/validation';
import { request } from './auth';
import { Modal, Empty, Heading, Section } from './ui';
import { EntityDialog, type EntityConfig, type Act } from './forms';
import { IssueDialog, IssueCard } from './issue-dialog';
import { IssueList, Projects, Roadmap, Cycles, Analytics, Capacity, Inbox } from './views';
const navigation = [
  { id: 'board', name: 'Board', icon: LayoutGrid },
  { id: 'issues', name: 'All issues', icon: List },
  { id: 'backlog', name: 'Backlog', icon: Layers },
  { id: 'cycles', name: 'Cycles', icon: RotateCcw },
  { id: 'projects', name: 'Projects', icon: FolderKanban },
  { id: 'roadmap', name: 'Roadmap', icon: Route },
  { id: 'analytics', name: 'Insights', icon: ChartNoAxesCombined },
  { id: 'capacity', name: 'Capacity', icon: Users },
];
export function Workspace({ view }: { view: string }) {
  const router = useRouter(),
    params = useSearchParams();
  const [data, setData] = useState<WorkspaceData | null>(null),
    [error, setError] = useState(''),
    [toast, setToast] = useState(''),
    [menu, setMenu] = useState(false),
    [dark, setDark] = useState(false),
    [command, setCommand] = useState(false),
    [query, setQuery] = useState(''),
    [entity, setEntity] = useState<EntityConfig | null>(null),
    [issue, setIssue] = useState<string | null>(null),
    [newIssue, setNewIssue] = useState(false),
    [newStatus, setNewStatus] = useState<(typeof statuses)[number]>('TODO'),
    [team, setTeam] = useState(params.get('team') || ''),
    [project, setProject] = useState(''),
    [optimistic, setOptimistic] = useState<IssueRow[] | null>(null),
    [moving, setMoving] = useState(false),
    [confirmation, setConfirmation] = useState<{
      action: Action;
      title: string;
      text: string;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [integrationTeam, setIntegrationTeam] = useState('');
  const refresh = useCallback(async () => {
    try {
      setData(await request<WorkspaceData>('/api/data'));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the workspace.');
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    setTeam(params.get('team') || '');
    setProject('');
  }, [params]);
  useEffect(() => {
    const saved = localStorage.getItem('sprintos-theme') === 'dark';
    setDark(saved);
    document.documentElement.dataset.theme = saved ? 'dark' : 'light';
    return () => {
      delete document.documentElement.dataset.theme;
    };
  }, []);
  useEffect(() => {
    const keyboard = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setCommand((v) => !v);
      }
      if (
        e.key === 'c' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement) &&
        !(e.target instanceof HTMLSelectElement) &&
        !(e.target instanceof HTMLElement && e.target.closest('dialog')) &&
        data?.actor.role !== 'VIEWER' &&
        data?.teams.length
      ) {
        e.preventDefault();
        setNewIssue(true);
      }
    };
    document.addEventListener('keydown', keyboard);
    return () => document.removeEventListener('keydown', keyboard);
  }, [data]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(t);
  }, [toast]);
  const act: Act = async (input) => {
    const result = await request<Result>('/api/actions', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    await refresh();
    setToast(result.message);
    return result;
  };
  const open = (c: EntityConfig) => setEntity(c);
  const confirm = (action: Action, title: string, text: string) =>
    setConfirmation({ action, title, text });
  const editor = !!data && data.actor.role !== 'VIEWER';
  const admin = !!data && ['OWNER', 'ADMIN'].includes(data.actor.role);
  const name =
    view === 'inbox'
      ? 'Inbox'
      : view === 'my-issues'
        ? 'My issues'
        : view === 'settings'
          ? 'Workspace settings'
          : navigation.find((n) => n.id === view)?.name || 'Board';
  let content: ReactNode = null;
  if (data) {
    const all = optimistic || data.issues;
    const selected = all.filter(
      (i) => (!team || i.teamId === team) && (!project || i.projectId === project),
    );
    const cycle = data.sprints.find((s) => s.status === 'ACTIVE' && (!team || s.teamId === team));
    switch (view) {
      case 'board':
        content = (
          <>
            <div className="board-heading">
              <div>
                <div className="eyebrow">THE WORK, IN MOTION</div>
                <h1>{team ? data.teams.find((t) => t.id === team)?.name : 'Product board'}</h1>
                <p>A shared picture of what’s next, what’s moving, and what’s done.</p>
              </div>
              <div className="board-heading-right">
                <div className="collaborators">
                  {data.members.slice(0, 4).map((m) => (
                    <span
                      className="avatar"
                      key={m.id}
                      title={`${m.user.name} · ${m.role.toLowerCase()}`}
                    >
                      {m.user.name
                        .split(' ')
                        .map((n) => n[0])
                        .join('')}
                    </span>
                  ))}
                </div>
                <span>{data.members.length} teammates</span>
                {admin && (
                  <button
                    className="button secondary small"
                    disabled={data.workspace.demo}
                    title={
                      data.workspace.demo ? 'Invitations require a private workspace' : undefined
                    }
                    onClick={() => open({ kind: 'invite' })}
                  >
                    Invite
                    <Plus size={13} />
                  </button>
                )}
              </div>
            </div>
            <div className="board-viewbar">
              <div className="view-tabs">
                <span className="selected">
                  <LayoutGrid size={14} />
                  Board
                </span>
                <Link prefetch={false} href="/app/issues">
                  <List size={14} />
                  List
                </Link>
              </div>
              <div>
                <label className="filter-control">
                  <Filter size={13} />
                  <select
                    aria-label="Board team"
                    value={team}
                    onChange={(e) => {
                      setTeam(e.target.value);
                      setProject('');
                    }}
                  >
                    <option value="">All teams</option>
                    {data.teams.map((t) => (
                      <option value={t.id} key={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
                <select
                  aria-label="Board project"
                  value={project}
                  onChange={(e) => setProject(e.target.value)}
                >
                  <option value="">All projects</option>
                  {data.projects
                    .filter((p) => !team || p.teamId === team)
                    .map((p) => (
                      <option value={p.id} key={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>
            {cycle ? (
              <div className="active-cycle-strip">
                <span className="cycle-symbol">
                  <RotateCcw size={15} />
                </span>
                <strong>{cycle.name}</strong>
                <span>{cycle.goal}</span>
                <div>
                  <Calendar size={12} />
                  {new Date(cycle.endDate + 'T00:00:00Z').toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    timeZone: 'UTC',
                  })}
                </div>
                <Link prefetch={false} href="/app/cycles">
                  View cycle
                  <ArrowUpRight size={12} />
                </Link>
              </div>
            ) : (
              <div className="active-cycle-strip">
                <RotateCcw size={15} />
                <span>No active cycle for this view. Plan a focused next chapter.</span>
                {admin && (
                  <button
                    className="text-button"
                    disabled={!data.teams.length}
                    onClick={() => open({ kind: 'cycle', teamId: team || undefined })}
                  >
                    Plan cycle
                    <Plus size={12} />
                  </button>
                )}
              </div>
            )}
            {!data.teams.length ? (
              <Empty
                title="A team is a good place to start"
                text="Create your first team, then add projects and issues to build momentum."
              >
                {admin && (
                  <button className="button primary" onClick={() => open({ kind: 'team' })}>
                    <Plus size={14} />
                    Create team
                  </button>
                )}
              </Empty>
            ) : (
              <div className="board-scroll">
                <div className="kanban-board">
                  {(['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'] as const).map((status) => {
                    const rows = selected.filter((i) => i.status === status && !i.parentId);
                    return (
                      <section
                        key={status}
                        className={`board-column column-${status.toLowerCase()}`}
                        data-status={status}
                        aria-label={`${statusLabels[status]} column`}
                        onDragOver={(e) => {
                          if (editor && !moving) e.preventDefault();
                        }}
                        onDrop={async (e) => {
                          e.preventDefault();
                          if (!editor || moving) return;
                          const id = e.dataTransfer.getData('text/plain');
                          const old = all.find((i) => i.id === id);
                          if (!old || old.status === status) return;
                          setMoving(true);
                          setOptimistic(all.map((i) => (i.id === id ? { ...i, status } : i)));
                          try {
                            await act({ action: 'issue.move', id, version: old.version, status });
                          } catch (e) {
                            setError(
                              e instanceof Error
                                ? e.message
                                : 'The issue could not move. The board was restored.',
                            );
                          } finally {
                            setOptimistic(null);
                            setMoving(false);
                          }
                        }}
                      >
                        <header>
                          <span className={`state-dot state-${status.toLowerCase()}`} />
                          <h2>{statusLabels[status]}</h2>
                          <span className="count">{rows.length}</span>
                          {editor && (
                            <button
                              className="icon-button"
                              aria-label={`Create ${statusLabels[status]} issue`}
                              onClick={() => {
                                setNewStatus(status);
                                setNewIssue(true);
                              }}
                            >
                              <Plus size={15} />
                            </button>
                          )}
                        </header>
                        <div className="column-cards">
                          {rows.map((i) => (
                            <IssueCard
                              key={i.id}
                              issue={i}
                              onOpen={setIssue}
                              draggable={editor && !moving}
                            />
                          ))}
                        </div>
                        {editor && (
                          <button
                            className="column-add"
                            onClick={() => {
                              setNewStatus(status);
                              setNewIssue(true);
                            }}
                          >
                            <Plus size={14} />
                            Add issue
                          </button>
                        )}
                      </section>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="board-footnote">
              <span>
                <span className="status-dot" />
                Saved to your workspace
              </span>
              <span>
                Press <kbd>C</kbd> to create an issue · <kbd>⌘ K</kbd> to navigate
              </span>
            </div>
          </>
        );
        break;
      case 'issues':
      case 'backlog':
      case 'my-issues':
        content = (
          <>
            <Heading
              eyebrow={view === 'backlog' ? 'THE POSSIBILITIES AHEAD' : 'THE WORK, WITH CONTEXT'}
              title={name}
              description={
                view === 'backlog'
                  ? 'A thoughtful place for the work that comes next.'
                  : 'Every issue has a purpose. Find the context you need.'
              }
            >
              {editor && (
                <button
                  className="button primary"
                  disabled={!data.teams.length}
                  onClick={() => {
                    setNewStatus('TODO');
                    setNewIssue(true);
                  }}
                >
                  <Plus size={15} />
                  New issue
                </button>
              )}
            </Heading>
            <IssueList
              key={`${view}-${data.workspace.id}`}
              view={view}
              data={data}
              onOpen={setIssue}
            />
          </>
        );
        break;
      case 'projects':
        content = <Projects data={data} open={open} onIssue={setIssue} />;
        break;
      case 'roadmap':
        content = <Roadmap data={data} open={open} />;
        break;
      case 'cycles':
        content = <Cycles data={data} open={open} confirm={confirm} />;
        break;
      case 'analytics':
        content = <Analytics data={data} />;
        break;
      case 'capacity':
        content = <Capacity data={data} open={open} />;
        break;
      case 'inbox':
        content = <Inbox data={data} act={act} onOpen={setIssue} />;
        break;
      case 'settings':
        content = (
          <>
            <Heading
              eyebrow="A WORKSPACE THAT FITS YOUR TEAM"
              title="Workspace settings"
              description="People, permissions and the connections that keep work moving."
            />
            <Section
              title="The workspace"
              description="Each workspace has independent members, data and permissions."
              action={
                admin ? (
                  <button
                    className="button secondary small"
                    onClick={() => open({ kind: 'workspace' })}
                  >
                    Edit preferences
                  </button>
                ) : undefined
              }
            >
              <div className="workspace-settings-row">
                <div>
                  <span className="workspace-monogram">
                    {data.workspace.name
                      .split(' ')
                      .map((n) => n[0])
                      .join('')
                      .slice(0, 2)}
                  </span>
                  <span>
                    <strong>{data.workspace.name}</strong>
                    <small>
                      {data.workspace.demo ? 'Isolated synthetic demo' : 'Private workspace'} · Your
                      role: {data.actor.role.toLowerCase()}
                    </small>
                  </span>
                </div>
                {!data.workspace.demo && (
                  <button
                    className="button secondary small"
                    onClick={() => open({ kind: 'new-workspace' })}
                  >
                    New workspace
                    <Plus size={13} />
                  </button>
                )}
              </div>
            </Section>
            <Section
              title="People and access"
              description="Viewers can read; members can work on issues; admins manage planning; owners control roles."
              action={
                admin ? (
                  <button
                    className="button secondary small"
                    disabled={data.workspace.demo}
                    onClick={() => open({ kind: 'invite' })}
                  >
                    Invite a teammate
                    <Plus size={13} />
                  </button>
                ) : undefined
              }
            >
              {data.workspace.demo && (
                <div className="notice">
                  Demo teammates are synthetic. Create a private account to invite real
                  collaborators.
                </div>
              )}
              <div className="members-list">
                {data.members.map((m) => (
                  <div key={m.id}>
                    <span className="avatar">
                      {m.user.name
                        .split(' ')
                        .map((n) => n[0])
                        .join('')}
                    </span>
                    <div>
                      <strong>{m.user.name}</strong>
                      <small>
                        {data.workspace.demo ? 'Synthetic demo teammate' : m.user.email}
                      </small>
                    </div>
                    <span className="pill">{m.role.toLowerCase()}</span>
                    {data.actor.role === 'OWNER' && m.role !== 'OWNER' && (
                      <button
                        className="text-button"
                        onClick={() => open({ kind: 'role', id: m.id })}
                      >
                        Manage
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {data.invitations.length > 0 && (
                <div className="invitations-list">
                  <h3>Invitations</h3>
                  {data.invitations.map((i) => (
                    <div key={i.id}>
                      <span>{i.email}</span>
                      <span className="pill">{i.role.toLowerCase()}</span>
                      <small>
                        {i.acceptedAt
                          ? 'Accepted'
                          : new Date(i.expiresAt) < new Date()
                            ? 'Expired'
                            : 'Expires ' + new Date(i.expiresAt).toLocaleDateString()}
                      </small>
                    </div>
                  ))}
                </div>
              )}
            </Section>
            <Section
              title="Teams and labels"
              description="Shared conventions make the small details easier."
              action={
                admin ? (
                  <div className="heading-actions">
                    <button
                      className="button secondary small"
                      onClick={() => open({ kind: 'label' })}
                    >
                      New label
                      <Plus size={13} />
                    </button>
                    <button
                      className="button secondary small"
                      onClick={() => open({ kind: 'team' })}
                    >
                      Create team
                      <Plus size={13} />
                    </button>
                  </div>
                ) : undefined
              }
            >
              <div className="teams-settings">
                {data.teams.map((t) => (
                  <div key={t.id}>
                    <span className="team-badge">{t.key}</span>
                    <div>
                      <strong>{t.name}</strong>
                      <small>{t.members.length} team members</small>
                    </div>
                    {admin && (
                      <button
                        className="text-button"
                        onClick={() => open({ kind: 'capacity', teamId: t.id })}
                      >
                        Manage team
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="labels-settings">
                {data.labels.map((l) => (
                  <span key={l.id}>
                    <i style={{ background: l.color }} />
                    {l.name}
                  </span>
                ))}
              </div>
            </Section>
            <Section
              title="GitHub"
              description="Connect a repository, sync its latest issues and link pull requests from verified webhooks."
              action={<GitBranch size={22} />}
            >
              <div className="integration-summary">
                <span className="integration-icon">
                  <GitBranch size={25} />
                </span>
                <div>
                  <strong>
                    {data.github
                      ? 'Connected as ' + data.github.login
                      : 'Your code, connected to the context.'}
                  </strong>
                  <p>
                    {data.github?.repository ||
                      'No repository connected. Demo pull requests are labeled synthetic examples.'}
                  </p>
                </div>
                {admin && !data.workspace.demo && data.integrations.githubConfigured && (
                  <a className="button secondary small" href="/api/github/connect">
                    {data.github ? 'Reconnect GitHub' : 'Connect GitHub'}
                    <ArrowUpRight size={13} />
                  </a>
                )}
              </div>
              {data.workspace.demo ? (
                <div className="notice">
                  The demo uses synthetic PR context. GitHub OAuth and webhooks require an
                  owner-configured connection in a private workspace.
                </div>
              ) : data.github && admin ? (
                <>
                  <div className="integration-actions">
                    <button
                      className="button secondary small"
                      onClick={() => open({ kind: 'repository' })}
                    >
                      Choose repository
                    </button>
                    <select
                      aria-label="GitHub import team"
                      value={integrationTeam || data.teams[0]?.id || ''}
                      onChange={(e) => setIntegrationTeam(e.target.value)}
                    >
                      {data.teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                    <button
                      className="button secondary small"
                      disabled={!data.github.repository || !data.teams.length || busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const result = await request<Result>('/api/github/sync', {
                            method: 'POST',
                            body: JSON.stringify({ teamId: integrationTeam || data.teams[0].id }),
                          });
                          await refresh();
                          setToast(result.message);
                        } catch (e) {
                          setError(e instanceof Error ? e.message : 'GitHub sync failed.');
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Sync latest issues
                      <RotateCcw size={13} />
                    </button>
                  </div>
                  <p className="footnote">
                    Sync inspects the latest 100 repository entries, excluding pull requests, and
                    updates source-owned title, description and closed state. It never writes to
                    GitHub. Configure a verified pull-request webhook to link code activity.
                  </p>
                </>
              ) : (
                <p className="footnote">
                  GitHub is not enabled for this environment. An application owner must configure
                  GitHub OAuth credentials, token encryption and the webhook secret before the
                  connection is available.
                </p>
              )}
            </Section>
            {data.workspace.demo && (
              <section className="panel reset-panel">
                <div>
                  <h2>A fresh start</h2>
                  <p>Restore this demo workspace’s synthetic projects, issues and cycles.</p>
                </div>
                <button
                  className="button secondary"
                  onClick={() =>
                    confirm(
                      { action: 'demo.reset' },
                      'Reset your demo workspace?',
                      'Replace changes in this demo with the original synthetic workspace. Other visitors and private workspaces stay separate.',
                    )
                  }
                >
                  <RotateCcw size={14} />
                  Reset demo
                </button>
              </section>
            )}
            <Section title="A clear trail" description="Recent changes in this workspace.">
              <div className="workspace-activity">
                {data.activities.slice(0, 15).map((a) => (
                  <div key={a.id}>
                    <span className="activity-dot" />
                    <div>
                      <strong>{a.actor?.user.name || 'System'}</strong>
                      <p>{a.detail}</p>
                    </div>
                    <time>{new Date(a.createdAt).toLocaleDateString()}</time>
                  </div>
                ))}
              </div>
            </Section>
          </>
        );
        break;
    }
  }
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <aside className={`sidebar ${menu ? 'open' : ''}`}>
        <Link prefetch={false} href="/" className="wordmark">
          <span className="logo-mark">S</span>Sprint<span>OS</span>
        </Link>
        <button
          className="mobile-close icon-button"
          aria-label="Close navigation"
          onClick={() => setMenu(false)}
        >
          <X size={18} />
        </button>
        <div className="workspace-select">
          <span className="workspace-monogram">
            {data?.workspace.name
              .split(' ')
              .map((n) => n[0])
              .join('')
              .slice(0, 2) || 'OS'}
          </span>
          <select
            aria-label="Switch workspace"
            value={data?.workspace.id || ''}
            onChange={async (e) => {
              try {
                await act({ action: 'workspace.switch', id: e.target.value });
                setTeam('');
                setProject('');
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Could not switch workspace.');
              }
            }}
          >
            {data?.workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <ChevronDown size={13} />
        </div>
        <button className="command-launch" onClick={() => setCommand(true)}>
          <Search size={15} />
          <span>Find anything…</span>
          <kbd>⌘ K</kbd>
        </button>
        <nav aria-label="Personal navigation">
          <Link
            prefetch={false}
            href="/app/inbox"
            className={`nav-item ${view === 'inbox' ? 'active' : ''}`}
            onClick={() => setMenu(false)}
          >
            <InboxIcon size={16} />
            Inbox
            {data && data.notifications.some((n) => !n.read) && (
              <span className="nav-count">{data.notifications.filter((n) => !n.read).length}</span>
            )}
          </Link>
          <Link
            prefetch={false}
            href="/app/my-issues"
            className={`nav-item ${view === 'my-issues' ? 'active' : ''}`}
            onClick={() => setMenu(false)}
          >
            <Check size={16} />
            My issues
          </Link>
        </nav>
        <div className="nav-divider" />
        <span className="nav-label">WORKSPACE</span>
        <nav aria-label="Workspace navigation">
          {navigation.map((n) => (
            <Link
              prefetch={false}
              href={`/app/${n.id}`}
              key={n.id}
              className={`nav-item ${view === n.id ? 'active' : ''}`}
              aria-current={view === n.id ? 'page' : undefined}
              onClick={() => setMenu(false)}
            >
              <n.icon size={16} />
              {n.name}
              {n.id === 'issues' && data && (
                <span className="nav-count">
                  {Object.values(data.analytics.totals).reduce((s, v) => s + v, 0)}
                </span>
              )}
            </Link>
          ))}
        </nav>
        <div className="nav-divider" />
        <div className="nav-label-row">
          <span className="nav-label">YOUR TEAMS</span>
          {admin && (
            <button
              className="icon-button"
              aria-label="Create a team"
              onClick={() => open({ kind: 'team' })}
            >
              <Plus size={13} />
            </button>
          )}
        </div>
        <nav aria-label="Team navigation">
          {data?.teams.map((t, i) => (
            <Link
              prefetch={false}
              href={`/app/board?team=${t.id}`}
              className="team-nav"
              key={t.id}
              onClick={() => setMenu(false)}
            >
              <span className={`team-icon team-icon-${i % 3}`}>{t.key.slice(0, 1)}</span>
              <span>{t.name}</span>
              <ChevronRight size={12} />
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <Link
            prefetch={false}
            href="/app/settings"
            className={`nav-item ${view === 'settings' ? 'active' : ''}`}
            onClick={() => setMenu(false)}
          >
            <Settings2 size={16} />
            Workspace settings
          </Link>
          <button
            className="profile"
            onClick={async () => {
              try {
                await request('/api/auth/logout', { method: 'POST', body: '{}' });
                router.push('/');
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Could not sign out.');
              }
            }}
          >
            <span className="avatar">
              {data?.actor.name
                .split(' ')
                .map((n) => n[0])
                .join('') || 'OS'}
            </span>
            <span>
              <strong>{data?.actor.name || 'Your workspace'}</strong>
              <small>{data?.actor.role.toLowerCase() || 'Member'} · Sign out</small>
            </span>
            <LogOut size={14} />
          </button>
        </div>
      </aside>
      {menu && (
        <button
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setMenu(false)}
        />
      )}
      <div className="main-wrap">
        <header className="topbar">
          <div>
            <button
              className="mobile-menu icon-button"
              aria-label="Open navigation"
              onClick={() => setMenu(true)}
            >
              <Menu size={19} />
            </button>
            <span className="breadcrumb">
              {data?.workspace.name || 'Workspace'}
              <ChevronRight size={12} />
              <strong>{name}</strong>
            </span>
          </div>
          <div>
            <button
              className="icon-button"
              aria-label={dark ? 'Use light theme' : 'Use dark theme'}
              onClick={() => {
                setDark(!dark);
                document.documentElement.dataset.theme = !dark ? 'dark' : 'light';
                localStorage.setItem('sprintos-theme', !dark ? 'dark' : 'light');
              }}
            >
              {dark ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            {editor && view === 'board' && (
              <button
                className="button primary small"
                disabled={!data?.teams.length}
                onClick={() => {
                  setNewStatus('TODO');
                  setNewIssue(true);
                }}
              >
                <Plus size={14} />
                New issue
              </button>
            )}
            <span className="avatar small">
              {data?.actor.name
                .split(' ')
                .map((n) => n[0])
                .join('') || 'OS'}
            </span>
          </div>
        </header>
        {data?.workspace.demo && (
          <div className="demo-banner">
            <span className="status-dot" />
            <strong>Your own demo workspace.</strong>
            <span>Everything here is synthetic. Explore freely.</span>
            <Link prefetch={false} href="/register">
              Make it yours
              <ArrowUpRight size={12} />
            </Link>
          </div>
        )}
        <main id="main">
          {error && (
            <div className="notice error" role="alert">
              {error}
              <button className="text-button" onClick={() => void refresh()}>
                Reload workspace
              </button>
              <Link prefetch={false} href="/sign-in">
                Sign in
              </Link>
            </div>
          )}
          {data?.truncated && (
            <div className="notice">
              Board and capacity previews use the first 500 top-level issues. Use the paginated
              issue list to find every record.
            </div>
          )}
          {!data && !error ? (
            <div className="workspace-loading" role="status">
              <div className="skeleton short" />
              <div className="loading-columns">
                {[0, 1, 2, 3].map((i) => (
                  <div className="skeleton tall" key={i} />
                ))}
              </div>
              <span>Bringing the team’s work into focus…</span>
            </div>
          ) : (
            content
          )}
        </main>
      </div>
      {entity && data && (
        <EntityDialog config={entity} data={data} act={act} onClose={() => setEntity(null)} />
      )}{' '}
      {(issue || newIssue) && data && (
        <IssueDialog
          key={issue || 'new'}
          id={issue || undefined}
          data={data}
          act={act}
          initialTeam={team || undefined}
          initialStatus={view === 'backlog' ? 'BACKLOG' : newStatus}
          onOpen={(id) => {
            setNewIssue(false);
            setIssue(id);
          }}
          onClose={() => {
            setIssue(null);
            setNewIssue(false);
          }}
        />
      )}
      {confirmation && (
        <Modal title={confirmation.title} onClose={() => !busy && setConfirmation(null)}>
          <p className="modal-intro">{confirmation.text}</p>
          <div className="form-actions">
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => setConfirmation(null)}
            >
              Not yet
            </button>
            <button
              className="button primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await act(confirmation.action);
                  setConfirmation(null);
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Could not complete the change.');
                  setConfirmation(null);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? 'Saving…' : 'Confirm'}
            </button>
          </div>
        </Modal>
      )}
      {command && (
        <Modal title="Find your next step" onClose={() => setCommand(false)}>
          <div className="command-input">
            <Command size={18} />
            <input
              aria-label="Search workspace pages"
              autoFocus
              placeholder="Jump to a view…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="command-results">
            {[
              ...navigation,
              { id: 'inbox', name: 'Inbox', icon: InboxIcon },
              { id: 'settings', name: 'Settings', icon: Settings2 },
            ]
              .filter((n) => n.name.toLowerCase().includes(query.toLowerCase()))
              .map((n) => (
                <Link
                  prefetch={false}
                  href={`/app/${n.id}`}
                  key={n.id}
                  onClick={() => {
                    setCommand(false);
                    setQuery('');
                    setMenu(false);
                  }}
                >
                  <n.icon size={16} />
                  {n.name}
                  <ArrowUpRight size={13} />
                </Link>
              ))}
          </div>
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          {toast}
          <button
            className="icon-button"
            aria-label="Dismiss notification"
            onClick={() => setToast('')}
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
