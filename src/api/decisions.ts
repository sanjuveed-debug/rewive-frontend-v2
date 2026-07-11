import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from './client';
import type { Delta, DecisionLedgerItem, DecisionStats, PendingDecision, Verdict } from './types';

// ---- Real backend response shapes (subset of fields we use) ----

interface Task {
  id: string;
  title: string;
  description: string | null;
  status: string;
  assigned_to: string | null;
  created_at: string;
  priority: string;
  source_report: string | null;
  assigned_by: string | null;
  due_date: string | null;
  accepted_at: string | null;
  completed_at: string | null;
  assigned_to_name: string | null;
  assigned_to_email: string | null;
}

interface Alert {
  id: string;
  message: string;
  severity: 'high' | 'medium' | 'low' | string;
  status: string;
  source: string;
  task_id: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
}

const NO_PRIOR_DELTA: Delta = { label: 'no prior period data', direction: 'flat' };

function truncate(text: string, max = 80): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// Heuristic only: the real backend has no category/function field on tasks or alerts,
// so we keyword-match the title/message text and default to 'finance' since this is an FP&A tool.
function inferFunction(text: string): 'finance' | 'hr' | 'procurement' {
  const t = text.toLowerCase();
  if (/\b(hire|hiring|employee|staff|payroll|headcount|recruit)\b/.test(t)) return 'hr';
  if (/\b(vendor|procurement|supplier|purchase|purchasing|sourcing)\b/.test(t)) return 'procurement';
  return 'finance';
}

function decidedTasksToItems(tasks: Task[]): DecisionLedgerItem[] {
  return tasks
    .filter((t) => t.status === 'Completed' || t.status === 'Declined')
    .map((t) => {
      const madeBy = t.assigned_to_name
        ? { type: 'human' as const, name: t.assigned_to_name, initials: initialsFromName(t.assigned_to_name), avatarBg: '#4F46E5' }
        : { type: 'agent' as const, name: 'AI Analysis' };
      const informedBy = { type: 'agent' as const, name: t.source_report ? 'AI Report' : 'Manual review' };
      const verdict: Verdict = t.status === 'Completed' ? 'worked' : 'not_worked';
      return {
        id: `task-${t.id}`,
        title: truncate(t.title),
        subtitle: t.description ?? `${t.priority} priority`,
        madeBy,
        informedBy,
        date: t.completed_at ?? t.created_at,
        verdict,
        measuredImpact: { text: '—', direction: 'flat' as const },
        _createdAt: t.created_at,
        _function: inferFunction(`${t.title} ${t.description ?? ''}`),
      } as DecisionLedgerItem & { _createdAt: string; _function: string };
    });
}

function resolvedAlertsToItems(alerts: Alert[]): DecisionLedgerItem[] {
  return alerts
    .filter((a) => a.status === 'Resolved')
    .map((a) => {
      const madeBy = a.resolved_by
        ? { type: 'human' as const, name: a.resolved_by, initials: initialsFromName(a.resolved_by), avatarBg: '#0D9488' }
        : { type: 'agent' as const, name: 'System' };
      return {
        id: `alert-${a.id}`,
        title: truncate(a.message),
        subtitle: `${a.source} · ${a.severity} severity`,
        madeBy,
        informedBy: { type: 'policy' as const, name: 'Alert threshold' },
        date: a.resolved_at ?? a.created_at,
        verdict: 'worked' as const,
        measuredImpact: { text: '—', direction: 'flat' as const },
        _createdAt: a.created_at,
        _function: inferFunction(`${a.message} ${a.source}`),
      } as DecisionLedgerItem & { _createdAt: string; _function: string };
    });
}

async function fetchDecidedItems(): Promise<(DecisionLedgerItem & { _createdAt: string; _function: string })[]> {
  const [tasksRes, alertsRes] = await Promise.all([
    apiClient.get<{ tasks: Task[] }>('/api/tasks'),
    apiClient.get<{ alerts: Alert[] }>('/api/alerts'),
  ]);
  const tasks = tasksRes.data.tasks ?? [];
  const alerts = alertsRes.data.alerts ?? [];
  const items = [...decidedTasksToItems(tasks), ...resolvedAlertsToItems(alerts)] as (DecisionLedgerItem & {
    _createdAt: string;
    _function: string;
  })[];
  return items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

function quarterBounds(now: Date): { start: Date; end: Date } {
  const q = Math.floor(now.getMonth() / 3);
  const start = new Date(now.getFullYear(), q * 3, 1);
  const end = new Date(now.getFullYear(), q * 3 + 3, 1);
  return { start, end };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function formatDuration(ms: number): string {
  const hours = ms / (1000 * 60 * 60);
  if (hours < 24) return `${Math.round(hours * 10) / 10}h`;
  const days = hours / 24;
  return `${Math.round(days * 10) / 10} days`;
}

export function useDecisionStats() {
  return useQuery({
    queryKey: ['decisions', 'stats'],
    queryFn: async (): Promise<DecisionStats> => {
      const items = await fetchDecidedItems();
      const now = new Date();
      const { start, end } = quarterBounds(now);

      const trackedQtd = items.filter((i) => {
        const d = new Date(i._createdAt);
        return d >= start && d < end;
      }).length;

      const worked = items.filter((i) => i.verdict === 'worked').length;
      const notWorked = items.filter((i) => i.verdict === 'not_worked').length;
      const decidedTotal = worked + notWorked;
      const winRate = decidedTotal > 0 ? `${Math.round((worked / decidedTotal) * 100)}%` : '—';

      const timeToDecisionMs = items
        .map((i) => new Date(i.date).getTime() - new Date(i._createdAt).getTime())
        .filter((ms) => Number.isFinite(ms) && ms >= 0);
      const medianTimeToDecision = timeToDecisionMs.length > 0 ? formatDuration(median(timeToDecisionMs)) : '—';

      return {
        trackedQtd: { value: trackedQtd, delta: NO_PRIOR_DELTA },
        winRate: { value: winRate, delta: NO_PRIOR_DELTA },
        medianTimeToDecision: { value: medianTimeToDecision, delta: NO_PRIOR_DELTA },
        measuredImpactQtd: { value: '—', delta: NO_PRIOR_DELTA },
      };
    },
  });
}

export interface DecisionLedgerFilters {
  function?: 'all' | 'finance' | 'hr' | 'procurement';
  verdict?: 'all' | 'worked' | 'not_worked';
}

export function useDecisionLedger(filters: DecisionLedgerFilters = {}) {
  return useQuery({
    queryKey: ['decisions', 'ledger', filters],
    queryFn: async (): Promise<DecisionLedgerItem[]> => {
      const items = await fetchDecidedItems();
      return items
        .filter((i) => (filters.verdict && filters.verdict !== 'all' ? i.verdict === filters.verdict : true))
        .filter((i) => (filters.function && filters.function !== 'all' ? i._function === filters.function : true))
        .map(({ _createdAt, _function, ...rest }) => rest);
    },
  });
}

export function useApproveDecision() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (decisionId: string) =>
      (await apiClient.put(`/api/alerts/${decisionId}/status`, { status: 'Resolved' })).data,
    onSuccess: (_data, decisionId) => {
      queryClient.setQueryData<PendingDecision[]>(['decisions', 'pending'], (prev) =>
        prev ? prev.filter((d) => d.id !== decisionId) : prev
      );
      queryClient.invalidateQueries({ queryKey: ['dashboard', 'summary'] });
      queryClient.invalidateQueries({ queryKey: ['decisions'] });
    },
  });
}
