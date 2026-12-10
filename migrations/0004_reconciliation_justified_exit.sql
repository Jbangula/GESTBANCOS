-- Add the justified cash-out fields without changing existing reconciliation rows.
ALTER TABLE reconciliations
  ADD COLUMN IF NOT EXISTS justified_exit numeric(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS justified_exit_note text NOT NULL DEFAULT '';
