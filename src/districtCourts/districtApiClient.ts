import { getCurrentCsrfToken } from '../services/aiClient';
import type {
  DistrictClauseSnippet,
  DistrictDraft,
  DistrictTemplate,
} from './types';

export interface DistrictBootstrapResponse {
  drafts: DistrictDraft[];
  snippets: DistrictClauseSnippet[];
  customTemplates: DistrictTemplate[];
}

async function districtApiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };
  const csrf = getCurrentCsrfToken();
  if (csrf && method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    headers['X-CSRF-Token'] = csrf;
  }

  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers,
  });

  const text = await res.text();
  let json: any = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { error: text || `Request failed (${res.status})` };
  }

  if (!res.ok) {
    throw new Error(json?.error || `Request failed (${res.status})`);
  }
  return json as T;
}

export async function fetchDistrictBootstrap(): Promise<DistrictBootstrapResponse> {
  return districtApiRequest<DistrictBootstrapResponse>('/api/district/bootstrap');
}

export async function saveDistrictDraft(draft: DistrictDraft): Promise<DistrictDraft> {
  const res = await districtApiRequest<{ draft: DistrictDraft }>('/api/district/drafts', {
    method: 'POST',
    body: JSON.stringify(draft),
  });
  return res.draft;
}

export async function duplicateDistrictDraft(id: string): Promise<DistrictDraft> {
  const res = await districtApiRequest<{ draft: DistrictDraft }>(
    `/api/district/drafts/${encodeURIComponent(id)}/duplicate`,
    { method: 'POST', body: JSON.stringify({}) }
  );
  return res.draft;
}

export async function deleteDistrictDraft(id: string): Promise<void> {
  await districtApiRequest(`/api/district/drafts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function saveDistrictSnippet(
  snippet: DistrictClauseSnippet
): Promise<DistrictClauseSnippet> {
  const res = await districtApiRequest<{ snippet: DistrictClauseSnippet }>(
    '/api/district/snippets',
    {
      method: 'POST',
      body: JSON.stringify(snippet),
    }
  );
  return res.snippet;
}

export async function deleteDistrictSnippet(id: string): Promise<void> {
  await districtApiRequest(`/api/district/snippets/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function fetchDistrictTemplatesOnly(): Promise<DistrictTemplate[]> {
  const res = await districtApiRequest<{ templates: DistrictTemplate[] }>('/api/district/templates');
  return res.templates || [];
}

export async function saveDistrictTemplate(
  template: DistrictTemplate
): Promise<DistrictTemplate> {
  const res = await districtApiRequest<{ template: DistrictTemplate }>(
    '/api/district/templates',
    {
      method: 'POST',
      body: JSON.stringify(template),
    }
  );
  return res.template;
}

export async function deleteDistrictTemplate(id: string): Promise<void> {
  await districtApiRequest(`/api/district/templates/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
