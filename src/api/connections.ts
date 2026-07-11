import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from './client';

export interface Connection {
  id: string;
  name: string;
  type: string;
  status: string;
  is_default: boolean;
  created_at: string;
}

export interface ConnectorType {
  type: string;
  label: string;
  icon: string;
  description: string;
}

export const CONNECTOR_TYPES: ConnectorType[] = [
  { type: 'postgresql', label: 'PostgreSQL', icon: '🐘', description: 'Direct connection to the FP&A database' },
  { type: 'excel', label: 'Excel / CSV', icon: '📊', description: 'Upload a spreadsheet as a dataset' },
  { type: 'powerbi', label: 'Power BI', icon: '📈', description: 'Pull datasets from a Power BI workspace' },
  { type: 'salesforce', label: 'Salesforce', icon: '☁️', description: 'Sync CRM revenue and pipeline data' },
  { type: 'hubspot', label: 'HubSpot', icon: '🧡', description: 'Sync marketing and deal data' },
  { type: 'google_sheets', label: 'Google Sheets', icon: '📄', description: 'Connect a shared Google Sheet' },
  { type: 'rest_api', label: 'REST API', icon: '🔌', description: 'Connect a custom HTTP data source' },
];

export function useConnections() {
  return useQuery({
    queryKey: ['connections'],
    queryFn: async () => (await apiClient.get<{ connections: Connection[] }>('/api/connections')).data.connections,
  });
}

export function useCreateConnection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (vars: { name: string; type: string; config?: Record<string, unknown> }) =>
      (await apiClient.post<Connection>('/api/connections', { config: {}, ...vars })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['connections'] }),
  });
}

export function useDeleteConnection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (connId: string) => (await apiClient.delete(`/api/connections/${connId}`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['connections'] }),
  });
}

export function useTestConnection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (connId: string) =>
      (await apiClient.post<{ status: string }>(`/api/connections/${connId}/test`)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['connections'] }),
  });
}

export function useUploadExcel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return (
        await apiClient.post<Connection>('/api/connections/excel/upload', form, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
      ).data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['connections'] }),
  });
}
