CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('student', 'staff')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES users(id),
  title text NOT NULL,
  description text NOT NULL,
  category text CHECK (category IS NULL OR category IN ('Facilities', 'IT Support', 'Housing', 'Dining', 'Other')),
  priority text CHECK (priority IS NULL OR priority IN ('Low', 'Medium', 'High')),
  status text NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'In-Progress', 'Resolved')),
  ai_suggestion jsonb,
  ai_suggestion_rejected boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tickets_student_created_idx ON tickets (student_id, created_at DESC);
CREATE INDEX tickets_status_created_idx ON tickets (status, created_at DESC);

CREATE TABLE comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users(id),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX comments_ticket_created_idx ON comments (ticket_id, created_at);
