import { useQuery } from '@tanstack/react-query';
import { apiClient } from './client';
import type { LeaderboardHighlight, LeaderboardRow } from './types';

// ---- Real backend response shapes (subset of fields we use) ----

interface Task {
  id: string;
  title: string;
  status: string;
  assigned_to: string | null;
  assigned_to_name: string | null;
  created_at: string;
  priority: string;
  source_report: string | null;
  completed_at: string | null;
  due_date: string | null;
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

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

const AVATAR_COLORS = ['#4F46E5', '#0D9488', '#D97706', '#DC2626', '#16A34A'];

function avatarColorForId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

// Start-of-week (Monday) timestamp for bucketing tasks into weekly trend buckets.
function startOfWeek(date: Date): number {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0 = Sunday
  const diffToMonday = (day + 6) % 7;
  d.setDate(d.getDate() - diffToMonday);
  return d.getTime();
}

function trendColorFor(trend: number[]): string {
  const first = trend[0];
  const last = trend[trend.length - 1];
  if (last > first) return 'var(--green)';
  if (last < first) return 'var(--red)';
  return 'var(--accent)';
}

/** Computes the last 6 weekly buckets (oldest -> newest) of completed-task counts for a user. */
function weeklyTrendForUser(userId: string, tasks: Task[], now: Date): number[] {
  const currentWeekStart = startOfWeek(now);
  const msPerWeek = 7 * 24 * 60 * 60 * 1000;
  // bucket[0] = 5 weeks ago ... bucket[5] = this week
  const buckets = [0, 0, 0, 0, 0, 0];

  for (const t of tasks) {
    if (t.assigned_to !== userId || t.status !== 'Completed' || !t.completed_at) continue;
    const weekStart = startOfWeek(new Date(t.completed_at));
    const weeksAgo = Math.round((currentWeekStart - weekStart) / msPerWeek);
    const idx = 5 - weeksAgo;
    if (idx >= 0 && idx <= 5) buckets[idx] += 1;
  }

  return buckets;
}

interface HumanStats {
  actionsClosed: number;
  onTimePct: number;
  decisionWinRatePct: number;
  timeSaved: string;
  trend: number[];
  trendColor: string;
}

function computeHumanStats(userId: string, tasks: Task[], now: Date): HumanStats {
  const userTasks = tasks.filter((t) => t.assigned_to === userId);
  const completedTasks = userTasks.filter((t) => t.status === 'Completed');
  const actionsClosed = completedTasks.length;

  const completedWithDueDate = completedTasks.filter((t) => t.due_date && t.completed_at);
  const onTimePct =
    completedWithDueDate.length > 0
      ? Math.round(
          (completedWithDueDate.filter(
            (t) => new Date(t.completed_at as string).getTime() <= new Date(t.due_date as string).getTime()
          ).length /
            completedWithDueDate.length) *
            100
        )
      : 0;

  const declinedTasks = userTasks.filter((t) => t.status === 'Declined');
  const decidedCount = completedTasks.length + declinedTasks.length;
  const decisionWinRatePct = decidedCount > 0 ? Math.round((completedTasks.length / decidedCount) * 100) : 0;

  const timeSaved = `${Math.round(actionsClosed * 0.5)}h`;

  const trend = weeklyTrendForUser(userId, tasks, now);
  const trendColor = trendColorFor(trend);

  return { actionsClosed, onTimePct, decisionWinRatePct, timeSaved, trend, trendColor };
}

async function fetchLeaderboardRows(): Promise<LeaderboardRow[]> {
  const [usersRes, agentsRes, tasksRes] = await Promise.all([
    apiClient.get<{ users: AppUser[] }>('/api/users'),
    apiClient.get<{ agents: Agent[] }>('/api/agents'),
    apiClient.get<{ tasks: Task[] }>('/api/tasks'),
  ]);

  const users = usersRes.data.users ?? [];
  const agents = agentsRes.data.agents ?? [];
  const tasks = tasksRes.data.tasks ?? [];
  const now = new Date();

  const humanRows: LeaderboardRow[] = users.map((u) => {
    const stats = computeHumanStats(u.id, tasks, now);
    return {
      id: u.id,
      type: 'human',
      name: u.name,
      initials: initialsFromName(u.name),
      avatarBg: avatarColorForId(u.id),
      ...stats,
    };
  });

  // The backend's task schema only ever assigns tasks to human users (`assigned_to` is a
  // user id or null) — there is no per-agent task attribution. Rather than fabricate
  // numbers to make agent rows look active, we honestly report zero/neutral stats for
  // every agent: no completed/declined tasks can be linked to an agent id, so
  // actionsClosed, onTimePct, decisionWinRatePct, and the trend are all genuinely zero.
  const agentRows: LeaderboardRow[] = agents.map((a) => ({
    id: a.id,
    type: 'agent',
    name: a.name,
    initials: initialsFromName(a.name),
    avatarBg: avatarColorForId(a.id),
    actionsClosed: 0,
    onTimePct: 0,
    decisionWinRatePct: 0,
    timeSaved: '0h',
    trend: [0, 0, 0, 0, 0, 0],
    trendColor: 'var(--ink-3)',
  }));

  return [...humanRows, ...agentRows];
}

export function useLeaderboardHighlights() {
  return useQuery({
    queryKey: ['leaderboard', 'highlights'],
    queryFn: async (): Promise<LeaderboardHighlight[]> => {
      const rows = await fetchLeaderboardRows();
      const topHumans = rows
        .filter((r) => r.type === 'human')
        .sort((a, b) => b.actionsClosed - a.actionsClosed)
        .slice(0, 3);

      const medals = ['🥇', '🥈', '🥉'];
      const tags = ['Top performer', 'Runner-up', 'Third place'];

      return topHumans.map((r, i) => ({
        id: r.id,
        medal: medals[i],
        tag: tags[i],
        name: r.name,
        avatarBg: r.avatarBg,
        initials: r.initials,
        statLine: `${r.actionsClosed} actions closed · ${r.onTimePct}% on-time`,
      }));
    },
  });
}

export function useLeaderboard(type: 'all' | 'human' | 'agent' = 'all') {
  return useQuery({
    queryKey: ['leaderboard', 'rows', type],
    queryFn: async (): Promise<LeaderboardRow[]> => {
      const rows = await fetchLeaderboardRows();
      return type === 'all' ? rows : rows.filter((r) => r.type === type);
    },
  });
}
