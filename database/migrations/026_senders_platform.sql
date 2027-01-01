CREATE TABLE IF NOT EXISTS jr_control.senders(email text PRIMARY KEY, created timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS jr_control.sender_assign(
  slug text NOT NULL, product text NOT NULL CHECK(product IN ('job','lms')),
  email text NOT NULL REFERENCES jr_control.senders(email) ON DELETE CASCADE,
  PRIMARY KEY(slug,product));
