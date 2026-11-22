'use client';
import { useState } from 'react';
import { ArrowRight, Copy, Check } from 'lucide-react';
import { actionSchema } from '@/lib/validation';
import type { WorkspaceData, Result } from '@/lib/service';
import { Modal } from './ui';
export interface EntityConfig {
  kind:
    | 'team'
    | 'project'
    | 'cycle'
    | 'milestone'
    | 'label'
    | 'invite'
    | 'capacity'
    | 'workspace'
    | 'new-workspace'
    | 'repository'
    | 'role';
  id?: string;
  teamId?: string;
  projectId?: string;
}
export type Act = (input: ReturnType<typeof actionSchema.parse>) => Promise<Result>;
interface Field {
  name: string;
  label: string;
  value?: string;
  type?: string;
  options?: { value: string; label: string }[];
  required?: boolean;
  min?: string;
  max?: string;
  maxLength?: number;
}
export function EntityDialog({
  config,
  data,
  act,
  onClose,
}: {
  config: EntityConfig;
  data: WorkspaceData;
  act: Act;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [invite, setInvite] = useState(''),
    [copied, setCopied] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const later = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  const teamOptions = data.teams.map((t) => ({ value: t.id, label: t.name }));
  const projectOptions = data.projects.map((p) => ({ value: p.id, label: p.name }));
  let title = '',
    action = '',
    description = '';
  let fields: Field[] = [];
  const project = data.projects.find((p) => p.id === config.id);
  switch (config.kind) {
    case 'team':
      title = 'A team with a shared direction';
      action = 'team.create';
      description = 'Teams own their issue sequence, projects, cycle and capacity.';
      fields = [
        { name: 'name', label: 'Team name', maxLength: 60 },
        { name: 'key', label: 'Issue key prefix', maxLength: 6 },
      ];
      break;
    case 'project':
      title = project ? 'Project settings' : 'Start a project';
      action = project ? 'project.update' : 'project.create';
      description = 'Keep the outcome clear. Link the work as you go.';
      fields = [
        ...(!project
          ? [
              {
                name: 'teamId',
                label: 'Team',
                value: config.teamId || data.teams[0]?.id,
                options: teamOptions,
              },
            ]
          : []),
        { name: 'name', label: 'Project name', value: project?.name, maxLength: 100 },
        {
          name: 'description',
          label: 'Description',
          type: 'textarea',
          value: project?.description || '',
          maxLength: 2000,
          required: false,
        },
        ...(project
          ? [
              {
                name: 'status',
                label: 'Project status',
                value: project.status,
                options: ['PLANNED', 'ACTIVE', 'PAUSED', 'COMPLETED'].map((v) => ({
                  value: v,
                  label: v.toLowerCase(),
                })),
              },
            ]
          : []),
        {
          name: 'startDate',
          label: 'Start date',
          type: 'date',
          value: project?.startDate || today,
        },
        {
          name: 'targetDate',
          label: 'Target date',
          type: 'date',
          value: project?.targetDate || later,
        },
        {
          name: 'color',
          label: 'Project color',
          type: 'color',
          value: project?.color || '#6f82c7',
        },
      ];
      break;
    case 'cycle':
      title = 'Plan the next cycle';
      action = 'sprint.create';
      description = 'A focused sprint, a shared goal, and a realistic amount of work.';
      fields = [
        {
          name: 'teamId',
          label: 'Team',
          value: config.teamId || data.teams[0]?.id,
          options: teamOptions,
        },
        { name: 'name', label: 'Cycle name', maxLength: 100 },
        { name: 'goal', label: 'Cycle goal', type: 'textarea', required: false, maxLength: 2000 },
        { name: 'startDate', label: 'Start date', type: 'date', value: today },
        { name: 'endDate', label: 'End date', type: 'date', value: later },
      ];
      break;
    case 'milestone':
      title = 'A meaningful checkpoint';
      action = 'milestone.create';
      description = 'Milestones connect a date to an outcome inside a project.';
      fields = [
        {
          name: 'projectId',
          label: 'Project',
          value: config.projectId || data.projects[0]?.id,
          options: projectOptions,
        },
        { name: 'name', label: 'Milestone name', maxLength: 100 },
        { name: 'dueDate', label: 'Due date', type: 'date', value: later },
      ];
      break;
    case 'label':
      title = 'A useful little label';
      action = 'label.create';
      description = 'Labels belong to this workspace and can be applied to its issues.';
      fields = [
        { name: 'name', label: 'Label name', maxLength: 30 },
        { name: 'color', label: 'Label color', type: 'color', value: '#6f82c7' },
      ];
      break;
    case 'invite':
      title = 'Good work is a team effort';
      action = 'invitation.create';
      description =
        'Create a seven-day invitation bound to the recipient’s email. No email is sent; share the resulting link yourself.';
      fields = [
        { name: 'email', label: 'Recipient email', type: 'email', maxLength: 200 },
        {
          name: 'role',
          label: 'Workspace role',
          value: 'MEMBER',
          options: (data.actor.role === 'OWNER'
            ? ['MEMBER', 'VIEWER', 'ADMIN']
            : ['MEMBER', 'VIEWER']
          ).map((v) => ({ value: v, label: v.toLowerCase() })),
        },
      ];
      break;
    case 'capacity':
      title = 'Set a realistic capacity';
      action = 'team.member';
      description =
        'Capacity is an estimate of story points available in a cycle, rather than a measure of individual performance.';
      fields = [
        {
          name: 'teamId',
          label: 'Team',
          value: config.teamId || data.teams[0]?.id,
          options: teamOptions,
        },
        {
          name: 'memberId',
          label: 'Workspace member',
          value: config.id || data.members[0]?.id,
          options: data.members
            .filter((m) => m.role !== 'VIEWER')
            .map((m) => ({ value: m.id, label: m.user.name })),
        },
        {
          name: 'capacity',
          label: 'Points per cycle',
          type: 'number',
          value: '20',
          min: '0',
          max: '200',
        },
      ];
      break;
    case 'workspace':
      title = 'Workspace preferences';
      action = 'workspace.update';
      fields = [
        { name: 'name', label: 'Workspace name', value: data.workspace.name, maxLength: 80 },
      ];
      break;
    case 'new-workspace':
      title = 'Room for your next team';
      action = 'workspace.create';
      description = 'A separate workspace has its own members, projects, issues and permissions.';
      fields = [{ name: 'name', label: 'Workspace name', maxLength: 80 }];
      break;
    case 'repository':
      title = 'Connect the work to the code';
      action = 'github.repository';
      description =
        'Use owner/repository. Read access is verified with the connected GitHub account before saving.';
      fields = [
        {
          name: 'repository',
          label: 'Repository',
          value: data.github?.repository || '',
          maxLength: 200,
        },
      ];
      break;
    case 'role':
      title = 'Workspace access';
      action = 'member.role';
      description =
        'Owners control workspace access. Active issues must be reassigned before a member becomes read-only.';
      fields = [
        {
          name: 'role',
          label: 'Workspace role',
          value: data.members.find((m) => m.id === config.id)?.role || 'MEMBER',
          options: ['ADMIN', 'MEMBER', 'VIEWER'].map((v) => ({ value: v, label: v.toLowerCase() })),
        },
      ];
      break;
  }
  return (
    <Modal title={title} onClose={() => !busy && onClose()}>
      {description && <p className="modal-intro">{description}</p>}
      {invite ? (
        <div className="invite-result">
          <div className="success-note">
            <Check size={18} />
            Your invitation link is ready.
          </div>
          <label>
            Invitation link
            <input readOnly value={invite} onFocus={(e) => e.currentTarget.select()} />
          </label>
          <p>
            Only the signed-in recipient matching the email can accept this link. It expires in
            seven days.
          </p>
          <div className="form-actions">
            <button className="button secondary" onClick={onClose}>
              Done
            </button>
            <button
              className="button primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(invite);
                  setCopied(true);
                } catch {
                  setError('Clipboard is unavailable. Select and copy the link above.');
                }
              }}
            >
              <Copy size={15} />
              {copied ? 'Copied' : 'Copy link'}
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            try {
              const values = Object.fromEntries(new FormData(e.currentTarget));
              const payload = {
                ...values,
                action,
                ...(config.id && ['project', 'role'].includes(config.kind)
                  ? { id: config.id }
                  : {}),
                ...(config.kind === 'capacity' ? { capacity: Number(values.capacity) } : {}),
              };
              const validated = actionSchema.safeParse(payload);
              if (!validated.success)
                throw new Error(validated.error.issues[0]?.message || 'Review your inputs.');
              const result = await act(validated.data);
              if (result.inviteToken) setInvite(`${location.origin}/invite/${result.inviteToken}`);
              else onClose();
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Unable to save changes.');
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="form-grid">
            {fields.map((f) => (
              <label key={f.name} className={f.type === 'textarea' ? 'full-width' : ''}>
                {f.label}
                {f.options ? (
                  <select
                    name={f.name}
                    aria-label={f.label}
                    defaultValue={f.value}
                    required={f.required !== false}
                  >
                    {!f.options.length && (
                      <option value="">
                        Create a {f.name === 'projectId' ? 'project' : 'team'} first
                      </option>
                    )}
                    {f.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : f.type === 'textarea' ? (
                  <textarea
                    name={f.name}
                    aria-label={f.label}
                    defaultValue={f.value}
                    required={f.required !== false}
                    maxLength={f.maxLength}
                    rows={3}
                  />
                ) : (
                  <input
                    name={f.name}
                    aria-label={f.label}
                    type={f.type || 'text'}
                    defaultValue={f.value}
                    required={f.required !== false}
                    maxLength={f.maxLength || 100}
                    min={f.min}
                    max={f.max}
                    autoComplete="off"
                  />
                )}
              </label>
            ))}
          </div>
          <div className="form-actions">
            <button className="button secondary" type="button" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button className="button primary" disabled={busy}>
              {busy
                ? 'Saving…'
                : config.kind === 'invite'
                  ? 'Create invitation link'
                  : 'Save changes'}
              <ArrowRight size={14} />
            </button>
          </div>
        </form>
      )}
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
    </Modal>
  );
}
