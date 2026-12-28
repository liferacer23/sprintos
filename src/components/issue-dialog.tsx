'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Paperclip,
  Plus,
  MessageSquare,
  Trash2,
  ArrowUpRight,
  GitPullRequest,
  Check,
  CornerDownRight,
} from 'lucide-react';
import { actionSchema, statuses, statusLabels, priorities, type Action } from '@/lib/validation';
import type { WorkspaceData, IssueDetails, IssueRow } from '@/lib/service';
import { request } from './auth';
import { Modal } from './ui';
import type { Act } from './forms';
interface Draft {
  teamId: string;
  title: string;
  description: string;
  status: (typeof statuses)[number];
  priority: number;
  points: number;
  assigneeId: string | null;
  projectId: string | null;
  sprintId: string | null;
  milestoneId: string | null;
  parentId: string | null;
  labels: string[];
  dueDate: string | null;
}
const emptyDraft = (
  data: WorkspaceData,
  teamId?: string,
  status: (typeof statuses)[number] = 'TODO',
): Draft => ({
  teamId: teamId || data.teams[0]?.id || '',
  title: '',
  description: '',
  status,
  priority: 3,
  points: 0,
  assigneeId: null,
  projectId: null,
  sprintId: null,
  milestoneId: null,
  parentId: null,
  labels: [],
  dueDate: null,
});
export function IssueDialog({
  id,
  data,
  act,
  onClose,
  onOpen,
  initialTeam,
  initialStatus,
}: {
  id?: string;
  data: WorkspaceData;
  act: Act;
  onClose: () => void;
  onOpen: (id: string) => void;
  initialTeam?: string;
  initialStatus?: (typeof statuses)[number];
}) {
  const [details, setDetails] = useState<IssueDetails | null>(null),
    [draft, setDraft] = useState<Draft>(() => emptyDraft(data, initialTeam, initialStatus)),
    [loading, setLoading] = useState(!!id),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [comment, setComment] = useState(''),
    [subtask, setSubtask] = useState(''),
    [deleting, setDeleting] = useState(false),
    [deleteAttachment, setDeleteAttachment] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const editor = data.actor.role !== 'VIEWER';
  const load = useCallback(
    async (reset = false) => {
      if (!id) return;
      try {
        const result = await request<IssueDetails>(`/api/issues/${id}`);
        setDetails(result);
        if (reset) {
          const r = result.issue;
          setDraft({
            teamId: r.teamId,
            title: r.title,
            description: r.description,
            status: r.status,
            priority: r.priority,
            points: r.points,
            assigneeId: r.assigneeId,
            projectId: r.projectId,
            sprintId: r.sprintId,
            milestoneId: r.milestoneId,
            parentId: r.parentId,
            labels: r.labels,
            dueDate: r.dueDate,
          });
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Unable to load issue.');
      } finally {
        setLoading(false);
      }
    },
    [id],
  );
  useEffect(() => {
    void load(true);
  }, [load]);
  const change = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((prev) => ({ ...prev, [key]: value }));
  const assigned =
    data.teams.find((t) => t.id === draft.teamId)?.members.map((m) => m.membershipId) || [];
  const projects = data.projects.filter((p) => p.teamId === draft.teamId);
  const cycles = data.sprints.filter(
    (s) => s.teamId === draft.teamId && (s.status !== 'COMPLETED' || s.id === draft.sprintId),
  );
  async function perform(action: Action) {
    setBusy(true);
    setError('');
    try {
      await act(action);
      await load(false);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The action could not be completed.');
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      wide
      title={details ? `${details.issue.key} · Issue details` : 'Create an issue'}
      onClose={() => !busy && onClose()}
    >
      {loading ? (
        <div className="skeleton tall" role="status" aria-label="Loading issue" />
      ) : (
        <>
          <div className="issue-dialog-meta">
            <span className={`status-chip status-${draft.status.toLowerCase()}`}>
              {statusLabels[draft.status]}
            </span>
            {details && (
              <span>Created {new Date(details.issue.createdAt).toLocaleDateString()}</span>
            )}
            {!editor && <span className="pill">Read-only access</span>}
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError('');
              try {
                const payload = id
                  ? { ...draft, action: 'issue.update', id, version: details?.issue.version }
                  : { ...draft, action: 'issue.create' };
                const parsed = actionSchema.safeParse(payload);
                if (!parsed.success)
                  throw new Error(parsed.error.issues[0]?.message || 'Review the issue fields.');
                await act(parsed.data);
                onClose();
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Could not save issue.');
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="issue-title-label">
              <span className="sr-only">Issue title</span>
              <input
                aria-label="Issue title"
                required
                maxLength={200}
                placeholder="What needs to happen?"
                value={draft.title}
                disabled={!editor}
                onChange={(e) => change('title', e.target.value)}
              />
            </label>
            <label className="description-label">
              <span>Description</span>
              <textarea
                aria-label="Issue description"
                rows={5}
                maxLength={20000}
                placeholder="A little context goes a long way…"
                value={draft.description}
                disabled={!editor}
                onChange={(e) => change('description', e.target.value)}
              />
            </label>
            <div className="issue-properties">
              <label>
                Team
                <select
                  aria-label="Team"
                  value={draft.teamId}
                  disabled={!!id || !editor}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      teamId: e.target.value,
                      projectId: null,
                      sprintId: null,
                      milestoneId: null,
                      assigneeId: null,
                    }))
                  }
                >
                  {!data.teams.length && <option value="">Create a team first</option>}
                  {data.teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Status
                <select
                  aria-label="Issue status"
                  value={draft.status}
                  disabled={!editor}
                  onChange={(e) => change('status', e.target.value as Draft['status'])}
                >
                  {statuses.map((s) => (
                    <option value={s} key={s}>
                      {statusLabels[s]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Priority
                <select
                  aria-label="Issue priority"
                  value={draft.priority}
                  disabled={!editor}
                  onChange={(e) => change('priority', Number(e.target.value))}
                >
                  {priorities.map((p, i) => (
                    <option value={i} key={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Estimate
                <select
                  aria-label="Story points"
                  value={draft.points}
                  disabled={!editor}
                  onChange={(e) => change('points', Number(e.target.value))}
                >
                  {[
                    0,
                    1,
                    2,
                    3,
                    5,
                    8,
                    13,
                    21,
                    ...(![0, 1, 2, 3, 5, 8, 13, 21].includes(draft.points) ? [draft.points] : []),
                  ].map((v) => (
                    <option value={v} key={v}>
                      {v === 0 ? 'No estimate' : `${v} points`}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Assignee
                <select
                  aria-label="Issue assignee"
                  value={draft.assigneeId || ''}
                  disabled={!editor}
                  onChange={(e) => change('assigneeId', e.target.value || null)}
                >
                  <option value="">Unassigned</option>
                  {data.members
                    .filter((m) => assigned.includes(m.id) && m.role !== 'VIEWER')
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.user.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Project
                <select
                  aria-label="Issue project"
                  value={draft.projectId || ''}
                  disabled={!editor}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      projectId: e.target.value || null,
                      milestoneId: null,
                    }))
                  }
                >
                  <option value="">No project</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Cycle
                <select
                  aria-label="Issue cycle"
                  value={draft.sprintId || ''}
                  disabled={!editor}
                  onChange={(e) => change('sprintId', e.target.value || null)}
                >
                  <option value="">No cycle</option>
                  {cycles.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.status === 'COMPLETED' ? ' · completed' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Milestone
                <select
                  aria-label="Issue milestone"
                  value={draft.milestoneId || ''}
                  disabled={!editor}
                  onChange={(e) => change('milestoneId', e.target.value || null)}
                >
                  <option value="">No milestone</option>
                  {data.milestones
                    .filter((m) => m.projectId === draft.projectId)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Due date
                <input
                  aria-label="Issue due date"
                  type="date"
                  value={draft.dueDate || ''}
                  disabled={!editor}
                  onChange={(e) => change('dueDate', e.target.value || null)}
                />
              </label>
            </div>
            <div className="issue-labels">
              <span>Labels</span>
              <div>
                {data.labels.map((l) => (
                  <button
                    type="button"
                    key={l.id}
                    className="label-chip"
                    aria-pressed={draft.labels.includes(l.name)}
                    disabled={!editor}
                    style={{ '--label-color': l.color } as React.CSSProperties}
                    onClick={() =>
                      change(
                        'labels',
                        draft.labels.includes(l.name)
                          ? draft.labels.filter((v) => v !== l.name)
                          : [...draft.labels, l.name],
                      )
                    }
                  >
                    <i />
                    {l.name}
                    {draft.labels.includes(l.name) && <Check size={11} />}
                  </button>
                ))}
                {!data.labels.length && <small>No workspace labels yet.</small>}
              </div>
            </div>
            {details &&
              data.sprints.find((s) => s.id === draft.sprintId)?.status === 'COMPLETED' && (
                <div className="notice">
                  Completed cycles retain their historical record. Choose “No cycle” before editing
                  an issue from a completed cycle.
                </div>
              )}
            {error && (
              <div className="notice error" role="alert">
                {error}
                <button type="button" className="text-button" onClick={() => void load(true)}>
                  Reload latest
                </button>
              </div>
            )}
            <div className="form-actions">
              <button className="button secondary" type="button" disabled={busy} onClick={onClose}>
                {editor ? 'Cancel' : 'Close'}
              </button>
              {editor && (
                <button className="button primary" disabled={busy || !data.teams.length}>
                  {busy ? 'Saving…' : id ? 'Save issue' : 'Create issue'}
                  <ArrowUpRight size={14} />
                </button>
              )}
            </div>
          </form>
          {details && (
            <div className="issue-detail-sections">
              <section>
                <div className="section-heading">
                  <h3>
                    Subtasks <span className="count">{details.subtasks.length}</span>
                  </h3>
                </div>
                {details.subtasks.map((s) => (
                  <button className="subtask-row" key={s.id} onClick={() => onOpen(s.id)}>
                    <CornerDownRight size={15} />
                    <span className={`state-dot state-${s.status.toLowerCase()}`} />
                    <code>{s.key}</code>
                    <span>{s.title}</span>
                    <ArrowUpRight size={13} />
                  </button>
                ))}
                {editor && !details.issue.parentId && (
                  <form
                    className="inline-form"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!subtask.trim()) return;
                      const saved = await perform(
                        actionSchema.parse({
                          ...emptyDraft(data, details.issue.teamId, 'TODO'),
                          action: 'issue.create',
                          title: subtask,
                          parentId: id,
                          projectId: details.issue.projectId,
                          sprintId:
                            data.sprints.find((s) => s.id === details.issue.sprintId)?.status !==
                            'COMPLETED'
                              ? details.issue.sprintId
                              : null,
                        }),
                      );
                      if (saved) setSubtask('');
                    }}
                  >
                    <input
                      aria-label="Subtask title"
                      placeholder="Break the work into a smaller step…"
                      maxLength={200}
                      required
                      value={subtask}
                      onChange={(e) => setSubtask(e.target.value)}
                    />
                    <button className="button secondary small" disabled={busy}>
                      <Plus size={14} />
                      Add subtask
                    </button>
                  </form>
                )}
              </section>
              <section>
                <div className="section-heading">
                  <h3>Attachments</h3>
                  {editor && (
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() => input.current?.click()}
                    >
                      <Paperclip size={14} />
                      Add attachment
                    </button>
                  )}
                </div>
                <input
                  ref={input}
                  type="file"
                  disabled={!editor || busy}
                  className="sr-only"
                  aria-label="Issue attachment"
                  accept=".txt,.pdf,.png,.jpg,.jpeg"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setBusy(true);
                    setError('');
                    try {
                      const fd = new FormData();
                      fd.set('issueId', id!);
                      fd.set('file', file);
                      const response = await fetch('/api/attachments', {
                        method: 'POST',
                        body: fd,
                      });
                      const result = await response.json();
                      if (!response.ok) throw new Error(result.error);
                      await load(false);
                    } catch (e) {
                      setError(e instanceof Error ? e.message : 'Attachment could not be saved.');
                    } finally {
                      setBusy(false);
                      if (input.current) input.current.value = '';
                    }
                  }}
                />
                {details.attachments.map((a) => (
                  <div className="attachment-row" key={a.id}>
                    <Paperclip size={15} />
                    <a href={`/api/attachments/${a.id}`} download={a.name}>
                      {a.name}
                      <small>
                        {Math.ceil(a.size / 1024)} KB · {a.contentType}
                      </small>
                    </a>
                    {editor &&
                      (deleteAttachment === a.id ? (
                        <>
                          <button className="text-button" onClick={() => setDeleteAttachment('')}>
                            Keep
                          </button>
                          <button
                            className="text-button negative"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await request(`/api/attachments/${a.id}`, { method: 'DELETE' });
                                setDeleteAttachment('');
                                await load(false);
                              } catch (e) {
                                setError(
                                  e instanceof Error ? e.message : 'Could not remove attachment.',
                                );
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            Remove permanently
                          </button>
                        </>
                      ) : (
                        <button
                          className="icon-button"
                          aria-label={`Remove attachment ${a.name}`}
                          onClick={() => setDeleteAttachment(a.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      ))}
                  </div>
                ))}
                {!details.attachments.length && (
                  <p className="muted small-text">
                    Keep the context close. Text, PDF, PNG and JPEG files up to 2 MB.
                  </p>
                )}
              </section>
              {details.pullRequests.length > 0 && (
                <section>
                  <h3>Linked pull requests</h3>
                  {details.pullRequests.map((pr) => (
                    <div className="pull-request" key={pr.id}>
                      <GitPullRequest size={16} />
                      <div>
                        <strong>
                          #{pr.number} {pr.title}
                        </strong>
                        <small>
                          {pr.repository} · {pr.state.toLowerCase()} ·{' '}
                          {pr.source === 'DEMO' ? 'Synthetic demo example' : 'GitHub webhook'}
                        </small>
                      </div>
                      {pr.url && (
                        <a
                          href={pr.url}
                          target="_blank"
                          rel="noreferrer"
                          aria-label="Open pull request"
                        >
                          <ArrowUpRight size={15} />
                        </a>
                      )}
                    </div>
                  ))}
                </section>
              )}
              <section>
                <div className="section-heading">
                  <h3>
                    Conversation <span className="count">{details.comments.length}</span>
                  </h3>
                  <MessageSquare size={15} />
                </div>
                {details.comments.map((c) => (
                  <article className="comment" key={c.id}>
                    <span className="avatar small">{c.author?.user.name[0] || 'M'}</span>
                    <div>
                      <div>
                        <strong>{c.author?.user.name || 'Former member'}</strong>
                        <time>{new Date(c.createdAt).toLocaleString()}</time>
                      </div>
                      <p>{c.body}</p>
                    </div>
                  </article>
                ))}
                {editor && (
                  <form
                    className="comment-form"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (await perform({ action: 'comment.create', issueId: id!, body: comment }))
                        setComment('');
                    }}
                  >
                    <label className="sr-only" htmlFor="new-comment">
                      Write a comment
                    </label>
                    <textarea
                      id="new-comment"
                      aria-label="Write a comment"
                      placeholder="Add context, ask a question, move things forward…"
                      maxLength={8000}
                      required
                      value={comment}
                      rows={3}
                      onChange={(e) => setComment(e.target.value)}
                    />
                    <button className="button secondary small" disabled={busy || !comment.trim()}>
                      Post comment
                      <ArrowUpRight size={13} />
                    </button>
                  </form>
                )}
              </section>
              <section>
                <h3>Activity</h3>
                <div className="issue-events">
                  {details.events.map((e) => (
                    <div key={e.id}>
                      <span className="activity-dot" />
                      <p>
                        <strong>{e.actor?.user.name || 'System'}</strong> {e.detail}
                      </p>
                      <time>{new Date(e.createdAt).toLocaleDateString()}</time>
                    </div>
                  ))}
                </div>
              </section>
              {editor && (
                <div className="delete-issue-area">
                  <button className="text-button negative" onClick={() => setDeleting(true)}>
                    <Trash2 size={14} />
                    Delete issue
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
      {deleting && details && (
        <Modal title="Delete this issue?" onClose={() => !busy && setDeleting(false)}>
          <p className="modal-intro">
            Delete {details.issue.key}, all of its subtasks, comments and attachments. This cannot
            be undone.
          </p>
          <div className="form-actions">
            <button className="button secondary" disabled={busy} onClick={() => setDeleting(false)}>
              Keep issue
            </button>
            <button
              className="button danger"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await act({ action: 'issue.delete', id: details.issue.id });
                  onClose();
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Could not delete the issue.');
                  setDeleting(false);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Delete permanently
            </button>
          </div>
        </Modal>
      )}
    </Modal>
  );
}
export function IssueCard({
  issue,
  onOpen,
  draggable = false,
  onDrag,
}: {
  issue: IssueRow;
  onOpen: (id: string) => void;
  draggable?: boolean;
  onDrag?: (id: string) => void;
}) {
  return (
    <article
      className="issue-card"
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', issue.id);
        e.dataTransfer.effectAllowed = 'move';
        onDrag?.(issue.id);
      }}
      data-issue-id={issue.id}
    >
      <button
        className="issue-card-link"
        onClick={() => onOpen(issue.id)}
        aria-label={`Open ${issue.key}: ${issue.title}`}
      >
        <div className="issue-card-top">
          <code>{issue.key}</code>
          <span
            className={`priority-indicator priority-${issue.priority}`}
            aria-label={priorities[issue.priority]}
          >
            ▂▅▇
          </span>
        </div>
        <h3>{issue.title}</h3>
        <div className="issue-card-labels">
          {issue.labels.map((l) => (
            <span key={l}>{l}</span>
          ))}
        </div>
        <div className="issue-card-bottom">
          <div>
            {issue.project && (
              <span className="project-dot" style={{ background: issue.project.color }} />
            )}
            <small>{issue.project?.name || 'No project'}</small>
          </div>
          <span className="points-badge">{issue.points || '—'}</span>
          {issue.assignee ? (
            <span className="avatar tiny" title={issue.assignee.user.name}>
              {issue.assignee.user.name
                .split(' ')
                .map((w) => w[0])
                .join('')}
            </span>
          ) : (
            <span className="unassigned-avatar">○</span>
          )}
        </div>
      </button>
    </article>
  );
}
