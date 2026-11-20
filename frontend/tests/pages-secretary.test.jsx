import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/api', async () => {
  const { mockApiModule } = await import('./mockApi');
  return mockApiModule();
});
import * as api from '../src/lib/api';
import SocietiesPage from '../src/features/admin/SocietiesPage';
import DashboardPage from '../src/features/secretary/DashboardPage';
import MembersPage from '../src/features/secretary/MembersPage';
import BuildingsPage from '../src/features/secretary/BuildingsPage';
import CollectionsPage, { validateCollection } from '../src/features/secretary/CollectionsPage';
import CollectionDetailPage from '../src/features/secretary/CollectionDetailPage';
import DefaultersPage from '../src/features/secretary/DefaultersPage';
import ExpensesPage, { validateExpense } from '../src/features/secretary/ExpensesPage';
import SettingsPage, { validateBank } from '../src/features/secretary/SettingsPage';
import AuditPage from '../src/features/secretary/AuditPage';
import { apiError, page, renderWithProviders, routeApi } from './utils';

const member = (over = {}) => ({
  _id: 'm1',
  name: 'Aarav Sharma',
  email: 'aarav@example.com',
  mobile: '9876543210',
  mobileVerified: true,
  status: 'PENDING',
  building: 'A1',
  flat: '101',
  family: { headName: 'Aarav Sharma', members: [{ name: 'Meera', age: 34, relation: 'Wife' }] },
  emergencyContact: { name: 'Ravi', relation: 'Brother', mobile: '9123456780' },
  ...over,
});
const collection = (over = {}) => ({
  _id: 'c1',
  title: 'Monthly Maintenance',
  type: 'MAINTENANCE',
  amount: 1500,
  dueDate: '2026-12-01T00:00:00Z',
  stats: {
    total: 4,
    collectedAmount: 3000,
    byStatus: { PENDING: 1, SUBMITTED: 1, PAID: 2, REJECTED: 0, OVERDUE: 0 },
  },
  ...over,
});

describe('platform admin: societies', () => {
  const society = {
    _id: 's1',
    name: 'Sunrise CHS',
    address: '1 Road',
    city: 'Pune',
    status: 'PENDING',
    createdAt: '2026-01-01',
    secretary: { name: 'Sec', email: 'sec@x.com', mobile: '9876543210' },
  };

  it('approves a pending society', async () => {
    routeApi(api, { '/admin/societies': [society], 'PATCH /admin/societies/s1/status': {} });
    renderWithProviders(<SocietiesPage />, { role: 'PLATFORM_ADMIN' });
    expect(await screen.findByText('Sunrise CHS')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/admin/societies/s1/status', { status: 'APPROVED' }),
    );
  });

  it('needs a reason to reject', async () => {
    routeApi(api, { '/admin/societies': [society], 'PATCH /admin/societies/s1/status': {} });
    const user = userEvent.setup();
    renderWithProviders(<SocietiesPage />, { role: 'PLATFORM_ADMIN' });
    await user.click(await screen.findByRole('button', { name: 'Reject' }));
    await user.click(screen.getByRole('button', { name: 'Confirm reject' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Give a reason');
    expect(api.patch).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Reason for rejection'), 'Fake documents');
    await user.click(screen.getByRole('button', { name: 'Confirm reject' }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/admin/societies/s1/status', {
        status: 'REJECTED',
        reason: 'Fake documents',
      }),
    );
  });

  it('switches the status filter and shows empty / rejected states', async () => {
    routeApi(api, {
      '/admin/societies': (p) =>
        p.status === 'REJECTED'
          ? [{ ...society, status: 'REJECTED', rejectionReason: 'Fake' }]
          : [],
    });
    const user = userEvent.setup();
    renderWithProviders(<SocietiesPage />, { role: 'PLATFORM_ADMIN' });
    expect(await screen.findByText('No pending societies')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Rejected' }));
    expect(await screen.findByText('Reason: Fake')).toBeInTheDocument();
  });
});

describe('secretary dashboard', () => {
  it('summarises approvals, verifications, dues and balance', async () => {
    routeApi(api, {
      '/members': page([], { total: 3 }),
      '/collections': [collection()],
      '/collections/defaulters': [{ flatId: 'f' }, { flatId: 'g' }],
      '/reports/monthly': { closingBalance: 50000, net: 12000 },
    });
    renderWithProviders(<DashboardPage />);
    expect(await screen.findByText('Monthly Maintenance')).toBeInTheDocument();
    expect(screen.getByText('Residents awaiting approval').nextSibling).toHaveTextContent('3');
    expect(screen.getByText('Payments to verify').nextSibling).toHaveTextContent('1');
    expect(screen.getByText('Flats with dues').nextSibling).toHaveTextContent('2');
    expect(screen.getByText(/50,000/)).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
    expect(screen.getByText('2 of 4 flats paid (50%)')).toBeInTheDocument();
  });

  it('shows an empty state for new societies', async () => {
    routeApi(api, {
      '/members': page([]),
      '/collections': [],
      '/collections/defaulters': [],
      '/reports/monthly': { closingBalance: 0, net: 0 },
    });
    renderWithProviders(<DashboardPage />);
    expect(await screen.findByText('No collections yet')).toBeInTheDocument();
  });
});

describe('residents (approval queue)', () => {
  it('shows full family and emergency details, approves', async () => {
    routeApi(api, { '/members': page([member()]), 'PATCH /members/m1/review': {} });
    renderWithProviders(<MembersPage />);
    expect(await screen.findByText('Aarav Sharma')).toBeInTheDocument();
    expect(screen.getByText('Mobile verified')).toBeInTheDocument();
    expect(screen.getByText(/Meera \(34, Wife\)/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '9123456780' })).toHaveAttribute(
      'href',
      'tel:9123456780',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/members/m1/review', { decision: 'APPROVE' }),
    );
  });

  it('rejection requires a reason', async () => {
    routeApi(api, { '/members': page([member()]), 'PATCH /members/m1/review': {} });
    const user = userEvent.setup();
    renderWithProviders(<MembersPage />);
    await user.click(await screen.findByRole('button', { name: 'Reject' }));
    await user.click(screen.getByRole('button', { name: 'Confirm reject' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Give a reason for rejecting');
    await user.type(screen.getByLabelText('Reason for rejecting'), 'Not a resident');
    await user.click(screen.getByRole('button', { name: 'Confirm reject' }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/members/m1/review', {
        decision: 'REJECT',
        reason: 'Not a resident',
      }),
    );
  });

  it('shows API errors from a failed review', async () => {
    routeApi(api, { '/members': page([member()]) });
    api.patch.mockRejectedValueOnce(apiError('This member was already reviewed', 409));
    renderWithProviders(<MembersPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('This member was already reviewed')).toBeInTheDocument();
  });

  it('filters by tab, searches and paginates', async () => {
    routeApi(api, {
      '/members': (p) =>
        page(
          p.status === 'ACTIVE'
            ? [
                member({
                  _id: 'm2',
                  status: 'ACTIVE',
                  name: 'Active One',
                  rejectionReason: undefined,
                }),
              ]
            : [member()],
          { total: 25, totalPages: 3, page: p.page },
        ),
    });
    const user = userEvent.setup();
    renderWithProviders(<MembersPage />);
    await screen.findByText('Aarav Sharma');
    await user.click(screen.getByRole('tab', { name: 'Active' }));
    expect(await screen.findByText('Active One')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument(); // no actions on active members
    await user.type(screen.getByLabelText('Search'), 'sharma');
    await waitFor(() =>
      expect(api.getPage).toHaveBeenLastCalledWith(
        '/members',
        expect.objectContaining({ q: 'sharma', status: 'ACTIVE', page: 1 }),
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(api.getPage).toHaveBeenLastCalledWith(
        '/members',
        expect.objectContaining({ page: 2 }),
      ),
    );
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
  });

  it('shows rejected reasons and an empty state', async () => {
    routeApi(api, {
      '/members': (p) =>
        p.status === 'REJECTED'
          ? page([member({ status: 'REJECTED', rejectionReason: 'Duplicate' })])
          : page([]),
    });
    const user = userEvent.setup();
    renderWithProviders(<MembersPage />);
    expect(await screen.findByText('No pending residents')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Rejected' }));
    expect(await screen.findByText('Rejected: Duplicate')).toBeInTheDocument();
  });
});

describe('buildings & flats', () => {
  it('creates a building (validates the name first)', async () => {
    routeApi(api, {
      '/buildings': [{ _id: 'b1', name: 'A1', flatCount: 12 }],
      'POST /buildings': {},
    });
    const user = userEvent.setup();
    renderWithProviders(<BuildingsPage />);
    expect(await screen.findByText('Building A1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add building' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Building name is required');
    await user.type(screen.getByLabelText('Building name'), 'A2');
    await user.type(screen.getByLabelText('Floors (optional)'), '4');
    await user.click(screen.getByRole('button', { name: 'Add building' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/buildings', { name: 'A2', floors: 4 }),
    );
  });

  it('generates flats and reports how many were added', async () => {
    routeApi(api, {
      '/buildings': [{ _id: 'b1', name: 'A1', flatCount: 2 }],
      '/buildings/b1/flats': [
        { _id: 'f1', number: '101', occupied: true },
        { _id: 'f2', number: '102', occupied: false },
      ],
      'POST /buildings/b1/flats': { added: 10, skipped: 2 },
    });
    const user = userEvent.setup();
    renderWithProviders(<BuildingsPage />);
    await user.click(await screen.findByRole('button', { name: 'Manage flats' }));
    expect(await screen.findByTitle('Occupied')).toHaveTextContent('101');
    expect(screen.getByTitle('Vacant')).toHaveTextContent('102');
    await user.click(screen.getByRole('button', { name: 'Generate flats' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      '10 flat(s) added, 2 already existed.',
    );
    expect(api.post).toHaveBeenCalledWith('/buildings/b1/flats', { floors: 3, flatsPerFloor: 4 });
    await user.click(screen.getByRole('button', { name: 'Hide flats' }));
    expect(screen.queryByRole('button', { name: 'Generate flats' })).not.toBeInTheDocument();
  });

  it('shows the empty state and API errors', async () => {
    routeApi(api, { '/buildings': [] });
    api.post.mockRejectedValueOnce(
      apiError('A record with the same unique value already exists', 409),
    );
    const user = userEvent.setup();
    renderWithProviders(<BuildingsPage />);
    expect(await screen.findByText('No buildings yet')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Building name'), 'A1');
    await user.click(screen.getByRole('button', { name: 'Add building' }));
    expect(await screen.findByText(/already exists/)).toBeInTheDocument();
  });
});

describe('collections', () => {
  it('validateCollection helper', () => {
    expect(validateCollection({ title: 'ab', amount: '0', dueDate: '' })).toEqual({
      title: expect.any(String),
      amount: expect.any(String),
      dueDate: expect.any(String),
    });
    expect(
      validateCollection({ title: 'Maintenance', amount: '1500', dueDate: '2026-12-01' }),
    ).toEqual({});
  });

  it('lists collections with progress', async () => {
    routeApi(api, { '/collections': [collection()], '/buildings': [] });
    renderWithProviders(<CollectionsPage />);
    expect(await screen.findByText('Monthly Maintenance')).toBeInTheDocument();
    expect(screen.getByText(/Collected/)).toHaveTextContent('3,000');
    expect(screen.getByRole('link')).toHaveAttribute('href', '/collections/c1');
  });

  it('validates then creates a collection for selected buildings', async () => {
    routeApi(api, {
      '/collections': [],
      '/buildings': [
        { _id: 'b1', name: 'A1' },
        { _id: 'b2', name: 'A2' },
      ],
      'POST /collections': {},
    });
    const user = userEvent.setup();
    renderWithProviders(<CollectionsPage />);
    await user.click(await screen.findByRole('button', { name: 'New collection' }));
    await user.click(screen.getByRole('button', { name: 'Create & notify residents' }));
    expect(screen.getByText('Title must be at least 3 characters')).toBeInTheDocument();
    expect(screen.getByText('Enter an amount greater than 0')).toBeInTheDocument();
    expect(screen.getByText('Pick a due date')).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Title'), 'Ganesh chanda');
    await user.selectOptions(screen.getByLabelText('Type'), 'FESTIVAL');
    await user.type(screen.getByLabelText('Amount per flat (₹)'), '501');
    await user.type(screen.getByLabelText('Due date'), '2026-12-25');
    await user.click(await screen.findByLabelText('Building A2'));
    await user.click(screen.getByRole('button', { name: 'Create & notify residents' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/collections',
        expect.objectContaining({
          title: 'Ganesh chanda',
          type: 'FESTIVAL',
          amount: 501,
          buildingIds: ['b2'],
        }),
      ),
    );
    await waitFor(() => expect(screen.queryByLabelText('Title')).not.toBeInTheDocument()); // form closes
  });

  it('shows the server error when creation fails', async () => {
    routeApi(api, { '/collections': [], '/buildings': [] });
    api.post.mockRejectedValueOnce(
      apiError('No flats found for the selected buildings. Add flats first.'),
    );
    const user = userEvent.setup();
    renderWithProviders(<CollectionsPage />);
    await user.click(await screen.findByRole('button', { name: 'New collection' }));
    await user.type(screen.getByLabelText('Title'), 'Repair fund');
    await user.type(screen.getByLabelText('Amount per flat (₹)'), '100');
    await user.type(screen.getByLabelText('Due date'), '2026-12-25');
    await user.click(screen.getByRole('button', { name: 'Create & notify residents' }));
    expect(await screen.findByText(/No flats found/)).toBeInTheDocument();
  });
});

describe('collection detail & payment verification', () => {
  const payments = [
    {
      _id: 'p1',
      building: 'A1',
      flat: '101',
      resident: 'Aarav',
      amount: 1500,
      status: 'SUBMITTED',
      utr: 'UTR123456789',
      method: 'UPI',
      submittedAt: '2026-11-10T10:00:00Z',
      screenshotKey: 's1/payments/a.png',
    },
    {
      _id: 'p2',
      building: 'A1',
      flat: '102',
      resident: null,
      amount: 1500,
      status: 'REJECTED',
      rejectionReason: 'Blurry',
    },
  ];
  const routes = (extra = {}) => ({
    '/collections/c1': { ...collection(), paymentInfo: {} },
    '/collections/c1/payments': (p) =>
      p?.status ? payments.filter((x) => x.status === p.status) : payments,
    'PATCH /payments/p1/verify': {},
    ...extra,
  });
  const open = () =>
    renderWithProviders(<CollectionDetailPage />, {
      path: '/collections/:id',
      route: '/collections/c1',
    });

  it('lists payments with status counts and filters', async () => {
    routeApi(api, routes());
    const user = userEvent.setup();
    open();
    expect(await screen.findByRole('heading', { name: 'Monthly Maintenance' })).toBeInTheDocument();
    expect(screen.getByText('A1-101', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Rejected: Blurry')).toBeInTheDocument();
    expect(screen.getByText('· no resident yet')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Filter by status'), 'REJECTED');
    await waitFor(() => expect(screen.queryByText(/UTR/)).not.toBeInTheDocument());
    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith('/collections/c1/payments', { status: 'REJECTED' }),
    );
  });

  it('approves a submitted payment after reviewing the proof', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:proof');
    api.fetchBlob.mockResolvedValue(new Blob(['x'], { type: 'image/png' }));
    routeApi(api, routes());
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: 'Review' }));
    expect(screen.getByText('UTR123456789')).toBeInTheDocument();
    expect(await screen.findByAltText('Payment proof for flat 101')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/payments/p1/verify', { decision: 'APPROVED' }),
    );
  });

  it('rejecting needs a reason of at least 3 characters', async () => {
    api.fetchBlob.mockResolvedValue(new Blob(['x'], { type: 'image/png' }));
    URL.createObjectURL = vi.fn(() => 'blob:proof');
    routeApi(api, routes());
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: 'Review' }));
    await user.click(screen.getByRole('button', { name: 'Reject' }));
    await user.click(screen.getByRole('button', { name: 'Confirm reject' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Give a short reason');
    await user.type(screen.getByLabelText('Reason for rejecting'), 'Amount does not match');
    await user.click(screen.getByRole('button', { name: 'Confirm reject' }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/payments/p1/verify', {
        decision: 'REJECTED',
        reason: 'Amount does not match',
      }),
    );
  });

  it('exports CSV and reports export errors', async () => {
    routeApi(api, routes());
    const user = userEvent.setup();
    open();
    api.downloadFile.mockResolvedValueOnce(undefined);
    await user.click(await screen.findByRole('button', { name: 'Export CSV' }));
    expect(api.downloadFile).toHaveBeenCalledWith('/collections/c1/export', 'collection.csv');
    api.downloadFile.mockRejectedValueOnce(apiError('Export failed', 500));
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(await screen.findByText('Export failed')).toBeInTheDocument();
  });
});

describe('defaulters', () => {
  it('shows dues per flat with a call link', async () => {
    routeApi(api, {
      '/collections/defaulters': [
        {
          flatId: 'f1',
          building: 'A1',
          flat: '104',
          resident: 'Rohan',
          mobile: '9876500001',
          totalDue: 2001,
          items: [
            {
              paymentId: 'p1',
              collection: 'Maintenance',
              amount: 1500,
              dueDate: '2026-10-01',
              status: 'OVERDUE',
            },
            {
              paymentId: 'p2',
              collection: 'Chanda',
              amount: 501,
              dueDate: '2026-10-05',
              status: 'OVERDUE',
            },
          ],
        },
      ],
    });
    renderWithProviders(<DefaultersPage />);
    expect(await screen.findByText('A1-104')).toBeInTheDocument();
    expect(screen.getByText(/2,001/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Call 9876500001' })).toHaveAttribute(
      'href',
      'tel:9876500001',
    );
    expect(screen.getAllByText('Overdue')).toHaveLength(2);
  });
  it('celebrates when nobody owes anything', async () => {
    routeApi(api, { '/collections/defaulters': [] });
    renderWithProviders(<DefaultersPage />);
    expect(await screen.findByText(/Everyone is up to date/)).toBeInTheDocument();
  });
});

describe('expenses', () => {
  it('validateExpense helper (including 5 MB file limit)', () => {
    const big = { size: 6 * 1024 * 1024 };
    expect(validateExpense({ title: 'x', amount: '-1', spentOn: '' }, big)).toEqual({
      title: expect.any(String),
      amount: expect.any(String),
      spentOn: expect.any(String),
      file: expect.any(String),
    });
    expect(
      validateExpense(
        { title: 'Lift AMC', amount: '500', spentOn: '2026-11-01' },
        { size: 5 * 1024 * 1024 },
      ),
    ).toEqual({});
  });

  it('records an expense with a bill (multipart) and lists it', async () => {
    routeApi(api, {
      '/expenses': page([
        {
          _id: 'e1',
          title: 'Lift repair',
          category: 'REPAIRS',
          amount: 2500,
          spentOn: '2026-11-02T00:00:00Z',
          notes: 'Annual',
        },
      ]),
      'POST /expenses': {},
    });
    const user = userEvent.setup();
    renderWithProviders(<ExpensesPage />);
    expect(await screen.findByText('Lift repair')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Record expense' }));
    expect(screen.getByText('Title must be at least 3 characters')).toBeInTheDocument();
    await user.type(screen.getByLabelText('What was it for?'), 'Housekeeping');
    await user.type(screen.getByLabelText('Amount (₹)'), '900');
    await user.type(screen.getByLabelText('Date'), '2026-11-05');
    await user.upload(
      screen.getByLabelText(/Bill/),
      new File(['x'], 'bill.png', { type: 'image/png' }),
    );
    await user.click(screen.getByRole('button', { name: 'Record expense' }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    const [url, form] = api.post.mock.calls[0];
    expect(url).toBe('/expenses');
    expect(form.get('title')).toBe('Housekeeping');
    expect(form.get('amount')).toBe('900');
    expect(form.get('bill')).toBeInstanceOf(File);
  });

  it('deletes an expense and hides the form in read-only mode', async () => {
    routeApi(api, {
      '/expenses': page([
        {
          _id: 'e1',
          title: 'Lift repair',
          category: 'REPAIRS',
          amount: 2500,
          spentOn: '2026-11-02T00:00:00Z',
        },
      ]),
      'DELETE /expenses/e1': {},
    });
    const user = userEvent.setup();
    const { unmount } = renderWithProviders(<ExpensesPage />);
    await user.click(await screen.findByRole('button', { name: 'Delete Lift repair' }));
    await waitFor(() => expect(api.del).toHaveBeenCalledWith('/expenses/e1'));
    unmount();
    renderWithProviders(<ExpensesPage readOnly />);
    await screen.findByText('Lift repair');
    expect(screen.queryByRole('button', { name: 'Record expense' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Delete/ })).not.toBeInTheDocument();
  });

  it('empty state and API error', async () => {
    routeApi(api, { '/expenses': page([]) });
    api.post.mockRejectedValueOnce(apiError('Only JPG, PNG, WEBP or PDF files are allowed'));
    const user = userEvent.setup();
    renderWithProviders(<ExpensesPage />);
    expect(await screen.findByText('No expenses recorded')).toBeInTheDocument();
    await user.type(screen.getByLabelText('What was it for?'), 'Housekeeping');
    await user.type(screen.getByLabelText('Amount (₹)'), '900');
    await user.type(screen.getByLabelText('Date'), '2026-11-05');
    await user.click(screen.getByRole('button', { name: 'Record expense' }));
    expect(await screen.findByText(/Only JPG, PNG/)).toBeInTheDocument();
  });
});

describe('bank details & UPI', () => {
  it('validateBank helper', () => {
    expect(
      Object.keys(
        validateBank({
          accountName: '',
          accountNumber: '123',
          ifsc: 'bad',
          bankName: '',
          upiId: 'nope',
        }),
      ).sort(),
    ).toEqual(['accountName', 'accountNumber', 'bankName', 'ifsc', 'upiId']);
    expect(
      validateBank({
        accountName: 'Prayosha CHS',
        accountNumber: '123456789012',
        ifsc: 'SBIN0001234',
        bankName: 'SBI',
        upiId: 'prayosha@sbi',
      }),
    ).toEqual({});
    expect(
      validateBank({
        accountName: 'Prayosha CHS',
        accountNumber: '123456789',
        ifsc: 'sbin0001234',
        bankName: 'SBI',
      }),
    ).toEqual({});
  });

  it('prefills, validates and saves (multipart with QR)', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:qr');
    api.fetchBlob.mockResolvedValue(new Blob(['x'], { type: 'image/png' }));
    routeApi(api, {
      '/society': {
        bankDetails: {
          accountName: 'Prayosha CHS',
          accountNumber: '123456789012',
          ifsc: 'SBIN0001234',
          bankName: 'SBI',
          upiId: 'prayosha@sbi',
        },
        upiQrKey: 's1/qr/q.png',
      },
      'PUT /society/bank-details': {},
    });
    const user = userEvent.setup();
    renderWithProviders(<SettingsPage />);
    expect(await screen.findByDisplayValue('Prayosha CHS')).toBeInTheDocument();
    expect(await screen.findByAltText('Society UPI QR code')).toBeInTheDocument();
    await user.clear(screen.getByLabelText('IFSC code'));
    await user.type(screen.getByLabelText('IFSC code'), 'bad');
    await user.click(screen.getByRole('button', { name: 'Save payment details' }));
    expect(screen.getByText(/valid IFSC/)).toBeInTheDocument();
    expect(api.put).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('IFSC code'));
    await user.type(screen.getByLabelText('IFSC code'), 'hdfc0001234');
    await user.upload(
      screen.getByLabelText(/QR code image/),
      new File(['x'], 'qr.png', { type: 'image/png' }),
    );
    await user.click(screen.getByRole('button', { name: 'Save payment details' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Saved');
    const form = api.put.mock.calls[0][1];
    expect(form.get('ifsc')).toBe('HDFC0001234');
    expect(form.get('qr')).toBeInstanceOf(File);
  });

  it('shows save errors', async () => {
    routeApi(api, {
      '/society': {
        bankDetails: {
          accountName: 'Prayosha CHS',
          accountNumber: '123456789012',
          ifsc: 'SBIN0001234',
          bankName: 'SBI',
        },
      },
    });
    api.put.mockRejectedValueOnce(apiError('File content does not match its type'));
    const user = userEvent.setup();
    renderWithProviders(<SettingsPage />);
    await screen.findByDisplayValue('Prayosha CHS');
    await user.click(screen.getByRole('button', { name: 'Save payment details' }));
    expect(await screen.findByText('File content does not match its type')).toBeInTheDocument();
  });
});

describe('audit log', () => {
  it('shows entries and paginates', async () => {
    routeApi(api, {
      '/audit-logs': (p) =>
        page(
          [
            {
              _id: `l${p.page}`,
              createdAt: '2026-11-10T10:00:00Z',
              actorName: 'Meenal',
              action: 'PAYMENT_APPROVED',
              meta: { amount: 1500, reason: undefined },
            },
          ],
          { total: 40, totalPages: 2, page: p.page },
        ),
    });
    const user = userEvent.setup();
    renderWithProviders(<AuditPage />);
    const row = await screen.findByRole('row', { name: /Meenal/ });
    expect(within(row).getByText('Payment approved')).toBeInTheDocument();
    expect(within(row).getByText('amount: 1500')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(api.getPage).toHaveBeenLastCalledWith('/audit-logs', { page: 2, limit: 20 }),
    );
  });
  it('empty state', async () => {
    routeApi(api, { '/audit-logs': page([]) });
    renderWithProviders(<AuditPage />);
    expect(await screen.findByText('Nothing logged yet')).toBeInTheDocument();
  });
});
