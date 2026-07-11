import { useQuery } from '@tanstack/react-query';
import { apiClient } from './client';
import { getCurrentUser } from './auth';
import type { DashboardSummary, PendingDecision, PulseItem, LiveRunSummary, TopPerformer, Delta } from './types';

// ---- Real backend response shapes (subset of fields we use) ----

interface KpiBlock {
  actual: number;
  budget: number;
  variance_pct: number;
}

interface KpisResponse {
  year: number;
  revenue: KpiBlock;
  gross_profit: KpiBlock;
  ebitda: KpiBlock;
  net_profit: KpiBlock;
}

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

interface Agent {
  id: string;
  name: string;
  focus_area: string;
  category: string;
  max_turns: number;
  model: string;
  is_active: boolean;
  tool_names: string[];
}

interface ReportItem {
  id: string;
  title: string;
  status: string;
  created_by: string;
  created_at: string;
  content: string;
}

interface AppUser {
  id: string;
  name: string;
  email: string;
  role: string;
  org: string;
  organizations: unknown[];
  is_active: boolean;
  created_at: string;
}

const NO_PRIOR_DELTA: Delta = { label: 'no prior period data', direction: 'flat' };

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function daysAgo(date: Date, from: Date): number {
  const msPerDay = 1000 * 60 * 60 * 24;
  return (from.getTime() - date.getTime()) / msPerDay;
}

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  const now = Date.now();
  const diffMs = Math.max(0, now - then);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function severityIconAndBg(severity: string): { icon: string; iconBg: string } {
  if (severity === 'high') return { icon: '🔴', iconBg: 'var(--red-soft)' };
  if (severity === 'medium') return { icon: '🟠', iconBg: 'var(--amber-soft)' };
  return { icon: '🟡', iconBg: 'var(--amber-soft)' };
}

function truncate(text: string, max = 90): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const AVATAR_COLORS = ['#4F46E5', '#0D9488', '#D97706', '#DC2626', '#2563EB', '#7C3AED'];

function avatarColorForId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function useDashboardSummary() {
  return useQuery({
    queryKey: ['dashboard', 'summary'],
    queryFn: async (): Promise<DashboardSummary> => {
      const [kpisRes, tasksRes, agentsRes, alertsRes] = await Promise.all([
        apiClient.get<KpisResponse>('/api/kpis'),
        apiClient.get<{ tasks: Task[] }>('/api/tasks'),
        apiClient.get<{ agents: Agent[] }>('/api/agents'),
        apiClient.get<{ alerts: Alert[] }>('/api/alerts/active'),
      ]);

      const kpis = kpisRes.data;
      const tasks = tasksRes.data.tasks ?? [];
      const agents = agentsRes.data.agents ?? [];
      const alerts = alertsRes.data.alerts ?? [];

      const now = new Date();
      const currentUser = getCurrentUser();
      const greetingName = currentUser?.name?.split(' ')[0] || 'there';

      const revenueVariance = kpis.revenue.variance_pct;
      const alertWord = alerts.length === 1 ? 'alert' : 'alerts';
      const summarySentence = `Revenue is ${Math.abs(revenueVariance)}% ${revenueVariance >= 0 ? 'ahead of' : 'behind'} budget this year — ${alerts.length} ${alertWord} need attention.`;

      const actionsExecutedToday = tasks.filter(
        (t) => t.completed_at && isSameDay(new Date(t.completed_at), now)
      ).length;

      const decisionsPending = alerts.length + tasks.filter((t) => t.status === 'Assigned').length;

      const agentsActiveNow = agents.filter((a) => a.is_active).length;

      const completedThisWeek = tasks.filter(
        (t) => t.completed_at && daysAgo(new Date(t.completed_at), now) <= 7
      ).length;
      const timeSavedThisWeek = `${Math.round(completedThisWeek * 0.5)}h`;

      const completedWithDueDate = tasks.filter((t) => t.completed_at && t.due_date);
      let onTimeExecution = '—';
      if (completedWithDueDate.length > 0) {
        const onTimeCount = completedWithDueDate.filter(
          (t) => new Date(t.completed_at as string).getTime() <= new Date(t.due_date as string).getTime()
        ).length;
        onTimeExecution = `${Math.round((onTimeCount / completedWithDueDate.length) * 100)}%`;
      }

      return {
        greetingName,
        summarySentence,
        kpis: {
          actionsExecutedToday: { value: actionsExecutedToday, delta: NO_PRIOR_DELTA },
          decisionsPending: { value: decisionsPending, delta: NO_PRIOR_DELTA },
          agentsActiveNow: { value: agentsActiveNow, delta: NO_PRIOR_DELTA },
          timeSavedThisWeek: { value: timeSavedThisWeek, delta: NO_PRIOR_DELTA },
          onTimeExecution: { value: onTimeExecution, delta: NO_PRIOR_DELTA },
        },
      };
    },
  });
}

export function usePendingDecisions() {
  return useQuery({
    queryKey: ['decisions', 'pending'],
    queryFn: async (): Promise<PendingDecision[]> => {
      const res = await apiClient.get<{ alerts: Alert[] }>('/api/alerts/active');
      const alerts = res.data.alerts ?? [];
      return alerts.map((a) => {
        const { icon, iconBg } = severityIconAndBg(a.severity);
        return {
          id: a.id,
          icon,
          iconBg,
          title: truncate(a.message),
          subtitle: `${a.source} · ${relativeTime(a.created_at)}`,
          actionLabel: 'Resolve',
          actionVerb: 'approve',
        };
      });
    },
  });
}

export function usePulse() {
  return useQuery({
    queryKey: ['pulse'],
    queryFn: async (): Promise<PulseItem[]> => {
      const [tasksRes, alertsRes, reportsRes] = await Promise.all([
        apiClient.get<{ tasks: Task[] }>('/api/tasks'),
        apiClient.get<{ alerts: Alert[] }>('/api/alerts/active'),
        apiClient.get<{ reports: ReportItem[] }>('/api/reports'),
      ]);

      type Combined = { id: string; created_at: string; dotColor: string; html: string };

      const taskItems: Combined[] = (tasksRes.data.tasks ?? []).map((t) => ({
        id: `task-${t.id}`,
        created_at: t.created_at,
        dotColor: 'var(--accent)',
        html: `New task created: <b>${t.title}</b>`,
      }));

      const alertItems: Combined[] = (alertsRes.data.alerts ?? []).map((a) => ({
        id: `alert-${a.id}`,
        created_at: a.created_at,
        dotColor: 'var(--red)',
        html: `Alert raised: <b>${a.message}</b>`,
      }));

      const reportItems: Combined[] = (reportsRes.data.reports ?? []).map((r) => ({
        id: `report-${r.id}`,
        created_at: r.created_at,
        dotColor: 'var(--teal)',
        html: `Report published: <b>${r.title}</b>`,
      }));

      return [...taskItems, ...alertItems, ...reportItems]
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 8)
        .map(({ id, dotColor, html }) => ({ id, dotColor, html }));
    },
  });
}

const RUNNING_STATUSES = new Set(['running', 'processing', 'pending', 'in_progress']);

export function useLiveRuns() {
  return useQuery({
    queryKey: ['runs', 'live'],
    queryFn: async (): Promise<LiveRunSummary[]> => {
      const res = await apiClient.get<{ reports: ReportItem[] }>('/api/reports');
      const reports = res.data.reports ?? [];
      return reports
        .filter((r) => RUNNING_STATUSES.has(r.status))
        .map((r) => ({
          id: r.id,
          name: r.title,
          eta: '—',
          percent: 0,
          stepDescription: `Status: ${r.status}`,
        }));
    },
    refetchInterval: 4000,
  });
}

export function useTopPerformer(period: 'week' | 'month' = 'week') {
  return useQuery({
    queryKey: ['people', 'top-performer', period],
    queryFn: async (): Promise<TopPerformer | null> => {
      const [usersRes, tasksRes] = await Promise.all([
        apiClient.get<{ users: AppUser[] }>('/api/users'),
        apiClient.get<{ tasks: Task[] }>('/api/tasks'),
      ]);

      const users = usersRes.data.users ?? [];
      const tasks = tasksRes.data.tasks ?? [];
      if (users.length === 0) return null;

      const windowDays = period === 'week' ? 7 : 30;
      const now = new Date();

      const countsByUser = new Map<string, number>();
      for (const u of users) countsByUser.set(u.id, 0);

      for (const t of tasks) {
        if (!t.completed_at) continue;
        if (daysAgo(new Date(t.completed_at), now) > windowDays) continue;
        const matchedUser = users.find(
          (u) => u.id === t.assigned_to || u.name === t.assigned_to_name || u.email === t.assigned_to_email
        );
        if (matchedUser) {
          countsByUser.set(matchedUser.id, (countsByUser.get(matchedUser.id) ?? 0) + 1);
        }
      }

      let top = users[0];
      let topCount = countsByUser.get(top.id) ?? 0;
      for (const u of users) {
        const c = countsByUser.get(u.id) ?? 0;
        if (c > topCount) {
          top = u;
          topCount = c;
        }
      }

      return {
        id: top.id,
        name: top.name,
        avatarBg: avatarColorForId(top.id),
        initials: initialsFromName(top.name),
        badge: 'Top performer',
        statLine: `${topCount} action${topCount === 1 ? '' : 's'} closed this ${period}`,
      };
    },
  });
}
