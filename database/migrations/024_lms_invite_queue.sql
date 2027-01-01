-- Only explicit enrolment invitations are queued. No email content or passwords are stored.
CREATE TABLE lms_invite_queue (
  member uuid PRIMARY KEY REFERENCES lms_member(id) ON DELETE CASCADE,
  actor uuid NOT NULL,
  created timestamptz NOT NULL DEFAULT now(),
  retry_at timestamptz NOT NULL DEFAULT now(),
  attempts int NOT NULL DEFAULT 0
);
CREATE INDEX lms_invite_due ON lms_invite_queue(actor,retry_at);
ALTER TABLE lms_invite_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON lms_invite_queue FROM PUBLIC;
