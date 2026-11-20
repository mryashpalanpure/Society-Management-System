import { useState } from 'react';
import { errorMessage, post } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useGet, useMutate } from '../../hooks/useApi';
import { formatDateTime } from '../../lib/format';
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
} from '../../components/ui';

function PollCard({ poll }) {
  const [choice, setChoice] = useState('');
  const [error, setError] = useState('');
  const vote = useMutate((optionId) => post(`/polls/${poll._id}/vote`, { optionId }), {
    invalidate: [['polls']],
    onError: (e) => setError(errorMessage(e)),
  });
  const canVote = !poll.closed && !poll.myVote;

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-bold">{poll.question}</h3>
        <Badge tone={poll.closed ? 'gray' : 'green'}>
          {poll.closed ? 'Closed' : `Closes ${formatDateTime(poll.closesAt)}`}
        </Badge>
      </div>
      <ul className="mt-4 space-y-3">
        {poll.options.map((o) => {
          const pct = poll.totalVotes ? Math.round((o.votes / poll.totalVotes) * 100) : 0;
          return (
            <li key={o._id}>
              <label className="flex cursor-pointer items-center justify-between gap-3 text-sm font-semibold">
                <span className="flex items-center gap-2">
                  {canVote && (
                    <input
                      type="radio"
                      name={`poll-${poll._id}`}
                      value={o._id}
                      checked={choice === o._id}
                      onChange={() => setChoice(o._id)}
                    />
                  )}
                  {o.text}
                  {poll.myVote === o._id && <Badge tone="green">Your vote</Badge>}
                </span>
                <span>
                  {o.votes} ({pct}%)
                </span>
              </label>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-ink-100">
                <div className="h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
      <FormError error={error} />
      {canVote && (
        <Button
          className="mt-4"
          disabled={!choice}
          loading={vote.isPending}
          onClick={() => vote.mutate(choice)}
        >
          Cast my vote
        </Button>
      )}
      <p className="mt-3 text-xs text-ink-500">{poll.totalVotes} vote(s) so far</p>
    </Card>
  );
}

function NewPoll() {
  const [form, setForm] = useState({
    question: '',
    options: ['', ''],
    closesAt: '',
    buildingIds: [],
  });
  const [error, setError] = useState('');
  const create = useMutate((body) => post('/polls', body), {
    invalidate: [['polls']],
    onSuccess: () => setForm({ question: '', options: ['', ''], closesAt: '', buildingIds: [] }),
    onError: (e) => setError(errorMessage(e)),
  });
  const setOption = (i, value) =>
    setForm({ ...form, options: form.options.map((o, idx) => (idx === i ? value : o)) });

  const submit = (e) => {
    e.preventDefault();
    const options = form.options.map((o) => o.trim()).filter(Boolean);
    if (form.question.trim().length < 5) return setError('Write the poll question');
    if (options.length < 2) return setError('Add at least two options');
    if (!form.closesAt) return setError('Pick when the poll closes');
    setError('');
    return create.mutate({
      question: form.question.trim(),
      options,
      closesAt: new Date(form.closesAt).toISOString(),
      ...(form.buildingIds.length ? { buildingIds: form.buildingIds } : {}),
    });
  };

  return (
    <Card className="mb-6">
      <form onSubmit={submit} noValidate className="space-y-4">
        <h2 className="text-lg font-bold">Start a poll</h2>
        <FormError error={error} />
        <Field
          label="Question"
          value={form.question}
          onChange={(e) => setForm({ ...form, question: e.target.value })}
        />
        {form.options.map((o, i) => (
          <Field
            key={i}
            label={`Option ${i + 1}`}
            value={o}
            onChange={(e) => setOption(i, e.target.value)}
          />
        ))}
        {form.options.length < 6 && (
          <Button
            variant="secondary"
            onClick={() => setForm({ ...form, options: [...form.options, ''] })}
          >
            + Add option
          </Button>
        )}
        <Field
          label="Closes at"
          type="datetime-local"
          value={form.closesAt}
          onChange={(e) => setForm({ ...form, closesAt: e.target.value })}
        />
        <BuildingPicker
          label="Open to"
          value={form.buildingIds}
          onChange={(buildingIds) => setForm({ ...form, buildingIds })}
        />
        <Button type="submit" loading={create.isPending}>
          Publish poll
        </Button>
      </form>
    </Card>
  );
}

export default function PollsPage() {
  const { role } = useAuth();
  const query = useGet(['polls'], '/polls');
  return (
    <>
      <PageHeader title="Polls" subtitle="Decide together - one vote per flat resident." />
      {role === 'SECRETARY' && <NewPoll />}
      <Async query={query} empty={<EmptyState title="No polls right now" />}>
        {(list) => (
          <div className="space-y-4">
            {list.map((p) => (
              <PollCard key={p._id} poll={p} />
            ))}
          </div>
        )}
      </Async>
    </>
  );
}
