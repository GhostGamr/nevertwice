export const scenarios = [
  {
    id: 'alder',
    merchant: 'Alder Supply',
    region: 'DE',
    title: 'EU cards time out during authentication',
    description: 'German-issued cards complete the challenge but checkout times out.',
  },
  {
    id: 'relay',
    merchant: 'Relay Studio',
    region: 'GB',
    title: 'Webhook signatures fail after rotation',
    description: 'Our receiver rejects payment notifications after the signing secret rotated.',
  },
  {
    id: 'orbit',
    merchant: 'Orbit Goods',
    region: 'US',
    title: 'One order appeared twice on a card',
    description: 'A checkout retry captured two payments for the same order.',
  },
  {
    id: 'fjord',
    merchant: 'Fjord Market',
    region: 'SE',
    title: 'Klarna disappeared from checkout',
    description: 'Shoppers in Sweden no longer see Klarna at checkout.',
  },
  {
    id: 'birch',
    merchant: 'Birch Books',
    region: 'GB',
    title: 'Bank refund missed its expected date',
    description: 'A UK bank transfer refund is pending over the long weekend.',
  },
  {
    id: 'signal',
    merchant: 'Signal Works',
    region: 'US',
    title: 'Order sync returns HTTP 429',
    description: 'Our API integration gets 429 responses during the morning batch.',
  },
] as const;
