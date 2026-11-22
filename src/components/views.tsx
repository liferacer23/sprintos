'use client';
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Plus,
  Flag,
  FolderKanban,
  Calendar,
  CheckCircle2,
  Play,
  Search,
  ChevronRight,
  Users,
  Inbox as InboxIcon,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import type { WorkspaceData, IssuePage } from '@/lib/service';
import type { Action } from '@/lib/validation';
import { statuses, statusLabels, priorities } from '@/lib/validation';
import { request } from './auth';
import { Heading, Section, Empty, Progress } from './ui';
import type { EntityConfig, Act } from './forms';
type Open = (config: EntityConfig) => void;
export function IssueList({
  view,
  data,
  onOpen,
}: {
  view: string;
  data: WorkspaceData;
  onOpen: (id: string) => void;
}) {
  const [search, setSearch] = useState(''),
    [status, setStatus] = useState(view === 'backlog' ? 'BACKLOG' : ''),
    [project, setProject] = useState(''),
    [assignee, setAssignee] = useState(view === 'my-issues' ? data.actor.memberId : ''),
    [cursor, setCursor] = useState(''),
    [result, setResult] = useState<IssuePage | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setResult(
        await request<IssuePage>(
          '/api/issues?' +
            new URLSearchParams({
              search,
              status,
              project,
              assignee,
              ...(cursor ? { cursor } : {}),
            }),
        ),
      );
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load issues.');
    } finally {
      setLoading(false);
    }
  }, [search, status, project, assignee, cursor]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 140);
    return () => clearTimeout(t);
  }, [load, data]);
  const filter = (set: (s: string) => void, value: string) => {
    set(value);
    setCursor('');
  };
  return (
    <section className="issue-list-panel">
      <div className="list-toolbar">
        <label className="search-field">
          <Search size={16} />
          <input
            aria-label="Search issues"
            placeholder="Search title, description or issue key…"
            value={search}
            onChange={(e) => filter(setSearch, e.target.value)}
            enterKeyHint="search"
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
          />
        </label>
        <div className="list-filters">
          <select
            aria-label="Filter issue status"
            value={status}
            onChange={(e) => filter(setStatus, e.target.value)}
          >
            <option value="">All statuses</option>
            {statuses.map((s) => (
              <option value={s} key={s}>
                {statusLabels[s]}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter issue project"
            value={project}
            onChange={(e) => filter(setProject, e.target.value)}
          >
            <option value="">All projects</option>
            {data.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter issue assignee"
            value={assignee}
            onChange={(e) => filter(setAssignee, e.target.value)}
          >
            <option value="">All assignees</option>
            {data.members.map((m) => (
              <option value={m.id} key={m.id}>
                {m.user.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      {loading ? (
        <div className="skeleton tall" role="status" aria-label="Loading issues" />
      ) : result?.rows.length ? (
        <div className="issue-list" role="list" aria-label="Issues">
          {result.rows.map((i) => (
            <div className="issue-list-row" role="listitem" key={i.id}>
              <button onClick={() => onOpen(i.id)} aria-label={`Open ${i.key}: ${i.title}`}>
                <span
                  className={`state-dot state-${i.status.toLowerCase()}`}
                  title={statusLabels[i.status]}
                />
                <code>{i.key}</code>
                <strong>{i.title}</strong>
                <span className="row-label">{i.labels[0]}</span>
                <small className="row-project">{i.project?.name || 'No project'}</small>
                <span
                  className={`priority-indicator priority-${i.priority}`}
                  title={priorities[i.priority]}
                >
                  ▂▅▇
                </span>
                <span className="points-badge">{i.points || '—'}</span>
                <span className="avatar tiny">
                  {i.assignee?.user.name
                    .split(' ')
                    .map((v) => v[0])
                    .join('') || '○'}
                </span>
              </button>
            </div>
          ))}
        </div>
      ) : (
        <Empty
          title="A clear slate"
          text="No issues match these filters. Broaden the search, or create the next piece of work."
        />
      )}
      <div className="pagination">
        <span>{result?.rows.length || 0} issues on this page</span>
        <div>
          {cursor && (
            <button className="button secondary small" onClick={() => setCursor('')}>
              First page
            </button>
          )}
          <button
            className="button secondary small"
            disabled={!result?.nextCursor || loading}
            onClick={() => setCursor(result?.nextCursor || '')}
          >
            Next page
            <ChevronRight size={13} />
          </button>
        </div>
      </div>
    </section>
  );
}
export function Projects({
  data,
  open,
  onIssue,
}: {
  data: WorkspaceData;
  open: Open;
  onIssue: (id: string) => void;
}) {
  const [selected, setSelected] = useState('');
  const admin = ['OWNER', 'ADMIN'].includes(data.actor.role);
  const project = data.projects.find((p) => p.id === selected);
  return (
    <>
      <Heading
        eyebrow="OUTCOMES, NOT JUST OUTPUT"
        title="Projects"
        description="A shared direction for the work that matters."
      >
        {admin && (
          <button
            className="button primary"
            disabled={!data.teams.length}
            onClick={() => open({ kind: 'project' })}
          >
            <Plus size={15} />
            New project
          </button>
        )}
      </Heading>
      <div className="project-grid">
        {data.projects.map((p) => {
          const percent = p.total ? Math.round((p.done / p.total) * 100) : 0;
          return (
            <article
              className={`panel project-card ${p.id === selected ? 'selected' : ''}`}
              key={p.id}
            >
              <div className="project-card-top">
                <span
                  className="project-symbol"
                  style={{ color: p.color, background: p.color + '16' }}
                >
                  <FolderKanban size={21} />
                </span>
                <span className={`pill project-status-${p.status.toLowerCase()}`}>
                  {p.status.toLowerCase()}
                </span>
              </div>
              <button className="project-title" onClick={() => setSelected(p.id)}>
                <h2>{p.name}</h2>
                <ArrowUpRight size={16} />
              </button>
              <p>{p.description}</p>
              <div className="project-progress-heading">
                <span>
                  {p.done} of {p.total} issues completed
                </span>
                <strong>{percent}%</strong>
              </div>
              <Progress value={percent} label={`${p.name} progress`} />
              <div className="project-footer">
                <span>
                  <Calendar size={13} />
                  {p.targetDate}
                </span>
                {admin && (
                  <button
                    className="text-button"
                    onClick={() => open({ kind: 'project', id: p.id })}
                  >
                    Settings
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {!data.projects.length && (
        <Empty
          title="Start with a clear outcome"
          text="Create a team first, then add a project to connect its issues and milestones."
        />
      )}
      {project && (
        <Section
          title={project.name}
          description={project.description}
          action={
            admin ? (
              <button
                className="button secondary small"
                onClick={() => open({ kind: 'milestone', projectId: project.id })}
              >
                <Flag size={13} />
                Add milestone
              </button>
            ) : undefined
          }
        >
          <div className="milestone-list">
            {data.milestones
              .filter((m) => m.projectId === project.id)
              .map((m) => (
                <div key={m.id}>
                  <Flag size={16} />
                  <div>
                    <strong>{m.name}</strong>
                    <small>
                      Due {m.dueDate} · {m.done}/{m.total} linked issues complete
                    </small>
                  </div>
                  <span className="pill">
                    {m.total && m.done === m.total ? 'Complete' : 'In progress'}
                  </span>
                </div>
              ))}
          </div>
          <div className="project-issue-list">
            {data.issues
              .filter((i) => i.projectId === project.id)
              .slice(0, 12)
              .map((i) => (
                <button key={i.id} onClick={() => onIssue(i.id)}>
                  <span className={`state-dot state-${i.status.toLowerCase()}`} />
                  <code>{i.key}</code>
                  <span>{i.title}</span>
                  <ArrowUpRight size={13} />
                </button>
              ))}
          </div>
        </Section>
      )}
    </>
  );
}
export function Roadmap({ data, open }: { data: WorkspaceData; open: Open }) {
  const dates = data.projects.flatMap((p) => [+new Date(p.startDate), +new Date(p.targetDate)]);
  const start = dates.length ? Math.min(...dates) : Date.now();
  const end = dates.length ? Math.max(...dates) : Date.now() + 90 * 86400000;
  const span = Math.max(86400000, end - start);
  const today = Math.max(0, Math.min(100, ((Date.now() - start) / span) * 100));
  return (
    <>
      <Heading
        eyebrow="ONE SHARED DIRECTION"
        title="Roadmap"
        description="The big picture, with the details still close."
      >
        {['OWNER', 'ADMIN'].includes(data.actor.role) && (
          <button
            className="button primary"
            disabled={!data.projects.length}
            onClick={() => open({ kind: 'milestone' })}
          >
            <Flag size={15} />
            New milestone
          </button>
        )}
      </Heading>
      <section className="panel roadmap">
        <div className="roadmap-scale">
          <span>
            {new Date(start).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              timeZone: 'UTC',
            })}
          </span>
          <span>PROJECT TIMELINE</span>
          <span>
            {new Date(end).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              timeZone: 'UTC',
            })}
          </span>
        </div>
        {data.projects.map((p) => (
          <div className="roadmap-row" key={p.id}>
            <div>
              <span className="project-dot" style={{ background: p.color }} />
              <strong>{p.name}</strong>
              <small>
                {p.status.toLowerCase()} · {p.startDate} → {p.targetDate}
              </small>
            </div>
            <div
              className="roadmap-track"
              aria-label={`${p.name}, ${p.startDate} to ${p.targetDate}`}
            >
              <span className="today-line" style={{ left: today + '%' }} />
              <div
                className="roadmap-bar"
                style={{
                  left: ((+new Date(p.startDate) - start) / span) * 100 + '%',
                  width:
                    Math.max(3, ((+new Date(p.targetDate) - +new Date(p.startDate)) / span) * 100) +
                    '%',
                  background: p.color + '25',
                  borderColor: p.color + '55',
                  color: p.color,
                }}
              >
                {p.name}
              </div>
              {data.milestones
                .filter((m) => m.projectId === p.id)
                .map((m) => (
                  <span
                    key={m.id}
                    className="milestone-marker"
                    style={{
                      left:
                        Math.max(0, Math.min(100, ((+new Date(m.dueDate) - start) / span) * 100)) +
                        '%',
                    }}
                    title={`${m.name} · ${m.dueDate}`}
                  >
                    <Flag size={12} />
                  </span>
                ))}
            </div>
          </div>
        ))}
        {!data.projects.length && (
          <Empty
            title="Room for the next chapter"
            text="Create a project to begin shaping your team’s roadmap."
          />
        )}
        <div className="roadmap-legend">
          <span>
            <i />
            Today
          </span>
          <span>
            <Flag size={12} />
            Milestone
          </span>
        </div>
      </section>
      <Section
        title="The next checkpoints"
        description="Progress is based on issues explicitly linked to each milestone."
      >
        <div className="milestone-grid">
          {data.milestones.map((m) => (
            <article key={m.id}>
              <Flag size={19} />
              <div>
                <h3>{m.name}</h3>
                <p>{data.projects.find((p) => p.id === m.projectId)?.name}</p>
                <small>
                  {m.dueDate} · {m.done} of {m.total} issues complete
                </small>
                <Progress
                  value={m.total ? (m.done / m.total) * 100 : 0}
                  label={`${m.name} milestone progress`}
                />
              </div>
            </article>
          ))}
        </div>
        {!data.milestones.length && (
          <Empty
            title="Set a meaningful checkpoint"
            text="Milestones make project progress easier to discuss."
          />
        )}
      </Section>
    </>
  );
}
export function Cycles({
  data,
  open,
  confirm,
}: {
  data: WorkspaceData;
  open: Open;
  confirm: (action: Action, title: string, text: string) => void;
}) {
  const admin = ['OWNER', 'ADMIN'].includes(data.actor.role);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <Heading
        eyebrow="FOCUS THE NEXT CHAPTER"
        title="Cycles"
        description="Two-week sprints. Clear goals. A realistic amount of work."
      >
        {admin && (
          <button
            className="button primary"
            disabled={!data.teams.length}
            onClick={() => open({ kind: 'cycle' })}
          >
            <Plus size={15} />
            Plan cycle
          </button>
        )}
      </Heading>
      <div className="cycles-list">
        {data.sprints.map((s) => {
          const issues = data.issues.filter((i) => i.sprintId === s.id);
          const completed = issues.filter((i) => i.status === 'DONE');
          const team = data.teams.find((t) => t.id === s.teamId);
          const canStart =
            s.startDate <= today &&
            s.endDate >= today &&
            !data.sprints.some((c) => c.teamId === s.teamId && c.status === 'ACTIVE');
          return (
            <article
              className={`panel cycle-card ${s.status === 'ACTIVE' ? 'active' : ''}`}
              key={s.id}
            >
              <div className="cycle-heading">
                <span className={`cycle-icon cycle-${s.status.toLowerCase()}`}>
                  {s.status === 'COMPLETED' ? (
                    <CheckCircle2 size={21} />
                  ) : s.status === 'ACTIVE' ? (
                    <Play size={21} />
                  ) : (
                    <Calendar size={21} />
                  )}
                </span>
                <div>
                  <h2>
                    {s.name}
                    <span className="pill">{s.status.toLowerCase()}</span>
                  </h2>
                  <p>
                    {team?.name} · {s.startDate} — {s.endDate}
                  </p>
                </div>
                {admin && s.status === 'ACTIVE' && (
                  <button
                    className="button secondary small"
                    onClick={() =>
                      confirm(
                        { action: 'sprint.complete', id: s.id },
                        'Complete this cycle?',
                        'Completed points are recorded as a historical snapshot. Unfinished issues return to the backlog; cancelled issues remain cancelled.',
                      )
                    }
                  >
                    <CheckCircle2 size={14} />
                    Complete cycle
                  </button>
                )}
                {admin && s.status === 'PLANNED' && (
                  <div className="cycle-start">
                    <button
                      className="button secondary small"
                      disabled={!canStart}
                      onClick={() =>
                        confirm(
                          { action: 'sprint.start', id: s.id },
                          'Start this cycle?',
                          'Capture the planned scope and begin tracking remaining work. Only one cycle can be active per team.',
                        )
                      }
                    >
                      <Play size={13} />
                      Start cycle
                    </button>
                    {!canStart && (
                      <small>
                        {s.startDate > today
                          ? 'Starts ' + s.startDate
                          : s.endDate < today
                            ? 'Planned dates have passed'
                            : 'Complete the active team cycle first'}
                      </small>
                    )}
                  </div>
                )}
              </div>
              <p className="cycle-goal">{s.goal || 'A clear goal starts the conversation.'}</p>
              <div className="cycle-stats">
                <span>
                  <strong>
                    {s.status === 'COMPLETED'
                      ? s.completedPoints
                      : issues
                          .filter((i) => i.status === 'DONE')
                          .reduce((sum, i) => sum + i.points, 0)}
                  </strong>{' '}
                  completed points
                </span>
                <span>
                  <strong>
                    {s.status === 'PLANNED'
                      ? issues.reduce((sum, i) => sum + i.points, 0)
                      : s.plannedPoints}
                  </strong>{' '}
                  planned points
                </span>
                <span>
                  <strong>
                    {completed.length}/{issues.length}
                  </strong>{' '}
                  linked issues complete
                </span>
              </div>
              <Progress
                value={
                  s.status === 'COMPLETED'
                    ? s.plannedPoints
                      ? (s.completedPoints / s.plannedPoints) * 100
                      : 0
                    : issues.length
                      ? (completed.length / issues.length) * 100
                      : 0
                }
                label={`${s.name} completion`}
              />
            </article>
          );
        })}
      </div>
      {!data.sprints.length && (
        <Empty
          title="Make room for focused work"
          text="Plan a cycle, assign issues to it, and start when your team is ready."
        />
      )}
    </>
  );
}
export function Analytics({ data }: { data: WorkspaceData }) {
  const a = data.analytics;
  const done = a.totals.DONE || 0,
    total = Object.values(a.totals).reduce((s, v) => s + v, 0);
  const last = a.velocity.at(-1);
  return (
    <>
      <Heading
        eyebrow="LEARN FROM THE WORK"
        title="Delivery insights"
        description="A conversation starter for the team. Never an individual performance score."
      />
      <div className="delivery-metrics">
        <article>
          <span>Issues completed</span>
          <strong>
            {done}
            <small> / {total}</small>
          </strong>
          <p>Across the recorded workspace</p>
        </article>
        <article>
          <span>Last completed cycle</span>
          <strong>
            {last?.completed ?? '—'}
            <small> pts</small>
          </strong>
          <p>{last?.name || 'No completed cycles yet'}</p>
        </article>
        <article>
          <span>Median cycle time</span>
          <strong>
            {a.cycle.median ?? '—'}
            <small> hours</small>
          </strong>
          <p>{a.cycle.count} completed issues with start times · 90 days</p>
        </article>
        <article>
          <span>Work in progress</span>
          <strong>{(a.totals.IN_PROGRESS || 0) + (a.totals.IN_REVIEW || 0)}</strong>
          <p>In progress and awaiting review</p>
        </article>
      </div>
      <div className="analytics-grid">
        <Section
          title="Cycle velocity"
          description="Immutable planned and completed point snapshots from closed cycles."
        >
          {a.velocity.length ? (
            <>
              <div
                className="chart"
                role="img"
                aria-label="Planned and completed story points per completed cycle"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={a.velocity} margin={{ left: -15, right: 10 }}>
                    <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
                    <XAxis dataKey="name" tickLine={false} axisLine={false} />
                    <YAxis tickLine={false} axisLine={false} />
                    <Tooltip />
                    <Legend iconType="circle" iconSize={7} />
                    <Bar
                      dataKey="planned"
                      name="Planned"
                      fill="#e0e3eb"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="completed"
                      name="Completed"
                      fill="#8698bd"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <details>
                <summary>View velocity data</summary>
                <table>
                  <thead>
                    <tr>
                      <th>Cycle</th>
                      <th>Planned</th>
                      <th>Completed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {a.velocity.map((v) => (
                      <tr key={v.name}>
                        <td>{v.name}</td>
                        <td>{v.planned}</td>
                        <td>{v.completed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </>
          ) : (
            <Empty
              title="A few cycles tell a story"
              text="Complete your first cycle to start learning from delivery history."
            />
          )}
        </Section>
        <Section
          title="Remaining work"
          description="The active cycle’s scope, including additions, removals and reopened work."
        >
          {a.burndown.length ? (
            <>
              <div
                className="chart"
                role="img"
                aria-label="Ideal and recorded remaining story points through the active cycle"
              >
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={a.burndown} margin={{ left: -20, right: 10 }}>
                    <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
                    <XAxis dataKey="label" minTickGap={35} tickLine={false} axisLine={false} />
                    <YAxis tickLine={false} axisLine={false} />
                    <Tooltip />
                    <Legend iconType="circle" iconSize={7} />
                    <Line
                      dataKey="ideal"
                      name="Ideal"
                      stroke="#c9cdd6"
                      strokeDasharray="5 5"
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      dataKey="remaining"
                      name="Recorded remaining"
                      stroke="#d3976b"
                      strokeWidth={2.5}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <details>
                <summary>View remaining-work data</summary>
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Ideal</th>
                      <th>Recorded</th>
                    </tr>
                  </thead>
                  <tbody>
                    {a.burndown.map((v) => (
                      <tr key={v.day}>
                        <td>{v.label}</td>
                        <td>{v.ideal}</td>
                        <td>{v.remaining ?? 'Not yet observed'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </>
          ) : (
            <Empty
              title="Start a focused cycle"
              text="An active cycle gives the team a shared view of remaining work."
            />
          )}
        </Section>
      </div>
      <Section title="The flow of work" description="Current issue counts by state.">
        <div className="status-summary">
          {statuses.map((s) => (
            <div key={s}>
              <span className={`state-dot state-${s.toLowerCase()}`} />
              <span>{statusLabels[s]}</span>
              <strong>{a.totals[s] || 0}</strong>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}
export function Capacity({ data, open }: { data: WorkspaceData; open: Open }) {
  const [teamId, setTeamId] = useState(data.teams[0]?.id || '');
  const team = data.teams.find((t) => t.id === teamId);
  const cycle = data.sprints.find((s) => s.teamId === teamId && s.status === 'ACTIVE');
  const assignments = data.issues.filter(
    (i) =>
      i.teamId === teamId && i.sprintId === cycle?.id && !['DONE', 'CANCELLED'].includes(i.status),
  );
  const members =
    team?.members.flatMap((tm) => {
      const m = data.members.find((m) => m.id === tm.membershipId);
      return m && m.role !== 'VIEWER' ? [{ ...m, capacity: tm.capacity }] : [];
    }) || [];
  return (
    <>
      <Heading
        eyebrow="MAKE THE PLAN REALISTIC"
        title="Team capacity"
        description="An estimate of available story points for the active cycle."
      >
        {['OWNER', 'ADMIN'].includes(data.actor.role) && (
          <button
            className="button primary"
            disabled={!data.teams.length}
            onClick={() => open({ kind: 'capacity', teamId })}
          >
            <Users size={15} />
            Set capacity
          </button>
        )}
      </Heading>
      <div className="view-toolbar">
        <select
          aria-label="Capacity team"
          value={teamId}
          onChange={(e) => setTeamId(e.target.value)}
        >
          {data.teams.map((t) => (
            <option value={t.id} key={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <span className="muted">{cycle?.name || 'No active cycle'}</span>
      </div>
      <section className="panel">
        <div className="capacity-table">
          <div className="capacity-header">
            <span>Team member</span>
            <span>Assigned issues</span>
            <span>Remaining points</span>
            <span>Cycle capacity</span>
            <span>Plan fit</span>
          </div>
          {members.map((m) => {
            const work = assignments.filter((i) => i.assigneeId === m.id);
            const points = work.reduce((s, i) => s + i.points, 0);
            const ratio = m.capacity ? (points / m.capacity) * 100 : points ? 100 : 0;
            return (
              <div className="capacity-row" key={m.id}>
                <div>
                  <span className="avatar">
                    {m.user.name
                      .split(' ')
                      .map((n) => n[0])
                      .join('')}
                  </span>
                  <span>
                    <strong>{m.user.name}</strong>
                    <small>{m.role.toLowerCase()}</small>
                  </span>
                </div>
                <span>{work.length}</span>
                <strong>{points}</strong>
                <span>{m.capacity} pts</span>
                <div className={points > m.capacity ? 'over-capacity' : ''}>
                  <Progress value={ratio} label={`${m.user.name} capacity allocation`} />
                  <small>
                    {points > m.capacity
                      ? 'Over planned capacity'
                      : points === 0
                        ? 'Room for focused work'
                        : `${Math.round(ratio)}% allocated`}
                  </small>
                </div>
              </div>
            );
          })}
        </div>
        {!members.length && (
          <Empty
            title="Bring the team together"
            text="Add a team and set its members’ capacity to begin planning."
          />
        )}
      </section>
      <div className="notice">
        <Users size={17} />
        <span>
          {assignments.filter((i) => !i.assigneeId).length} active-cycle issues remain unassigned.
          Estimates are planning tools, not a comparison of people.
        </span>
      </div>
    </>
  );
}
export function Inbox({
  data,
  act,
  onOpen,
}: {
  data: WorkspaceData;
  act: Act;
  onOpen: (id: string) => void;
}) {
  const [error, setError] = useState('');
  return (
    <>
      <Heading
        eyebrow="THE CONTEXT THAT NEEDS YOU"
        title="Inbox"
        description="Assignments and conversations, in one quiet place."
      />
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      <section className="panel inbox-panel">
        {data.notifications.length ? (
          data.notifications.map((n) => (
            <article className={`inbox-item ${n.read ? 'read' : ''}`} key={n.id}>
              <span className="inbox-icon">
                <InboxIcon size={18} />
              </span>
              <div>
                <strong>{n.title}</strong>
                <p>{n.text}</p>
                <time>{new Date(n.createdAt).toLocaleString()}</time>
              </div>
              <div>
                {n.issueId && (
                  <button className="button secondary small" onClick={() => onOpen(n.issueId!)}>
                    Open issue
                    <ArrowUpRight size={13} />
                  </button>
                )}
                {!n.read && (
                  <button
                    className="text-button"
                    onClick={async () => {
                      try {
                        await act({ action: 'notification.read', id: n.id });
                      } catch (e) {
                        setError(e instanceof Error ? e.message : 'Unable to update notification.');
                      }
                    }}
                  >
                    Mark read
                  </button>
                )}
              </div>
            </article>
          ))
        ) : (
          <Empty
            title="All caught up"
            text="New assignments and comments on your issues will appear here."
          />
        )}
      </section>
    </>
  );
}
