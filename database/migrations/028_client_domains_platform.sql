ALTER TABLE jr_control.clients ADD COLUMN IF NOT EXISTS domain text UNIQUE;
