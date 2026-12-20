import { Mail, Image, FileText } from 'lucide-react';

export const types = {
  EMAIL: { name: 'Send email', label: 'Email', icon: Mail, description: 'Simulate email delivery' },
  IMAGE: { name: 'Resize image', label: 'Image', icon: Image, description: 'Set output dimensions' },
  REPORT: { name: 'Generate report', label: 'Report', icon: FileText, description: 'Choose a PDF or CSV export' },
};

export const statuses = {
  PENDING: 'Pending',
  PROCESSING: 'Processing',
  RETRY_SCHEDULED: 'Retry scheduled',
  COMPLETED: 'Completed',
  FAILED: 'Failed',
};

export const isActive = job => ['PENDING', 'PROCESSING', 'RETRY_SCHEDULED'].includes(job.status);

export function taskSummary({ type, payload = {} }) {
  if (type === 'EMAIL') return String(payload.to || 'user@example.com');
  if (type === 'IMAGE') return String(payload.imageUrl || 'avatar.jpg').split('/').pop().split('?')[0];
  return String(payload.reportType || 'Monthly summary').replaceAll('_', ' ').toLowerCase();
}

export function attempts(job) {
  // The API increments attempts only on failure.
  return job.attempts + Number(['PROCESSING', 'COMPLETED'].includes(job.status));
}

export const time = date => new Date(date).toLocaleTimeString([], { hour12: false });

export async function request(path, body, { temporary, signal }) {
  const base = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
  const endpoint = temporary ? '/api/temporary/jobs' : '/api/jobs';
  let response, data;
  try {
    response = await fetch(base + endpoint + path, {
      signal,
      ...(body && {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
    data = await response.json();
  } catch {
    if (body) {
      throw new Error('The server did not confirm the request. Check Tasks before trying again.');
    }
    throw new Error('Could not reach the queue server.');
  }
  if (!response.ok || !data) {
    const error = new Error(data?.error || 'Could not reach the queue. Please try again.');
    error.code = data?.code;
    throw error;
  }
  return data;
}
