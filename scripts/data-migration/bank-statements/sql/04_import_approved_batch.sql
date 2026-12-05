-- Run only after explicit owner approval of the row-level reconciliation.
-- The whole import is one PostgreSQL transaction: any failure rolls back all
-- inserted transactions and batch-state changes.
\set ON_ERROR_STOP on

BEGIN;

SELECT id::text AS batch_id, user_id::text AS user_id, status,
       expected_row_count
FROM bank_statement_import_batches
WHERE id = :'batch_id'::uuid
FOR UPDATE
\gset

SELECT set_config('fintracker.batch_id', :'batch_id', false);
SELECT set_config('fintracker.expected_row_count', :'expected_row_count', false);
SELECT set_config('fintracker.batch_status', :'status', false);

DO $block$
DECLARE
    staged_count INTEGER;
    import_count INTEGER;
    review_count INTEGER;
BEGIN
    IF current_setting('fintracker.batch_status') <> 'APPROVED' THEN
        RAISE EXCEPTION 'Only an APPROVED batch can be imported';
    END IF;

    SELECT COUNT(*),
           COUNT(*) FILTER (WHERE disposition = 'IMPORT'),
           COUNT(*) FILTER (WHERE disposition = 'REVIEW')
    INTO staged_count, import_count, review_count
    FROM bank_statement_import_rows
    WHERE batch_id = current_setting('fintracker.batch_id')::uuid;

    IF staged_count <> current_setting('fintracker.expected_row_count')::integer THEN
        RAISE EXCEPTION 'Staged row count % does not match expected row count %',
            staged_count, current_setting('fintracker.expected_row_count')::integer;
    END IF;

    IF import_count = 0 THEN
        RAISE EXCEPTION 'Batch has no rows marked for import';
    END IF;

    IF review_count <> 0 THEN
        RAISE EXCEPTION 'Batch still contains % unresolved rows', review_count;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM bank_statement_import_rows
        WHERE batch_id = current_setting('fintracker.batch_id')::uuid
          AND disposition = 'IMPORT'
          AND imported_transaction_id IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'At least one import row is already linked to a transaction';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM bank_statement_import_rows r
        JOIN transactions t
          ON t.user_id = r.user_id
         AND t.source_row_key = r.source_row_key
        WHERE r.batch_id = current_setting('fintracker.batch_id')::uuid
    ) THEN
        RAISE EXCEPTION 'A source row key already exists in transactions; refusing duplicate import';
    END IF;
END
$block$;

WITH inserted AS (
    INSERT INTO transactions (
        user_id,
        type,
        category,
        amount,
        currency,
        description,
        transaction_date,
        payment_method,
        tags,
        source_account_code,
        source_row_key,
        source_import_batch_id
    )
    SELECT
        r.user_id,
        CASE r.transaction_type
            WHEN 'EXPENSE' THEN 'Expense'
            WHEN 'INCOME' THEN 'Income'
            WHEN 'REFUND' THEN 'Refund'
            WHEN 'TRANSFER' THEN 'Transfer'
        END,
        r.category,
        CASE WHEN r.debit_amount > 0 THEN r.debit_amount ELSE r.credit_amount END,
        r.currency,
        r.raw_description,
        r.transaction_date,
        'BANK_STATEMENT',
        ARRAY['BANK_STATEMENT_IMPORT', r.account_code,
              CASE WHEN r.debit_amount > 0 THEN 'DEBIT' ELSE 'CREDIT' END],
        r.account_code,
        r.source_row_key,
        r.batch_id
    FROM bank_statement_import_rows r
    WHERE r.batch_id = :'batch_id'::uuid
      AND r.disposition = 'IMPORT'
    RETURNING id, user_id, source_row_key
)
UPDATE bank_statement_import_rows r
SET imported_transaction_id = inserted.id
FROM inserted
WHERE r.user_id = inserted.user_id
  AND r.source_row_key = inserted.source_row_key;

DO $block$
DECLARE
    import_count INTEGER;
    linked_count INTEGER;
BEGIN
    SELECT
        COUNT(*) FILTER (WHERE disposition = 'IMPORT'),
        COUNT(*) FILTER (WHERE disposition = 'IMPORT' AND imported_transaction_id IS NOT NULL)
    INTO import_count, linked_count
    FROM bank_statement_import_rows
    WHERE batch_id = current_setting('fintracker.batch_id')::uuid;

    IF import_count <> linked_count THEN
        RAISE EXCEPTION 'Imported transaction links % do not match importable source rows %',
            linked_count, import_count;
    END IF;
END
$block$;

UPDATE bank_statement_import_batches b
SET status = 'IMPORTED',
    imported_row_count = (
        SELECT COUNT(*)
        FROM bank_statement_import_rows r
        WHERE r.batch_id = b.id
          AND r.imported_transaction_id IS NOT NULL
    ),
    imported_at = CURRENT_TIMESTAMP
WHERE b.id = :'batch_id'::uuid
  AND b.status = 'APPROVED';

COMMIT;

SELECT b.id, b.status, b.expected_row_count, b.imported_row_count,
       COUNT(r.id) FILTER (WHERE r.disposition = 'EXCLUDE') AS excluded_source_rows
FROM bank_statement_import_batches b
LEFT JOIN bank_statement_import_rows r ON r.batch_id = b.id
WHERE b.id = :'batch_id'::uuid
GROUP BY b.id;
