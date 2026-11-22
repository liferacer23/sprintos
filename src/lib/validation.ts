import { z } from 'zod';
export const statuses = [
  'BACKLOG',
  'TODO',
  'IN_PROGRESS',
  'IN_REVIEW',
  'DONE',
  'CANCELLED',
] as const;
export const statusLabels: Record<(typeof statuses)[number], string> = {
  BACKLOG: 'Backlog',
  TODO: 'Todo',
  IN_PROGRESS: 'In progress',
  IN_REVIEW: 'In review',
  DONE: 'Done',
  CANCELLED: 'Cancelled',
};
export const priorities = ['No priority', 'Urgent', 'High', 'Medium', 'Low'] as const;
export const id = z.string().min(1).max(100);
export const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date.')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !isNaN(+d) && d.toISOString().slice(0, 10) === s;
  }, 'Use a real calendar date.');
export const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a six-digit hex color.');
export const issueFields = z.object({
  teamId: id,
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(20000).default(''),
  status: z.enum(statuses).default('BACKLOG'),
  priority: z.number().int().min(0).max(4).default(3),
  points: z.number().int().min(0).max(100).default(0),
  assigneeId: id.nullable().default(null),
  projectId: id.nullable().default(null),
  sprintId: id.nullable().default(null),
  milestoneId: id.nullable().default(null),
  parentId: id.nullable().default(null),
  labels: z.array(z.string().min(1).max(30)).max(12).default([]),
  dueDate: date.nullable().default(null),
});
export const actionSchema = z.discriminatedUnion('action', [
  issueFields.extend({ action: z.literal('issue.create') }),
  issueFields
    .omit({ teamId: true, parentId: true })
    .extend({ action: z.literal('issue.update'), id, version: z.number().int().min(0) }),
  z.object({
    action: z.literal('issue.move'),
    id,
    version: z.number().int().min(0),
    status: z.enum(statuses),
  }),
  z.object({ action: z.literal('issue.delete'), id }),
  z.object({
    action: z.literal('comment.create'),
    issueId: id,
    body: z.string().trim().min(1).max(8000),
  }),
  z.object({
    action: z.literal('team.create'),
    name: z.string().trim().min(1).max(60),
    key: z.string().regex(/^[A-Z]{2,6}$/, 'Use 2–6 uppercase letters.'),
  }),
  z.object({
    action: z.literal('team.member'),
    teamId: id,
    memberId: id,
    capacity: z.number().int().min(0).max(200),
  }),
  z.object({
    action: z.literal('project.create'),
    teamId: id,
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().max(2000).default(''),
    startDate: date,
    targetDate: date,
    color,
  }),
  z.object({
    action: z.literal('project.update'),
    id,
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().max(2000),
    status: z.enum(['PLANNED', 'ACTIVE', 'PAUSED', 'COMPLETED']),
    startDate: date,
    targetDate: date,
    color,
  }),
  z.object({
    action: z.literal('milestone.create'),
    projectId: id,
    name: z.string().trim().min(1).max(100),
    dueDate: date,
  }),
  z.object({
    action: z.literal('sprint.create'),
    teamId: id,
    name: z.string().trim().min(1).max(100),
    goal: z.string().trim().max(2000),
    startDate: date,
    endDate: date,
  }),
  z.object({ action: z.literal('sprint.start'), id }),
  z.object({ action: z.literal('sprint.complete'), id }),
  z.object({ action: z.literal('label.create'), name: z.string().trim().min(1).max(30), color }),
  z.object({ action: z.literal('notification.read'), id }),
  z.object({ action: z.literal('workspace.update'), name: z.string().trim().min(1).max(80) }),
  z.object({ action: z.literal('workspace.create'), name: z.string().trim().min(1).max(80) }),
  z.object({ action: z.literal('workspace.switch'), id }),
  z.object({
    action: z.literal('invitation.create'),
    email: z
      .email()
      .max(200)
      .transform((s) => s.toLowerCase()),
    role: z.enum(['ADMIN', 'MEMBER', 'VIEWER']),
  }),
  z.object({ action: z.literal('invitation.accept'), token: z.string().regex(/^[a-f0-9]{64}$/) }),
  z.object({ action: z.literal('member.role'), id, role: z.enum(['ADMIN', 'MEMBER', 'VIEWER']) }),
  z.object({
    action: z.literal('github.repository'),
    repository: z
      .string()
      .regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/)
      .max(200),
  }),
  z.object({ action: z.literal('demo.reset') }),
]);
export type Action = z.infer<typeof actionSchema>;
