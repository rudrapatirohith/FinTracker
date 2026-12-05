-- Atomic import into existing Income and Expense workflows.
\set ON_ERROR_STOP on
BEGIN;
SELECT id::text AS batch_id,user_id::text AS user_id,status,expected_row_count
 FROM bank_statement_import_batches WHERE id=:'batch_id'::uuid FOR UPDATE \gset
SELECT set_config('fintracker.batch_id',:'batch_id',false);
SELECT set_config('fintracker.expected_row_count',:'expected_row_count',false);
SELECT set_config('fintracker.batch_status',:'status',false);
DO $block$
DECLARE staged_count INTEGER; import_count INTEGER; review_count INTEGER;
BEGIN
 IF current_setting('fintracker.batch_status')<>'APPROVED' THEN RAISE EXCEPTION 'Only an APPROVED batch can be imported'; END IF;
 SELECT COUNT(*),COUNT(*) FILTER(WHERE disposition='IMPORT'),COUNT(*) FILTER(WHERE disposition='REVIEW')
 INTO staged_count,import_count,review_count FROM bank_statement_import_rows WHERE batch_id=current_setting('fintracker.batch_id')::uuid;
 IF staged_count<>current_setting('fintracker.expected_row_count')::integer THEN RAISE EXCEPTION 'Staged row count mismatch'; END IF;
 IF import_count=0 THEN RAISE EXCEPTION 'Batch has no rows marked for import'; END IF;
 IF EXISTS(SELECT 1 FROM bank_statement_import_rows WHERE batch_id=current_setting('fintracker.batch_id')::uuid AND disposition='IMPORT' AND transaction_type NOT IN ('EXPENSE','INCOME','REFUND')) THEN
   RAISE EXCEPTION 'Only income, expense, and refund rows can be imported';
 END IF;
 IF review_count<>0 THEN RAISE EXCEPTION 'Batch still contains unresolved rows'; END IF;
 IF EXISTS(SELECT 1 FROM bank_statement_import_rows WHERE batch_id=current_setting('fintracker.batch_id')::uuid AND disposition='IMPORT'
   AND (imported_income_id IS NOT NULL OR imported_monthly_expense_id IS NOT NULL)) THEN RAISE EXCEPTION 'A source row is already linked'; END IF;
 IF EXISTS(SELECT 1 FROM bank_statement_import_rows r JOIN income i ON i.user_id=r.user_id AND i.source_row_key=r.source_row_key
   WHERE r.batch_id=current_setting('fintracker.batch_id')::uuid)
 OR EXISTS(SELECT 1 FROM bank_statement_import_rows r JOIN monthly_expenses e ON e.user_id=r.user_id AND e.source_row_key=r.source_row_key
   WHERE r.batch_id=current_setting('fintracker.batch_id')::uuid) THEN RAISE EXCEPTION 'Source row key already imported'; END IF;
 IF EXISTS(SELECT 1 FROM bank_statement_import_rows WHERE batch_id=current_setting('fintracker.batch_id')::uuid
   AND disposition='IMPORT' AND transaction_type IN ('INCOME','REFUND') AND credit_amount<=0)
 OR EXISTS(SELECT 1 FROM bank_statement_import_rows WHERE batch_id=current_setting('fintracker.batch_id')::uuid
   AND disposition='IMPORT' AND transaction_type='EXPENSE' AND debit_amount<=0)
 THEN RAISE EXCEPTION 'Income and refunds must be credits; expenses must be debits'; END IF;
END $block$;

WITH inserted AS (
 INSERT INTO income(user_id,source,amount,currency,category,description,date,is_recurring,source_account_code,source_row_key,source_import_batch_id)
 SELECT user_id,COALESCE(NULLIF(BTRIM(category),''),'Other'),credit_amount,currency,category,raw_description,transaction_date,FALSE,account_code,source_row_key,batch_id
 FROM bank_statement_import_rows WHERE batch_id=:'batch_id'::uuid AND disposition='IMPORT' AND transaction_type='INCOME'
 RETURNING id,user_id,source_row_key
)
UPDATE bank_statement_import_rows r SET imported_income_id=i.id FROM inserted i
WHERE r.batch_id=:'batch_id'::uuid AND r.user_id=i.user_id AND r.source_row_key=i.source_row_key;

WITH inserted AS (
 INSERT INTO monthly_expenses(user_id,expense_name,amount,currency,category,expense_date,payment_method,notes,expense_kind,source_account_code,source_row_key,source_import_batch_id)
 SELECT user_id,LEFT(raw_description,255),CASE WHEN transaction_type='REFUND' THEN credit_amount ELSE debit_amount END,currency,category,transaction_date,'BANK_STATEMENT',raw_description,
   CASE WHEN transaction_type='REFUND' THEN 'REFUND' ELSE 'PURCHASE' END,account_code,source_row_key,batch_id
 FROM bank_statement_import_rows WHERE batch_id=:'batch_id'::uuid AND disposition='IMPORT' AND transaction_type IN ('EXPENSE','REFUND')
 RETURNING id,user_id,source_row_key
)
UPDATE bank_statement_import_rows r SET imported_monthly_expense_id=i.id FROM inserted i
WHERE r.batch_id=:'batch_id'::uuid AND r.user_id=i.user_id AND r.source_row_key=i.source_row_key;

DO $block$
DECLARE expected_links INTEGER; actual_links INTEGER;
BEGIN
 SELECT COUNT(*) FILTER(WHERE disposition='IMPORT'),
   COUNT(*) FILTER(WHERE imported_income_id IS NOT NULL OR imported_monthly_expense_id IS NOT NULL)
 INTO expected_links,actual_links FROM bank_statement_import_rows WHERE batch_id=current_setting('fintracker.batch_id')::uuid;
 IF expected_links<>actual_links THEN RAISE EXCEPTION 'Canonical record link count mismatch'; END IF;
END $block$;
UPDATE bank_statement_import_batches b SET status='IMPORTED',
 imported_row_count=(SELECT COUNT(*) FROM bank_statement_import_rows r WHERE r.batch_id=b.id AND (r.imported_income_id IS NOT NULL OR r.imported_monthly_expense_id IS NOT NULL)),
 imported_at=CURRENT_TIMESTAMP WHERE b.id=:'batch_id'::uuid AND b.status='APPROVED';
COMMIT;
SELECT b.id,b.status,b.expected_row_count,b.imported_row_count,COUNT(r.id) FILTER(WHERE r.disposition='EXCLUDE') AS excluded_source_rows
FROM bank_statement_import_batches b LEFT JOIN bank_statement_import_rows r ON r.batch_id=b.id
WHERE b.id=:'batch_id'::uuid GROUP BY b.id;
