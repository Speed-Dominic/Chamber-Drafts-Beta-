import { getCurrentCsrfToken } from '../services/aiClient';
import type {
  PettyClauseSnippet,
  PettyDocument,
  PettyTemplate,
  PettyVersionSnapshot,
} from './types';

export interface PettyBootstrapResponse {
  documents: PettyDocument[];
  snippets: PettyClauseSnippet[];
  customTemplates: PettyTemplate[];
}

async function pettyApiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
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

export async function fetchPettyBootstrap(): Promise<PettyBootstrapResponse> {
  return pettyApiRequest<PettyBootstrapResponse>('/api/petty/bootstrap');
}

export async function savePettyDocument(doc: PettyDocument): Promise<PettyDocument> {
  const res = await pettyApiRequest<{ document: PettyDocument }>('/api/petty/documents', {
    method: 'POST',
    body: JSON.stringify(doc),
  });
  return res.document;
}

export async function duplicatePettyDocument(id: string): Promise<PettyDocument> {
  const res = await pettyApiRequest<{ document: PettyDocument }>(
    `/api/petty/documents/${encodeURIComponent(id)}/duplicate`,
    { method: 'POST', body: JSON.stringify({}) }
  );
  return res.document;
}

export async function deletePettyDocument(id: string): Promise<void> {
  await pettyApiRequest(`/api/petty/documents/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function listPettyVersions(docId: string): Promise<PettyVersionSnapshot[]> {
  const res = await pettyApiRequest<{ versions: PettyVersionSnapshot[] }>(
    `/api/petty/documents/${encodeURIComponent(docId)}/versions`
  );
  return res.versions || [];
}

export async function createPettyVersion(
  docId: string,
  label: string,
  snapshot: PettyDocument
): Promise<PettyVersionSnapshot> {
  const res = await pettyApiRequest<{ version: PettyVersionSnapshot }>(
    `/api/petty/documents/${encodeURIComponent(docId)}/versions`,
    {
      method: 'POST',
      body: JSON.stringify({ label, snapshot }),
    }
  );
  return res.version;
}

export async function savePettySnippet(snippet: PettyClauseSnippet): Promise<PettyClauseSnippet> {
  const res = await pettyApiRequest<{ snippet: PettyClauseSnippet }>('/api/petty/snippets', {
    method: 'POST',
    body: JSON.stringify(snippet),
  });
  return res.snippet;
}

export async function deletePettySnippet(id: string): Promise<void> {
  await pettyApiRequest(`/api/petty/snippets/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function fetchPettyTemplatesOnly(): Promise<PettyTemplate[]> {
  const res = await pettyApiRequest<{ templates: PettyTemplate[] }>('/api/petty/templates');
  return res.templates || [];
}

export async function savePettyTemplate(template: PettyTemplate): Promise<PettyTemplate> {
  const res = await pettyApiRequest<{ template: PettyTemplate }>('/api/petty/templates', {
    method: 'POST',
    body: JSON.stringify(template),
  });
  return res.template;
}

export async function deletePettyTemplate(id: string): Promise<void> {
  await pettyApiRequest(`/api/petty/templates/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
