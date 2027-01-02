CREATE TABLE IF NOT EXISTS jr_control.mail_templates(
  slug text NOT NULL, kind text NOT NULL CHECK(kind IN ('admin','lms','job')),
  subject text NOT NULL, intro text NOT NULL, PRIMARY KEY(slug,kind));
