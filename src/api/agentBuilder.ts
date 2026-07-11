import { useMutation, useQuery } from '@tanstack/react-query';
import { apiClient } from './client';

export interface Tool {
  id: string;
  name: string;
  description: string;
  category: string;
  is_default: boolean;
  param_count: number;
}

export interface CreateAgentPayload {
  name: string;
  focus_area: string;
  category: string;
  max_turns: number;
  model: string;
  tool_names: string[];
  is_active: boolean;
}

export interface CreatedAgent {
  id: string;
  name: string;
  focus_area: string;
  category: string;
  max_turns: number;
  model: string;
  is_active: boolean;
  tool_names: string[];
}

export const CATEGORY_OPTIONS = ['finance', 'hr', 'procurement', 'ops', 'research'];
export const MODEL_OPTIONS = ['claude-sonnet-4-6'];

export function useTools() {
  return useQuery({
    queryKey: ['tools'],
    queryFn: async () => (await apiClient.get<{ tools: Tool[] }>('/api/tools')).data.tools,
  });
}

export function useCreateAgent() {
  return useMutation({
    mutationFn: async (payload: CreateAgentPayload) =>
      (await apiClient.post<CreatedAgent>('/api/agents', payload)).data,
  });
}

// Optional nice-to-have: turn a plain-English description into a focus-area blurb via
// the generic chat endpoint. The response shape isn't documented, so this is best-effort —
// any failure or unexpected shape resolves to null and the caller falls back to manual entry.
export async function describeAgentFocus(prompt: string): Promise<string | null> {
  try {
    const res = await apiClient.post('/api/chat', { message: prompt });
    const data = res.data as unknown;
    let text: unknown;
    if (typeof data === 'string') {
      text = data;
    } else if (data && typeof data === 'object') {
      text = (data as Record<string, unknown>).reply ?? (data as Record<string, unknown>).message;
    }
    return typeof text === 'string' && text.trim() ? text.trim() : null;
  } catch {
    return null;
  }
}
