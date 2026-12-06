-- Roll back only canonical records created by this batch.
\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('fintracker.batch_id',:'batch_id',false);
SELECT id,status FROM bank_statement_import_batches WHERE id=:'batch_id'::uuid FOR UPDATE;
DO $block$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM bank_statement_import_batches WHERE id=current_setting('fintracker.batch_id')::uuid AND status='IMPORTED')
 THEN RAISE EXCEPTION 'Only an IMPORTED batch can be rolled back'; END IF;
END $block$;
UPDATE bank_statement_import_rows SET imported_income_id=NULL,imported_monthly_expense_id=NULL
 WHERE batch_id=current_setting('fintracker.batch_id')::uuid;
DELETE FROM income WHERE source_import_batch_id=current_setting('fintracker.batch_id')::uuid;
DELETE FROM monthly_expenses WHERE source_import_batch_id=current_setting('fintracker.batch_id')::uuid;
UPDATE bank_statement_import_batches SET status='ROLLED_BACK',imported_row_count=0,imported_at=NULL
 WHERE id=current_setting('fintracker.batch_id')::uuid AND status='IMPORTED';
COMMIT;
SELECT id,status,imported_row_count FROM bank_statement_import_batches WHERE id=current_setting('fintracker.batch_id')::uuid;
