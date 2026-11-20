import { useState } from 'react';
import { errorMessage, patch, post } from '../../lib/api';
import { enablePush, isPushSupported } from '../../lib/push';
import { useGet, useMutate } from '../../hooks/useApi';
import { formatDateTime } from '../../lib/format';
import { Async, Button, Card, EmptyState, FormError, PageHeader } from '../../components/ui';

export default function NotificationsPage() {
  const [pushState, setPushState] = useState('');
  const [error, setError] = useState('');
  const query = useGet(['notifications'], '/notifications', { limit: 50 });
  const markOne = useMutate((id) => patch(`/notifications/${id}/read`), {
    invalidate: [['notifications']],
  });
  const markAll = useMutate(() => post('/notifications/read-all'), {
    invalidate: [['notifications']],
  });

  const turnOnPush = async () => {
    setError('');
    try {
      await enablePush();
      setPushState('Push notifications are on for this device.');
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <>
      <PageHeader
        title="Notifications"
        subtitle="Everything addressed to you."
        actions={
          <>
            {isPushSupported() && (
              <Button variant="secondary" onClick={turnOnPush}>
                Enable push alerts
              </Button>
            )}
            <Button variant="secondary" onClick={() => markAll.mutate()}>
              Mark all as read
            </Button>
          </>
        }
      />
      <FormError error={error} />
      {pushState && (
        <p role="status" className="mb-4 text-sm text-emerald-700">
          {pushState}
        </p>
      )}
      <Async query={query} empty={<EmptyState title="You are all caught up" />}>
        {({ items, unread }) => (
          <>
            <p className="mb-3 text-sm text-ink-500">{unread} unread</p>
            <div className="space-y-3">
              {items.map((n) => (
                <Card
                  key={n._id}
                  className={`!p-4 ${n.readAt ? 'opacity-70' : 'border-l-4 border-l-marigold-500'}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-bold">{n.title}</p>
                      {n.body && <p className="text-sm text-ink-700">{n.body}</p>}
                      <p className="mt-1 text-xs text-ink-500">{formatDateTime(n.createdAt)}</p>
                    </div>
                    {!n.readAt && (
                      <Button variant="ghost" onClick={() => markOne.mutate(n._id)}>
                        Mark read
                      </Button>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          </>
        )}
      </Async>
    </>
  );
}
