import { useMutation, useQuery } from '@tanstack/react-query';
import { apiClient } from './client';
import type { RunDetail, RunListItem, RunStatus, TimelineStep } from './types';

// ---------------------------------------------------------------------------
// Real backend shapes (not part of the shared src/api/types.ts contract —
// these are just what GET /api/reports and GET /api/users actually return).
// ---------------------------------------------------------------------------

interface BackendReport {
  id: string;
  title: string;
  status: string;
  created_by: string | null;
  created_at: string;
  content: string;
  // Some backend deployments may include these; treat as optional/unknown.
  updated_at?: string;
  completed_at?: string;
}

interface BackendUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const AVATAR_COLORS = ['#4F46E5', '#0EA5E9', '#059669', '#D97706', '#DC2626', '#7C3AED', '#DB2777', '#2563EB'];

function colorForId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function buildOwner(createdBy: string | null, userMap: Map<string, BackendUser>): RunListItem['owner'] {
  if (!createdBy) return null;
  const user = userMap.get(createdBy);
  const name = user?.name ?? 'Unknown';
  return { name, initials: initialsFromName(name), avatarBg: colorForId(createdBy) };
}

function mapStatus(raw: string | undefined | null): RunStatus {
  const s = (raw ?? '').toLowerCase();
  if (s === 'complete' || s === 'completed') return 'completed';
  if (/run|progress|pending/.test(s)) return 'running';
  if (/fail|error/.test(s)) return 'failed';
  return 'completed';
}

// Extract the first markdown heading (e.g. "## Cashflow Agent") from a report's content.
function extractAgentName(content: string | undefined | null): string {
  if (!content) return 'Multi-Agent Analysis';
  const match = content.match(/^##\s+(.+)$/m);
  return match ? match[1].trim() : 'Multi-Agent Analysis';
}

// Strip markdown syntax and collapse whitespace to build a short outcome summary.
function summarizeContent(content: string | undefined | null, maxLen = 100): string {
  if (!content) return '—';
  const plain = content
    .replace(/^#+\s*/gm, '')
    .replace(/[*_`>]/g, '')
    .replace(/\|/g, ' ')
    .replace(/-{2,}/g, ' ')
    .replace(/\n+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!plain) return '—';
  return plain.length > maxLen ? `${plain.slice(0, maxLen).trim()}…` : plain;
}

function relativeTime(iso: string | undefined | null): string {
  if (!iso) return 'recently';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'recently';
  const diffSec = Math.round((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  const diffMonth = Math.round(diffDay / 30);
  return `${diffMonth}mo ago`;
}

async function fetchReports(): Promise<BackendReport[]> {
  const { data } = await apiClient.get<{ reports: BackendReport[] }>('/api/reports');
  return data.reports ?? [];
}

async function fetchUsers(): Promise<BackendUser[]> {
  const { data } = await apiClient.get<{ users: BackendUser[] }>('/api/users');
  return data.users ?? [];
}

async function fetchReportsAndUsers() {
  const [reports, users] = await Promise.all([fetchReports(), fetchUsers()]);
  const userMap = new Map(users.map((u) => [u.id, u]));
  return { reports, userMap };
}

function mapReportToListItem(report: BackendReport, userMap: Map<string, BackendUser>): RunListItem {
  return {
    id: report.id,
    name: report.title,
    owner: buildOwner(report.created_by, userMap),
    agentName: extractAgentName(report.content),
    status: mapStatus(report.status),
    // The backend only exposes created_at, no completion/duration timestamp — showing an
    // honest "—" rather than fabricating an elapsed time.
    duration: '—',
    outcome: summarizeContent(report.content),
  };
}

function mapReportToDetail(report: BackendReport, userMap: Map<string, BackendUser>): RunDetail {
  const owner = buildOwner(report.created_by, userMap);
  const status = mapStatus(report.status);
  const isLive = status === 'running';
  const meta = `Created ${relativeTime(report.created_at)} by ${owner?.name ?? 'Unknown'}`;

  // The backend does not expose a per-step pipeline (no step-level timing/state data), so we
  // render a single, honest step reflecting the report's real, current state instead of
  // fabricating a multi-step timeline.
  let steps: TimelineStep[];
  if (status === 'running') {
    steps = [{ id: '1', status: 'live', label: 'Analyzing', description: 'Multi-agent analysis in progress', duration: '—' }];
  } else if (status === 'failed') {
    steps = [{ id: '1', status: 'wait', label: 'Run failed', description: report.title, duration: '—', icon: '✕' }];
  } else {
    steps = [{ id: '1', status: 'done', label: 'Report generated', description: report.title, duration: '—' }];
  }

  return { id: report.id, name: report.title, meta, isLive, steps };
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

export function useRuns(status: RunStatus | 'all' = 'all') {
  return useQuery({
    queryKey: ['runs', 'list', status],
    queryFn: async () => {
      const { reports, userMap } = await fetchReportsAndUsers();
      const items = reports.map((report) => mapReportToListItem(report, userMap));
      return status === 'all' ? items : items.filter((item) => item.status === status);
    },
  });
}

export function useRunDetail(runId: string | undefined) {
  return useQuery({
    queryKey: ['runs', 'detail', runId],
    queryFn: async () => {
      const { reports, userMap } = await fetchReportsAndUsers();
      const report = reports.find((r) => r.id === runId);
      if (!report) throw new Error('Run not found');
      return mapReportToDetail(report, userMap);
    },
    enabled: !!runId,
    refetchInterval: (query) => (query.state.data?.isLive ? 3000 : false),
  });
}

// The real backend has no pause/resume capability for report generation — there is no
// endpoint to pause or resume an in-progress multi-agent analysis. These mutations are kept
// (with their original names, so existing imports don't break) but they intentionally reject
// rather than silently pretending to succeed. Prefer disabling the pause/resume buttons in the
// UI (see LiveRunCard.tsx) over calling these.

export function usePauseRun() {
  return useMutation({
    mutationFn: async (_runId: string): Promise<never> => {
      throw new Error('Pausing runs is not supported by the backend yet');
    },
  });
}

export function useResumeRun() {
  return useMutation({
    mutationFn: async (_runId: string): Promise<never> => {
      throw new Error('Resuming runs is not supported by the backend yet');
    },
  });
}
