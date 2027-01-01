ALTER TABLE jr_control.clients
  ADD COLUMN purchase jsonb,
  ADD COLUMN invite_hash text,
  ADD COLUMN invite_until timestamptz,
  ADD COLUMN invite_status text;
CREATE UNIQUE INDEX client_sale_reference ON jr_control.clients ((purchase->>'reference')) WHERE purchase IS NOT NULL;
