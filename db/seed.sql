INSERT INTO orders VALUES ('ord-a','alder',7600,'EUR'),('ord-o','orbit',4300,'USD'),('ord-b','birch',2800,'GBP') ON CONFLICT DO NOTHING;
INSERT INTO payment_attempts VALUES
('pa-1','ord-a','card','failed','sca_callback_timeout_30s','req-a','2026-05-22T10:00Z'),
('pa-2','ord-o','card','captured','approved',NULL,'2026-05-22T10:04:00Z'),
('pa-3','ord-o','card','captured','approved',NULL,'2026-05-22T10:04:03Z'),
('pa-4','ord-b','bank_transfer','refund_pending','next_clearing_day','req-b','2026-05-22T17:00Z') ON CONFLICT DO NOTHING;
INSERT INTO webhook_deliveries VALUES ('wh-1','relay',401,'v8','v7'),('wh-2','relay',401,'v8','v7') ON CONFLICT DO NOTHING;
INSERT INTO deploys VALUES
('d-a','alder','checkout-3.8','Issuer challenge callback deadline set to 30 seconds'),
('d-r','relay','hooks-2.1','Rotated signing secret from v7 to v8'),
('d-o','orbit','sdk-4.0','Client retries POST requests following a timeout'),
('d-f','fjord','checkout-3.9','Country override SE: klarna_enabled=false; global default=true'),
('d-b','birch','bank-1.6','GBP clearing calendar excludes 2026-05-25 spring bank holiday'),
('d-s','signal','api-5.2','Standard tier limit 100 requests/min; batch peaks at 252/min') ON CONFLICT DO NOTHING;
INSERT INTO incidents VALUES
('i-a','alder','2026-05-22T10:00Z','DE issuer returned 3DS challenge callbacks after 42s; checkout deadline 30s'),
('i-r','relay','2026-05-22T11:00Z','Delivery failures began at 11:00 secret rotation'),
('i-o','orbit','2026-05-22T10:05Z','Two captures, same cart and amount, three seconds apart'),
('i-f','fjord','2026-05-22T12:00Z','Method discovery returns card only for SE; Klarna returned for NO'),
('i-b','birch','2026-05-25T13:00Z','Refund queued for Tuesday 26 May settlement; no rejection recorded'),
('i-s','signal','2026-05-22T09:00Z','429 responses include Retry-After: 60; no upstream outage') ON CONFLICT DO NOTHING;
