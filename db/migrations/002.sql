CREATE TABLE ticket_comments (
  id uuid PRIMARY KEY,
  ticket_id uuid NOT NULL REFERENCES tickets(id),
  author text NOT NULL,
  visibility text NOT NULL CHECK (visibility IN ('internal', 'customer')),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ticket_comments_ticket_time ON ticket_comments(ticket_id, created_at, id);
