export const formatINR = (amount) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);

export const formatDate = (value) =>
  value
    ? new Date(value).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '-';

export const formatDateTime = (value) =>
  value
    ? new Date(value).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '-';

export const currentMonth = () => new Date().toISOString().slice(0, 7);

export const labelize = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());

const TONES = {
  PAID: 'green',
  ACTIVE: 'green',
  APPROVED: 'green',
  RESOLVED: 'green',
  CLOSED: 'gray',
  SUBMITTED: 'blue',
  IN_PROGRESS: 'blue',
  OPEN: 'amber',
  PENDING: 'amber',
  REJECTED: 'red',
  OVERDUE: 'red',
  SUSPENDED: 'red',
};
export const statusTone = (status) => TONES[status] || 'gray';
