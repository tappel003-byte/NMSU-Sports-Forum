-- "Get help signing in": a locked-out member asks the admins for a reset link (used while email isn't set up).
-- The contact they leave is cleared once an admin marks the request done.
CREATE TABLE signin_help (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL,
  user_id INTEGER,
  contact TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  done_by INTEGER,
  done_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_signin_help_status ON signin_help(status, created_at);
