import { useState } from 'react';
import { errorMessage, post } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useGetPage, useMutate } from '../../hooks/useApi';
import { formatDate, formatDateTime } from '../../lib/format';
import BuildingPicker from '../../components/BuildingPicker';
import {
  Async,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  FormError,
  PageHeader,
  Select,
  Textarea,
} from '../../components/ui';

const blank = { title: '', body: '', kind: 'NOTICE', eventDate: '', buildingIds: [] };

export function validateAnnouncement(f) {
  const errors = {};
  if (f.title.trim().length < 3) errors.title = 'Title must be at least 3 characters';
  if (f.body.trim().length < 3) errors.body = 'Write the notice';
  if (f.kind === 'EVENT' && !f.eventDate) errors.eventDate = 'Pick the event date';
  return errors;
}

function PostForm() {
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [sent, setSent] = useState('');
  const post_ = useMutate((body) => post('/announcements', body), {
    invalidate: [['announcements']],
    onSuccess: (r) => {
      setForm(blank);
      setApiError('');
      setSent(
        `Posted. Notified ${r.delivery.inApp} resident(s) - ${r.delivery.emailed} email, ${r.delivery.pushed} push.`,
      );
    },
    onError: (e) => setApiError(errorMessage(e)),
  });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = (e) => {
    e.preventDefault();
    const found = validateAnnouncement(form);
    setErrors(found);
    setSent('');
    if (Object.keys(found).length) return;
    post_.mutate({
      title: form.title.trim(),
      body: form.body.trim(),
      kind: form.kind,
      ...(form.kind === 'EVENT' ? { eventDate: new Date(form.eventDate).toISOString() } : {}),
      ...(form.buildingIds.length ? { buildingIds: form.buildingIds } : {}),
    });
  };

  return (
    <Card className="mb-6">
      <form onSubmit={submit} noValidate className="space-y-4">
        <h2 className="text-lg font-bold">Post a notice or event</h2>
        <FormError error={apiError} />
        {sent && (
          <p
            role="status"
            className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800"
          >
            {sent}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title" value={form.title} error={errors.title} onChange={set('title')} />
          <Select label="Type" value={form.kind} onChange={set('kind')}>
            <option value="NOTICE">Notice</option>
            <option value="EVENT">Event</option>
          </Select>
          {form.kind === 'EVENT' && (
            <Field
              label="Event date & time"
              type="datetime-local"
              value={form.eventDate}
              error={errors.eventDate}
              onChange={set('eventDate')}
            />
          )}
        </div>
        <Textarea label="Message" value={form.body} error={errors.body} onChange={set('body')} />
        <BuildingPicker
          label="Send to"
          value={form.buildingIds}
          onChange={(buildingIds) => setForm({ ...form, buildingIds })}
        />
        <Button type="submit" loading={post_.isPending}>
          Post & notify
        </Button>
      </form>
    </Card>
  );
}

export default function AnnouncementsPage() {
  const { role } = useAuth();
  const query = useGetPage(['announcements'], '/announcements', { limit: 30 });
  return (
    <>
      <PageHeader title="Notice board" subtitle="Notices and events from your society." />
      {role === 'SECRETARY' && <PostForm />}
      <Async query={query} empty={<EmptyState title="No notices yet" />}>
        {({ items }) => (
          <div className="space-y-4">
            {items.map((a) => (
              <Card key={a._id}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={a.kind === 'EVENT' ? 'amber' : 'blue'}>
                    {a.kind === 'EVENT' ? 'Event' : 'Notice'}
                  </Badge>
                  {a.buildingIds?.length > 0 && (
                    <Badge>Building {a.buildingIds.map((b) => b.name).join(', ')}</Badge>
                  )}
                  <span className="text-xs text-ink-500">{formatDateTime(a.createdAt)}</span>
                </div>
                <h3 className="mt-2 text-lg font-bold">{a.title}</h3>
                {a.eventDate && (
                  <p className="text-sm font-semibold text-marigold-600">
                    On {formatDate(a.eventDate)}
                  </p>
                )}
                <p className="mt-2 whitespace-pre-line text-ink-700">{a.body}</p>
              </Card>
            ))}
          </div>
        )}
      </Async>
    </>
  );
}
