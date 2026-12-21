import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/api', async () => {
  const { mockApiModule } = await import('./mockApi');
  return mockApiModule();
});
vi.mock('../src/lib/push', () => ({ isPushSupported: vi.fn(), enablePush: vi.fn() }));
import * as api from '../src/lib/api';
import * as push from '../src/lib/push';
import MyPaymentsPage, { validatePaymentForm } from '../src/features/member/MyPaymentsPage';
import ProfilePage from '../src/features/member/ProfilePage';
import AnnouncementsPage, { validateAnnouncement } from '../src/features/shared/AnnouncementsPage';
import ComplaintsPage, { NEXT_STATUS } from '../src/features/shared/ComplaintsPage';
import ReportPage from '../src/features/shared/ReportPage';
import DirectoryPage from '../src/features/shared/DirectoryPage';
import EmergencyPage from '../src/features/shared/EmergencyPage';
import NotificationsPage from '../src/features/shared/NotificationsPage';
import { apiError, makeAuth, page, renderWithProviders, routeApi } from './utils';

const png = (name = 'proof.png', type = 'image/png', size) => {
  const file = new File(['x'], name, { type });
  if (size) Object.defineProperty(file, 'size', { value: size });
  return file;
};

describe('member: my payments', () => {
  const payment = (over = {}) => ({
    _id: 'p1',
    collectionId: { _id: 'c1', title: 'Monthly Maintenance' },
    amount: 1500,
    dueDate: '2026-12-01T00:00:00Z',
    status: 'PENDING',
    ...over,
  });
  const routes = (list, extra = {}) => ({
    '/payments/mine': list,
    '/collections/c1': {
      paymentInfo: {
        bankDetails: {
          accountName: 'Prayosha CHS',
          bankName: 'SBI',
          accountNumber: '123456789012',
          ifsc: 'SBIN0001234',
          upiId: 'prayosha@sbi',
        },
        upiQrKey: 's1/qr/q.png',
      },
    },
    'POST /payments/p1/submit': { _id: 'p1', status: 'PAID', receiptNo: 'RCT-2026-ABC123' },
    ...extra,
  });

  it('validatePaymentForm: UTR + screenshot rules', () => {
    expect(validatePaymentForm({ utr: '', file: null })).toEqual({
      utr: expect.any(String),
      file: 'Attach a screenshot of the payment',
    });
    expect(validatePaymentForm({ utr: 'ABCDEFGH1234', file: png() })).toEqual({});
    expect(
      validatePaymentForm({ utr: 'ABCDEFGH1234', file: png('a.png', 'image/png', 6 * 1024 * 1024) })
        .file,
    ).toMatch(/5 MB/);
    expect(
      validatePaymentForm({ utr: 'ABCDEFGH1234', file: png('a.exe', 'application/x-msdownload') })
        .file,
    ).toMatch(/Only JPG/);
    expect(
      validatePaymentForm({ utr: 'ABCDEFGH1234', file: png('a.pdf', 'application/pdf') }),
    ).toEqual({});
  });

  it('shows bank details + QR, validates, submits proof, marks PAID and offers receipt download', async () => {
    api.fetchBlob.mockResolvedValue(new Blob(['x'], { type: 'image/png' }));
    routeApi(api, routes([payment()]));
    const user = userEvent.setup();
    renderWithProviders(<MyPaymentsPage />, { role: 'MEMBER' });
    await user.click(await screen.findByRole('button', { name: 'Pay now' }));
    expect(await screen.findByText('SBIN0001234')).toBeInTheDocument();
    expect(screen.getByText('prayosha@sbi')).toBeInTheDocument();
    expect(await screen.findByAltText('UPI QR code')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Pay & get receipt' }));
    expect(screen.getByText('Transaction / UTR id is required')).toBeInTheDocument();
    expect(screen.getByText('Attach a screenshot of the payment')).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Transaction / UTR id'), 'UTR123456789');
    await user.selectOptions(screen.getByLabelText('Paid via'), 'BANK_TRANSFER');
    await user.upload(screen.getByLabelText('Payment screenshot'), png());
    await user.click(screen.getByRole('button', { name: 'Pay & get receipt' }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    const [url, form] = api.post.mock.calls[0];
    expect(url).toBe('/payments/p1/submit');
    expect(form.get('utr')).toBe('UTR123456789');
    expect(form.get('method')).toBe('BANK_TRANSFER');
    expect(form.get('screenshot')).toBeInstanceOf(File);

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Payment completed! Receipt RCT-2026-ABC123 is ready to download.',
    );
    expect(screen.getByText('Paid')).toBeInTheDocument();
    api.downloadFile.mockResolvedValueOnce(undefined);
    await user.click(screen.getByRole('button', { name: 'Download receipt' }));
    expect(api.downloadFile).toHaveBeenCalledWith(
      '/payments/p1/receipt',
      'RCT-2026-ABC123.pdf',
    );
  });

  it('shows the API error for a reused UTR', async () => {
    api.fetchBlob.mockResolvedValue(new Blob(['x'], { type: 'image/png' }));
    routeApi(api, routes([payment()]));
    api.post.mockRejectedValueOnce(apiError('This transaction id was already used', 409));
    const user = userEvent.setup();
    renderWithProviders(<MyPaymentsPage />, { role: 'MEMBER' });
    await user.click(await screen.findByRole('button', { name: 'Pay now' }));
    await user.type(await screen.findByLabelText('Transaction / UTR id'), 'UTR123456789');
    await user.upload(screen.getByLabelText('Payment screenshot'), png());
    await user.click(screen.getByRole('button', { name: 'Pay & get receipt' }));
    expect(await screen.findByText('This transaction id was already used')).toBeInTheDocument();
  });

  it('tells members when the secretary has not added bank details yet', async () => {
    routeApi(
      api,
      routes([payment()], {
        '/collections/c1': { paymentInfo: { bankDetails: null, upiQrKey: null } },
      }),
    );
    renderWithProviders(<MyPaymentsPage />, { role: 'MEMBER' });
    await userEvent.click(await screen.findByRole('button', { name: 'Pay now' }));
    expect(await screen.findByText(/has not added payment details/)).toBeInTheDocument();
  });

  it('PAID displays receipt info and offers a receipt download', async () => {
    routeApi(
      api,
      routes([
        payment({ _id: 'p3', status: 'PAID', utr: 'UTRSUBMIT123', receiptNo: 'RCT-2026-0001' }),
      ]),
    );
    const user = userEvent.setup();
    renderWithProviders(<MyPaymentsPage />, { role: 'MEMBER' });
    expect(await screen.findByText(/Receipt RCT-2026-0001/)).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: 'Pay now' })).toHaveLength(0);
    api.downloadFile.mockResolvedValueOnce(undefined);
    await user.click(screen.getByRole('button', { name: 'Download receipt' }));
    expect(api.downloadFile).toHaveBeenCalledWith('/payments/p3/receipt', 'RCT-2026-0001.pdf');
    api.downloadFile.mockRejectedValueOnce(
      apiError('Receipt is available only for paid payments', 409),
    );
    await user.click(screen.getByRole('button', { name: 'Download receipt' }));
    expect(await screen.findByText(/only for paid/)).toBeInTheDocument();
  });

  it('empty state', async () => {
    routeApi(api, routes([]));
    renderWithProviders(<MyPaymentsPage />, { role: 'MEMBER' });
    expect(await screen.findByText('Nothing to pay right now')).toBeInTheDocument();
  });
});

describe('member: my family (profile)', () => {
  it('prefills and saves with validation of mobile and emergency contact', async () => {
    routeApi(api, { 'PATCH /members/me': {} });
    const auth = makeAuth('MEMBER');
    const user = userEvent.setup();
    renderWithProviders(<ProfilePage />, { auth });
    expect(screen.getByLabelText('Mobile number')).toHaveValue('9876543210');
    expect(screen.getByLabelText('Emergency contact name')).toHaveValue('Em');

    await user.clear(screen.getByLabelText('Mobile number'));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.getByText('Mobile number is required')).toBeInTheDocument();
    expect(api.patch).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Mobile number'), '9000000001');
    await user.click(screen.getByRole('button', { name: '+ Add family member' }));
    await user.type(screen.getByLabelText('Member 1 name'), 'Meera');
    await user.type(screen.getByLabelText('Member 1 age'), '33');
    await user.type(screen.getByLabelText('Member 1 relation'), 'Wife');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('status')).toHaveTextContent('saved');
    expect(api.patch).toHaveBeenCalledWith(
      '/members/me',
      expect.objectContaining({
        mobile: '9000000001',
        family: { headName: 'Test User', members: [{ name: 'Meera', age: 33, relation: 'Wife' }] },
      }),
    );
    expect(auth.refresh).toHaveBeenCalled();
  });

  it('shows API errors', async () => {
    api.patch.mockRejectedValueOnce(apiError('Nothing to update'));
    const user = userEvent.setup();
    renderWithProviders(<ProfilePage />, { role: 'MEMBER' });
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Nothing to update')).toBeInTheDocument();
  });
});

describe('notice board', () => {
  const notices = page([
    {
      _id: 'a1',
      title: 'Water tank cleaning',
      body: 'Sunday 8am',
      kind: 'NOTICE',
      createdAt: '2026-11-10T10:00:00Z',
      buildingIds: [],
    },
    {
      _id: 'a2',
      title: 'Diwali get-together',
      body: 'Lawn',
      kind: 'EVENT',
      eventDate: '2026-11-14T00:00:00Z',
      createdAt: '2026-11-11T10:00:00Z',
      buildingIds: [{ _id: 'b1', name: 'A1' }],
    },
  ]);

  it('members read notices but cannot post', async () => {
    routeApi(api, { '/announcements': notices });
    renderWithProviders(<AnnouncementsPage />, { role: 'MEMBER' });
    expect(await screen.findByText('Water tank cleaning')).toBeInTheDocument();
    expect(screen.getByText('Building A1')).toBeInTheDocument();
    expect(screen.getByText('Event')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Post & notify' })).not.toBeInTheDocument();
  });

  it('validateAnnouncement helper', () => {
    expect(validateAnnouncement({ title: '', body: '', kind: 'EVENT', eventDate: '' })).toEqual({
      title: expect.any(String),
      body: expect.any(String),
      eventDate: expect.any(String),
    });
    expect(
      validateAnnouncement({ title: 'Water cut', body: 'Tomorrow', kind: 'NOTICE', eventDate: '' }),
    ).toEqual({});
  });

  it('secretary validates, posts targeted events and sees the delivery summary', async () => {
    routeApi(api, {
      '/announcements': page([]),
      '/buildings': [{ _id: 'b1', name: 'A1' }],
      'POST /announcements': { delivery: { inApp: 12, emailed: 12, pushed: 4 } },
    });
    const user = userEvent.setup();
    renderWithProviders(<AnnouncementsPage />, { role: 'SECRETARY' });
    await user.click(await screen.findByRole('button', { name: 'Post & notify' }));
    expect(screen.getByText('Title must be at least 3 characters')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Title'), 'Holi party');
    await user.type(screen.getByLabelText('Message'), 'Colours in the garden');
    await user.selectOptions(screen.getByLabelText('Type'), 'EVENT');
    await user.click(screen.getByRole('button', { name: 'Post & notify' }));
    expect(screen.getByText('Pick the event date')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Event date & time'), '2026-03-14T10:00');
    await user.click(await screen.findByLabelText('Building A1'));
    await user.click(screen.getByRole('button', { name: 'Post & notify' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Notified 12 resident(s) - 12 email, 4 push.',
    );
    expect(api.post).toHaveBeenCalledWith(
      '/announcements',
      expect.objectContaining({ title: 'Holi party', kind: 'EVENT', buildingIds: ['b1'] }),
    );
  });

  it('shows API errors when posting fails', async () => {
    routeApi(api, { '/announcements': page([]), '/buildings': [] });
    api.post.mockRejectedValueOnce(apiError('One or more buildings are invalid'));
    const user = userEvent.setup();
    renderWithProviders(<AnnouncementsPage />, { role: 'SECRETARY' });
    await user.type(await screen.findByLabelText('Title'), 'Water cut');
    await user.type(screen.getByLabelText('Message'), 'Tomorrow morning');
    await user.click(screen.getByRole('button', { name: 'Post & notify' }));
    expect(await screen.findByText('One or more buildings are invalid')).toBeInTheDocument();
  });
});

describe('complaints', () => {
  const complaint = (over = {}) => ({
    _id: 'k1',
    title: 'Water leakage',
    description: 'Pipe leak in parking',
    category: 'WATER',
    status: 'OPEN',
    createdAt: '2026-11-10T10:00:00Z',
    userId: { name: 'Aarav' },
    buildingId: { name: 'A1' },
    comments: [
      { userName: 'Meenal', userRole: 'SECRETARY', text: 'Plumber informed' },
      { userName: 'Aarav', userRole: 'MEMBER', text: 'Thanks!' },
    ],
    ...over,
  });

  it('transition table matches the backend flow', () => {
    expect(NEXT_STATUS.OPEN).toEqual(['IN_PROGRESS', 'CLOSED']);
    expect(NEXT_STATUS.CLOSED).toEqual([]);
  });

  it('member raises a complaint after validation', async () => {
    routeApi(api, { '/complaints': [], 'POST /complaints': {} });
    const user = userEvent.setup();
    renderWithProviders(<ComplaintsPage />, { role: 'MEMBER' });
    expect(await screen.findByText('No complaints')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    expect(screen.getByText('Give your complaint a short title')).toBeInTheDocument();
    expect(screen.getByText('Describe the problem')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Title'), 'Lift stuck');
    await user.selectOptions(screen.getByLabelText('Category'), 'LIFT');
    await user.type(screen.getByLabelText('What is the problem?'), 'Lift stops on 2nd floor');
    await user.click(screen.getByRole('button', { name: 'Submit complaint' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/complaints', {
        title: 'Lift stuck',
        description: 'Lift stops on 2nd floor',
        category: 'LIFT',
      }),
    );
  });

  it('secretary moves a complaint along the allowed flow only', async () => {
    routeApi(api, { '/complaints': [complaint()], 'PATCH /complaints/k1/status': {} });
    const user = userEvent.setup();
    renderWithProviders(<ComplaintsPage />, { role: 'SECRETARY' });
    expect(await screen.findByText('Water leakage')).toBeInTheDocument();
    expect(screen.getByText('Secretary Meenal:')).toBeInTheDocument();
    expect(screen.getByText('Flat Owner Aarav:')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit complaint' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark Resolved' })).not.toBeInTheDocument(); // OPEN -> RESOLVED is not allowed
    await user.click(screen.getByRole('button', { name: 'Mark In progress' }));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/complaints/k1/status', { status: 'IN_PROGRESS' }),
    );
  });

  it('members cannot change status; both sides can comment; closed tickets are read-only', async () => {
    routeApi(api, {
      '/complaints': [complaint(), complaint({ _id: 'k2', title: 'Old issue', status: 'CLOSED' })],
      'POST /complaints/k1/comments': {},
    });
    const user = userEvent.setup();
    renderWithProviders(<ComplaintsPage />, { role: 'MEMBER' });
    await screen.findByText('Water leakage');
    expect(screen.queryByRole('button', { name: /^Mark/ })).not.toBeInTheDocument();
    expect(screen.getAllByLabelText('Add a comment')).toHaveLength(1); // closed ticket has no comment box
    await user.type(screen.getByLabelText('Add a comment'), 'Any update?');
    await user.click(screen.getByRole('button', { name: 'Comment' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/complaints/k1/comments', { text: 'Any update?' }),
    );
  });

  it('shows API errors', async () => {
    routeApi(api, { '/complaints': [complaint()] });
    api.patch.mockRejectedValueOnce(apiError('Cannot move a complaint from OPEN to RESOLVED'));
    renderWithProviders(<ComplaintsPage />, { role: 'SECRETARY' });
    await userEvent.click(await screen.findByRole('button', { name: 'Mark In progress' }));
    expect(await screen.findByText(/Cannot move a complaint/)).toBeInTheDocument();
  });
});

describe('monthly report', () => {
  const report = {
    month: '2026-11',
    openingBalance: 1000,
    closingBalance: 4000,
    net: 3000,
    income: {
      total: 5000,
      payments: 3,
      byCollection: [{ collectionId: 'c1', title: 'Maintenance', total: 5000, count: 3 }],
    },
    expenses: { total: 2000, byCategory: [{ category: 'SECURITY', total: 2000, count: 2 }] },
  };

  it('shows income, expenses and balances for the chosen month', async () => {
    routeApi(api, { '/reports/monthly': report });
    renderWithProviders(<ReportPage />, { role: 'MEMBER' });
    expect(await screen.findByText('Maintenance (3)')).toBeInTheDocument();
    expect(screen.getByText('Security (2)')).toBeInTheDocument();
    expect(screen.getByText('Opening balance').nextSibling).toHaveTextContent('1,000');
    expect(screen.getByText('Closing balance').nextSibling).toHaveTextContent('4,000');
    expect(screen.getByText('3 paid payment(s)')).toBeInTheDocument();
  });

  it('handles an empty month and changing months', async () => {
    routeApi(api, {
      '/reports/monthly': (p) =>
        p.month === '2026-01'
          ? {
              ...report,
              income: { total: 0, payments: 0, byCollection: [] },
              expenses: { total: 0, byCategory: [] },
            }
          : report,
    });
    renderWithProviders(<ReportPage />, { role: 'SECRETARY' });
    await screen.findByText('Maintenance (3)');
    const month = screen.getByLabelText('Month');
    await userEvent.clear(month);
    expect(screen.getByText('Pick a month to see the report.')).toBeInTheDocument();
    await userEvent.type(month, '2026-01');
    expect(await screen.findByText('No income this month.')).toBeInTheDocument();
    expect(screen.getByText('No expenses this month.')).toBeInTheDocument();
  });
});

describe('resident directory', () => {
  it('secretary sees full details and can search', async () => {
    routeApi(api, {
      '/members': page([
        {
          _id: 'm1',
          name: 'Aarav',
          email: 'a@x.com',
          mobile: '9876543210',
          status: 'ACTIVE',
          building: 'A1',
          flat: '101',
          family: { headName: 'Aarav', members: [] },
          emergencyContact: { name: 'Ravi', relation: 'Brother', mobile: '9123456780' },
        },
      ]),
    });
    renderWithProviders(<DirectoryPage />, { role: 'SECRETARY' });
    expect(await screen.findByText('Aarav')).toBeInTheDocument();
    expect(screen.getByText('Emergency contact')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Search'), 'aar');
    await waitFor(() =>
      expect(api.getPage).toHaveBeenLastCalledWith(
        '/members',
        expect.objectContaining({ q: 'aar', status: 'ACTIVE' }),
      ),
    );
  });

  it('members see only names and flats of their building (no phone numbers)', async () => {
    routeApi(api, {
      '/members': page([{ _id: 'm1', name: 'Neighbour One', building: 'A1', flat: '102' }], {
        total: 30,
        totalPages: 3,
      }),
    });
    const user = userEvent.setup();
    renderWithProviders(<DirectoryPage />, { role: 'MEMBER' });
    expect(await screen.findByText('Neighbour One')).toBeInTheDocument();
    expect(screen.getByText('A1-102')).toBeInTheDocument();
    expect(screen.queryByText(/Emergency/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Search')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() =>
      expect(api.getPage).toHaveBeenLastCalledWith(
        '/members',
        expect.objectContaining({ page: 2, status: undefined }),
      ),
    );
  });

  it('empty state', async () => {
    routeApi(api, { '/members': page([]) });
    renderWithProviders(<DirectoryPage />, { role: 'MEMBER' });
    expect(await screen.findByText('No residents found')).toBeInTheDocument();
  });
});

describe('emergency directory', () => {
  const entries = [
    { _id: 'e1', title: 'Ambulance', category: 'MEDICAL', phone: '108' },
    {
      _id: 'e2',
      title: 'A1 Security',
      category: 'SECURITY',
      phone: '9822099001',
      buildingId: { name: 'A1' },
    },
  ];

  const residentContacts = [
    {
      _id: 'm1',
      name: 'Aarav Sharma',
      building: 'A1',
      flat: '101',
      emergencyContact: { name: 'Ravi', relation: 'Brother', mobile: '9123456780' },
    },
  ];

  it('members get click-to-call links and see resident emergency contacts across the society', async () => {
    routeApi(api, { '/emergency': entries, '/emergency/contacts': residentContacts });
    renderWithProviders(<EmergencyPage />, { role: 'MEMBER' });
    expect(await screen.findByRole('link', { name: 'Call Ambulance' })).toHaveAttribute(
      'href',
      'tel:108',
    );
    expect(screen.getByRole('link', { name: 'Call A1 Security' })).toHaveAttribute(
      'href',
      'tel:9822099001',
    );
    expect(await screen.findByText('Resident emergency contacts')).toBeInTheDocument();
    expect(
      await screen.findByRole('link', { name: 'Call emergency contact for Aarav Sharma' }),
    ).toHaveAttribute('href', 'tel:9123456780');
    expect(screen.getByText(/Building A1/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Add an emergency number')).not.toBeInTheDocument();
  });

  it('secretary validates and adds numbers, sees resident emergency contacts, and removes them', async () => {
    routeApi(api, {
      '/emergency': entries,
      '/emergency/contacts': residentContacts,
      '/buildings': [{ _id: 'b1', name: 'A1' }],
      'POST /emergency': {},
      'DELETE /emergency/e1': {},
    });
    const user = userEvent.setup();
    renderWithProviders(<EmergencyPage />, { role: 'SECRETARY' });
    await screen.findByText('Add an emergency number');
    expect(await screen.findByText('Resident emergency contacts')).toBeInTheDocument();
    expect(
      await screen.findByRole('link', { name: 'Call emergency contact for Aarav Sharma' }),
    ).toHaveAttribute('href', 'tel:9123456780');
    await user.click(screen.getByRole('button', { name: 'Add number' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a name');
    await user.type(screen.getByLabelText('Name'), 'Plumber');
    await user.type(screen.getByLabelText('Phone'), '12');
    await user.click(screen.getByRole('button', { name: 'Add number' }));
    expect(screen.getByRole('alert')).toHaveTextContent('10-digit mobile');
    await user.clear(screen.getByLabelText('Phone'));
    await user.type(screen.getByLabelText('Phone'), '98x22099002');
    await user.selectOptions(screen.getByLabelText('Category'), 'PLUMBER');
    await user.click(screen.getByRole('button', { name: 'Add number' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/emergency', {
        title: 'Plumber',
        category: 'PLUMBER',
        phone: '9822099002',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Remove Ambulance' }));
    await waitFor(() => expect(api.del).toHaveBeenCalledWith('/emergency/e1'));
  });

  it('empty state and add errors', async () => {
    routeApi(api, { '/emergency': [], '/emergency/contacts': [], '/buildings': [] });
    api.post.mockRejectedValueOnce(apiError('One or more buildings are invalid'));
    const user = userEvent.setup();
    renderWithProviders(<EmergencyPage />, { role: 'SECRETARY' });
    expect(await screen.findByText('No emergency numbers yet')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Name'), 'Security');
    await user.type(screen.getByLabelText('Phone'), '108');
    await user.click(screen.getByRole('button', { name: 'Add number' }));
    expect(await screen.findByText('One or more buildings are invalid')).toBeInTheDocument();
  });
});

describe('notifications', () => {
  const data = {
    unread: 1,
    items: [
      {
        _id: 'n1',
        title: 'Payment approved',
        body: 'Receipt ready',
        createdAt: '2026-11-10T10:00:00Z',
      },
      {
        _id: 'n2',
        title: 'Old news',
        createdAt: '2026-11-01T10:00:00Z',
        readAt: '2026-11-02T10:00:00Z',
      },
    ],
  };

  it('lists notifications, marks one and all as read', async () => {
    push.isPushSupported.mockReturnValue(false);
    routeApi(api, {
      '/notifications': data,
      'PATCH /notifications/n1/read': {},
      'POST /notifications/read-all': {},
    });
    const user = userEvent.setup();
    renderWithProviders(<NotificationsPage />, { role: 'MEMBER' });
    expect(await screen.findByText('Payment approved')).toBeInTheDocument();
    expect(screen.getByText('1 unread')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enable push alerts' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mark read' }));
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/notifications/n1/read'));
    await user.click(screen.getByRole('button', { name: 'Mark all as read' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/notifications/read-all'));
  });

  it('enables web push or explains why not', async () => {
    push.isPushSupported.mockReturnValue(true);
    routeApi(api, { '/notifications': { items: [], unread: 0 } });
    push.enablePush
      .mockResolvedValueOnce(true)
      .mockRejectedValueOnce(new Error('Notification permission was denied'));
    const user = userEvent.setup();
    renderWithProviders(<NotificationsPage />, { role: 'MEMBER' });
    expect(await screen.findByText('You are all caught up')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Enable push alerts' }));
    expect(
      await screen.findByText('Push notifications are on for this device.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Enable push alerts' }));
    expect(await screen.findByText('Notification permission was denied')).toBeInTheDocument();
    expect(
      within(screen.getByRole('alert')).getByText('Notification permission was denied'),
    ).toBeInTheDocument();
  });
});
