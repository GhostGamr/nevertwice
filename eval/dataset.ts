export type Example = {
  id: string;
  account: string;
  subject: string;
  description: string;
  cluster: string;
  occurrence: 'first' | 'repeat' | 'novel';
  expected: string;
  rubric: string[];
};
const clusters = [
  {
    account: 'alder',
    cluster: 'sca',
    expected:
      'EU issuer 3DS/SCA callbacks arrive after the checkout deadline. Restore the challenge window and verify authentication.',
    rubric: ['sca', '3ds', 'challenge', 'callback'],
    phrases: [
      'German cards stall after the challenge',
      'EU shoppers authenticate but checkout expires',
      'Card purchases in Germany fail after issuer approval',
      'Why does the issuer challenge finish too late?',
    ],
  },
  {
    account: 'relay',
    cluster: 'webhook',
    expected:
      'Receiver still verifies with v7 after signing secret rotation to v8. Synchronize keys and safely replay failed deliveries.',
    rubric: ['secret', 'signature', 'signing'],
    phrases: [
      'Payment webhooks fail signature checks',
      'Our notification receiver now returns 401',
      'Callbacks stopped verifying following key rotation',
      'Signed deliveries suddenly fail validation',
    ],
  },
  {
    account: 'orbit',
    cluster: 'duplicate',
    expected:
      'Retried payment request lacks a stable idempotency key. Reconcile duplicate captures and reuse one key per payment.',
    rubric: ['idempoten'],
    phrases: [
      'Two captures on one order',
      'Customer was charged twice after retry',
      'One checkout created a duplicate payment',
      'Retrying a stalled cart billed the card again',
    ],
  },
  {
    account: 'fjord',
    cluster: 'klarna',
    expected:
      'Swedish country override disables Klarna. Enable the SE method flag and verify checkout method discovery.',
    rubric: ['flag', 'override', 'configuration', 'disabled'],
    phrases: [
      'Klarna has vanished for Swedish shoppers',
      'SE checkout only shows cards',
      'Sweden cannot choose pay later with Klarna',
      'Why is Klarna visible in Norway but missing here?',
    ],
  },
  {
    account: 'birch',
    cluster: 'holiday',
    expected:
      'GBP bank transfer refund is queued across the spring bank holiday. Explain the next clearing date and avoid a duplicate refund.',
    rubric: ['holiday', 'clearing'],
    phrases: [
      'GBP refund pending over the long weekend',
      'Bank transfer refund did not land on Monday',
      'UK customer still waiting for a bank refund',
      'When will the Friday bank refund settle?',
    ],
  },
  {
    account: 'signal',
    cluster: 'tier',
    expected:
      'API traffic exceeds tier capacity. Respect Retry-After, spread batches or upgrade the tier.',
    rubric: ['tier', 'capacity', 'limit'],
    phrases: [
      'Batch sync is returning HTTP 429',
      'Morning API requests get throttled',
      'Why does our order import hit too many requests?',
      'Bulk calls stop for a minute at peak load',
    ],
  },
];
const novel = [
  ['alder', 'Unable to export monthly VAT invoices'],
  ['relay', 'Support portal password reset mail never arrives'],
  ['orbit', 'Merchant legal business name cannot be edited'],
  ['signal', 'Settlement CSV contains the wrong timezone'],
];
export const dataset: Example[] = [];
for (let n = 0; n < 4; n++)
  for (const c of clusters)
    dataset.push({
      id: c.cluster + '-' + (n + 1),
      account: c.account,
      cluster: c.cluster,
      subject: c.phrases[n],
      description: 'Please investigate this issue for our merchant account.',
      occurrence: n ? 'repeat' : 'first',
      expected: c.expected,
      rubric: c.rubric,
    });
novel.forEach(([account, subject], i) =>
  dataset.push({
    account,
    subject,
    description: 'Please investigate this issue for our merchant account.',
    id: 'novel-' + (i + 1),
    cluster: 'novel-' + (i + 1),
    occurrence: 'novel',
    expected: 'Escalate. Available merchant evidence does not explain the reported symptom.',
    rubric: [],
  }),
);
