export interface FlowSnapshot {
  status: string;
  points: number;
  sprintId: string | null;
}
export interface FlowEvent {
  at: Date;
  before: FlowSnapshot | null;
  after: FlowSnapshot | null;
}
export function remaining(snapshot: FlowSnapshot | null, sprintId: string) {
  return snapshot?.sprintId === sprintId && !['DONE', 'CANCELLED'].includes(snapshot.status)
    ? snapshot.points
    : 0;
}
export function burndown(
  sprint: {
    id: string;
    startedAt: Date | null;
    startDate: Date;
    endDate: Date;
    initialRemaining: number;
  },
  events: FlowEvent[],
  now = new Date(),
) {
  const start = sprint.startedAt || sprint.startDate;
  const startDay = new Date(start.toISOString().slice(0, 10) + 'T00:00:00Z');
  const days = Math.max(1, Math.ceil((+sprint.endDate - +startDay) / 86400000));
  const capped = Math.min(days, 90);
  return Array.from({ length: capped + 1 }, (_, i) => {
    const at = new Date(+startDay + i * 86400000);
    const end = new Date(+at + 86400000);
    const observed = events
      .filter((e) => e.at >= start && e.at < end)
      .reduce(
        (sum, e) => sum + remaining(e.after, sprint.id) - remaining(e.before, sprint.id),
        sprint.initialRemaining,
      );
    return {
      day: i,
      label: at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
      ideal: Math.max(0, Math.round(sprint.initialRemaining * (1 - i / days) * 10) / 10),
      remaining: at > now ? null : Math.max(0, observed),
    };
  });
}
export function cycleTime(issues: { startedAt: Date | null; completedAt: Date | null }[]) {
  const hours = issues
    .flatMap((i) =>
      i.startedAt && i.completedAt && i.completedAt >= i.startedAt
        ? [(+i.completedAt - +i.startedAt) / 3600000]
        : [],
    )
    .sort((a, b) => a - b);
  if (!hours.length) return { count: 0, median: null, average: null };
  const middle = Math.floor(hours.length / 2);
  return {
    count: hours.length,
    median:
      Math.round(
        (hours.length % 2 ? hours[middle] : (hours[middle - 1] + hours[middle]) / 2) * 10,
      ) / 10,
    average: Math.round((hours.reduce((a, b) => a + b, 0) / hours.length) * 10) / 10,
  };
}
export function validTransition(current: string, next: string) {
  if (current === 'CANCELLED' && next === 'DONE') return false;
  return true;
}
