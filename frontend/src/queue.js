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

export async function request(path = '', body, signal = AbortSignal.timeout(10000)) {
  const base = import.meta.env.VITE_API_URL || '';
  const response = await fetch(base + '/api/jobs' + path, {
    signal,
    ...(body && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || 'Could not reach the queue. Please try again.');
  return data;
}
