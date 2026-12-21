import { useState } from 'react';
import { errorMessage, patch, post } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useGet, useMutate } from '../../hooks/useApi';
import { formatDateTime, labelize } from '../../lib/format';
import {
  Async,
  Button,
  Card,
  EmptyState,
  Field,
  FormError,
  PageHeader,
  Select,
  StatusBadge,
  Textarea,
} from '../../components/ui';

const ROLE_LABELS = {
  SECRETARY: 'Secretary',
  MEMBER: 'Flat Owner',
};
const formatAuthor = (name, role) =>
  role && ROLE_LABELS[role] ? `${ROLE_LABELS[role]} ${name}` : name;
const commentAuthor = (c) => formatAuthor(c.userName, c.userRole);

const CATEGORIES = ['WATER', 'ELECTRICITY', 'LIFT', 'SECURITY', 'CLEANING', 'OTHER'];
export const NEXT_STATUS = {
  OPEN: ['IN_PROGRESS', 'CLOSED'],
  IN_PROGRESS: ['RESOLVED', 'OPEN'],
  RESOLVED: ['CLOSED', 'OPEN'],
  CLOSED: [],
};

function NewComplaint() {
  const [form, setForm] = useState({ title: '', description: '', category: 'OTHER' });
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const create = useMutate((body) => post('/complaints', body), {
    invalidate: [['complaints']],
    onSuccess: () => setForm({ title: '', description: '', category: 'OTHER' }),
    onError: (e) => setApiError(errorMessage(e)),
  });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    const found = {};
    if (form.title.trim().length < 3) found.title = 'Give your complaint a short title';
    if (form.description.trim().length < 5) found.description = 'Describe the problem';
    setErrors(found);
    if (Object.keys(found).length) return;
    setApiError('');
    create.mutate({ ...form, title: form.title.trim(), description: form.description.trim() });
  };
  return (
    <Card className="mb-6">
      <form onSubmit={submit} noValidate className="space-y-4">
        <h2 className="text-lg font-bold">Raise a complaint</h2>
        <FormError error={apiError} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title" value={form.title} error={errors.title} onChange={set('title')} />
          <Select label="Category" value={form.category} onChange={set('category')}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {labelize(c)}
              </option>
            ))}
          </Select>
        </div>
        <Textarea
          label="What is the problem?"
          value={form.description}
          error={errors.description}
          onChange={set('description')}
        />
        <Button type="submit" loading={create.isPending}>
          Submit complaint
        </Button>
      </form>
    </Card>
  );
}

function ComplaintCard({ complaint, isSecretary }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const refresh = { invalidate: [['complaints']], onError: (e) => setError(errorMessage(e)) };
  const move = useMutate(
    (status) => patch(`/complaints/${complaint._id}/status`, { status }),
    refresh,
  );
  const comment = useMutate((body) => post(`/complaints/${complaint._id}/comments`, body), {
    ...refresh,
    onSuccess: () => setText(''),
  });
  const options = NEXT_STATUS[complaint.status];

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold">{complaint.title}</h3>
          <p className="text-sm text-ink-500">
            {labelize(complaint.category)} ·{' '}
            {formatAuthor(
              complaint.userName || complaint.userId?.name,
              complaint.userRole || complaint.userId?.role,
            )}{' '}
            {complaint.buildingId?.name ? `(${complaint.buildingId.name})` : ''} ·{' '}
            {formatDateTime(complaint.createdAt)}
          </p>
        </div>
        <StatusBadge status={complaint.status} />
      </div>
      <p className="mt-2 text-ink-700">{complaint.description}</p>
      {complaint.comments.length > 0 && (
        <ul className="mt-3 space-y-2 border-l-2 border-brand-200 pl-3 text-sm">
          {complaint.comments.map((c, i) => (
            <li key={i}>
              <strong>{commentAuthor(c)}:</strong> {c.text}
            </li>
          ))}
        </ul>
      )}
      <FormError error={error} />
      {isSecretary && options.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {options.map((s) => (
            <Button
              key={s}
              variant="secondary"
              loading={move.isPending}
              onClick={() => move.mutate(s)}
            >
              Mark {labelize(s)}
            </Button>
          ))}
        </div>
      )}
      {complaint.status !== 'CLOSED' && (
        <form
          className="mt-3 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) comment.mutate({ text: text.trim() });
          }}
        >
          <div className="min-w-[200px] flex-1">
            <Field label="Add a comment" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <Button type="submit" variant="secondary" loading={comment.isPending}>
            Comment
          </Button>
        </form>
      )}
    </Card>
  );
}

export default function ComplaintsPage() {
  const { role } = useAuth();
  const query = useGet(['complaints'], '/complaints');
  return (
    <>
      <PageHeader
        title="Complaints"
        subtitle={
          role === 'SECRETARY'
            ? 'Track and resolve resident complaints.'
            : 'View, discuss and report society complaints.'
        }
      />
      {role === 'MEMBER' && <NewComplaint />}
      <Async
        query={query}
        empty={<EmptyState title="No complaints" hint="Everything is running smoothly." />}
      >
        {(list) => (
          <div className="space-y-4">
            {list.map((c) => (
              <ComplaintCard key={c._id} complaint={c} isSecretary={role === 'SECRETARY'} />
            ))}
          </div>
        )}
      </Async>
    </>
  );
}
