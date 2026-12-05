ALTER TABLE tickets ADD COLUMN labels text[] NOT NULL DEFAULT '{}';
ALTER TABLE tickets ADD COLUMN deadline timestamptz;
