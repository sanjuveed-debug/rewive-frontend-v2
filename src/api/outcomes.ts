import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from './client';
import { getCurrentUser } from './auth';
import type { OutcomeReport, OutcomeInsight, RecommendedAction, ScoreCard } from './types';

// ---- Real backend response shapes (subset of fields we use) ----

interface Report {
  id: string;
  title: string;
  status: string;
  created_by: string | null;
  created_at: string;
  content: string;
}

interface KpiMetric {
  actual: number;
  budget: number;
  variance_pct: number;
}

interface Kpis {
  year: number;
  revenue: KpiMetric;
  gross_profit: KpiMetric;
  ebitda: KpiMetric;
  net_profit: KpiMetric;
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
  assigned_to_name: string | null;
  completed_at: string | null;
}

// ---- Helpers ----

function relativeTime(isoDate: string): string {
  const then = new Date(isoDate).getTime();
  const now = Date.now();
  const diffMs = now - then;
  const diffSec = Math.round(diffMs / 1000);
  const diffMin = Math.round(diffSec / 60);
  const diffHour = Math.round(diffMin / 60);
  const diffDay = Math.round(diffHour / 24);

  if (diffSec < 60) return 'moments ago';
  if (diffMin < 60) return `${diffMin} minute${diffMin === 1 ? '' : 's'} ago`;
  if (diffHour < 24) return `${diffHour} hour${diffHour === 1 ? '' : 's'} ago`;
  if (diffDay < 30) return `${diffDay} day${diffDay === 1 ? '' : 's'} ago`;
  const diffMonth = Math.round(diffDay / 30);
  if (diffMonth < 12) return `${diffMonth} month${diffMonth === 1 ? '' : 's'} ago`;
  const diffYear = Math.round(diffMonth / 12);
  return `${diffYear} year${diffYear === 1 ? '' : 's'} ago`;
}

function formatMoney(value: number): string {
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  return `${sign}$${(abs / 1000).toFixed(0)}K`;
}

function toneFor(variancePct: number): 'green' | 'red' | 'amber' {
  if (variancePct >= 5) return 'green';
  if (variancePct <= -5) return 'red';
  return 'amber';
}

function sparklineColorFor(tone: 'green' | 'red' | 'amber'): string {
  return tone === 'green' ? 'var(--green)' : tone === 'red' ? 'var(--red)' : 'var(--amber)';
}

function buildScoreCards(kpis: Kpis): ScoreCard[] {
  const metrics: { id: string; label: string; metric: KpiMetric }[] = [
    { id: 'revenue', label: 'Revenue', metric: kpis.revenue },
    { id: 'gross_profit', label: 'Gross Profit', metric: kpis.gross_profit },
    { id: 'ebitda', label: 'EBITDA', metric: kpis.ebitda },
    { id: 'net_profit', label: 'Net Profit', metric: kpis.net_profit },
  ];

  return metrics.map(({ id, label, metric }) => {
    const tone = toneFor(metric.variance_pct);
    return {
      id,
      label,
      value: formatMoney(metric.actual),
      deltaLabel: `${metric.variance_pct >= 0 ? '+' : ''}${metric.variance_pct}% vs budget`,
      deltaTone: tone,
      sparkline: [metric.budget, metric.actual],
      sparklineColor: sparklineColorFor(tone),
    };
  });
}

// Emoji found at the start of a heading (many headings in the real report content begin
// with an emoji, e.g. "🔴 2. Critical Finding: ..."). Falls back to a plain '📊' if none.
const LEADING_EMOJI_RE = /^\p{Extended_Pictographic}+/u;
// Strip a leading "N. " / "N) " numbering prefix once the emoji (if any) is removed.
const LEADING_NUMBERING_RE = /^\s*\d+[.)]\s*/;

function stripMarkdown(text: string): string {
  return text
    .replace(/\|/g, ' ')
    .replace(/\*\*/g, '')
    .replace(/^#+\s*/gm, '')
    .replace(/\n{2,}/g, ' ')
    .replace(/\n/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function buildInsights(content: string): OutcomeInsight[] {
  // Split on lines that start with exactly '## ' (h2 headings).
  const lines = content.split('\n');
  const sections: { heading: string; body: string[] }[] = [];
  for (const line of lines) {
    if (/^##\s+/.test(line)) {
      sections.push({ heading: line.replace(/^##\s+/, '').trim(), body: [] });
    } else if (sections.length > 0) {
      sections[sections.length - 1].body.push(line);
    }
  }

  // Skip the first section if it's just an agent-name banner (heading immediately followed by
  // a '---' divider and little/no other content before the next heading).
  let usable = sections;
  if (sections.length > 0) {
    const first = sections[0];
    const firstBodyText = first.body.join('\n').trim();
    if (/^-{3,}/.test(firstBodyText) || firstBodyText.length === 0) {
      usable = sections.slice(1);
    }
  }

  return usable.slice(0, 4).map((section, index) => {
    const emojiMatch = section.heading.match(LEADING_EMOJI_RE);
    const icon = emojiMatch ? emojiMatch[0] : '📊';
    const isWarning = icon === '🔴';
    const titleWithoutEmoji = section.heading.replace(LEADING_EMOJI_RE, '').trim();
    const title = titleWithoutEmoji.replace(LEADING_NUMBERING_RE, '').trim();

    const bodyText = stripMarkdown(section.body.join('\n').replace(/^-{3,}\s*/, ''));
    const text = bodyText.length > 200 ? `${bodyText.slice(0, 200).trimEnd()}…` : bodyText;

    return {
      id: String(index),
      icon,
      iconBg: isWarning ? 'var(--red-soft)' : 'var(--accent-soft)',
      title,
      text,
    };
  });
}

function buildActions(tasks: Task[], reportId: string): RecommendedAction[] {
  const matched = tasks.filter((t) => t.source_report === reportId);
  return matched.slice(0, 5).map((t) => ({
    id: t.id,
    title: t.title,
    subtitle: t.description ?? `${t.priority} priority`,
    assigned: !!t.assigned_to,
    assignedTo: t.assigned_to_name ?? undefined,
    actionType: t.due_date ? 'schedule' : 'assign',
  }));
}

async function fetchReports(): Promise<Report[]> {
  const res = await apiClient.get<{ reports: Report[] }>('/api/reports');
  return res.data.reports ?? [];
}

function findReport(reports: Report[], runId: string): Report | undefined {
  if (runId === 'latest') {
    return [...reports].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];
  }
  return reports.find((r) => r.id === runId);
}

export function useOutcomeReport(runId: string) {
  return useQuery({
    queryKey: ['outcomes', runId],
    queryFn: async (): Promise<OutcomeReport> => {
      const [reports, kpisRes, tasksRes] = await Promise.all([
        fetchReports(),
        apiClient.get<Kpis>('/api/kpis'),
        apiClient.get<{ tasks: Task[] }>('/api/tasks'),
      ]);

      const report = findReport(reports, runId);
      if (!report) throw new Error('Outcome report not found');

      const kpis = kpisRes.data;
      const tasks = tasksRes.data.tasks ?? [];

      return {
        runId: report.id,
        title: report.title,
        runMeta: `Generated ${relativeTime(report.created_at)}`,
        published: report.status === 'complete',
        scoreCards: buildScoreCards(kpis),
        insights: buildInsights(report.content),
        actions: buildActions(tasks, report.id),
      };
    },
  });
}

export function useAssignAction(runId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (actionId: string) => {
      const currentUser = getCurrentUser();
      return (
        await apiClient.put(`/api/tasks/${actionId}/assign`, { assigned_to: currentUser?.id ?? null })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['outcomes', runId] });
    },
  });
}

// The real backend has no export-to-file endpoint. This is implemented as a purely
// client-side download of the report's raw markdown content (no network round-trip to a
// nonexistent API) — the safest honest option given the constraint of two supported formats.
export function useExportOutcome(runId: string) {
  return useMutation({
    mutationFn: async (format: 'pptx' | 'pdf'): Promise<{ downloadUrl: string }> => {
      const reports = await fetchReports();
      const report = findReport(reports, runId);
      if (!report) throw new Error('Outcome report not found');

      const safeTitle = report.title.replace(/[^a-z0-9-_]+/gi, '_');

      if (format === 'pdf') {
        // Wrap the markdown in minimal HTML and let the browser's print dialog produce the PDF.
        const html = `<!doctype html><html><head><title>${report.title}</title>
          <style>body{font-family:system-ui,sans-serif;white-space:pre-wrap;padding:32px;line-height:1.5;}</style>
          </head><body>${report.content.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</body></html>`;
        const printWindow = window.open('', '_blank');
        if (printWindow) {
          printWindow.document.write(html);
          printWindow.document.close();
          printWindow.focus();
          printWindow.print();
        }
        return { downloadUrl: '' };
      }

      // pptx (and any other format) falls back to downloading the raw markdown content,
      // since the backend cannot generate a real .pptx file.
      const blob = new Blob([report.content], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${safeTitle || 'outcome-report'}.md`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      return { downloadUrl: url };
    },
  });
}

// The real backend has no share-link endpoint. Kept exported (same name) so existing imports
// don't break, but it intentionally rejects rather than pretending to succeed — mirrors the
// pause/resume pattern in src/api/runs.ts. Prefer disabling the Share button in the UI.
export function useShareOutcome(runId: string) {
  return useMutation({
    mutationFn: async (): Promise<never> => {
      void runId;
      throw new Error('Sharing outcome reports is not supported by the backend yet');
    },
  });
}
