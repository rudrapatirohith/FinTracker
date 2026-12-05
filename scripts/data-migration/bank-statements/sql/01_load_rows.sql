-- Run after 00_create_batch.sql in the same psql session.
-- The local normalized CSV is intentionally git-ignored. Update the \copy
-- path below to the exact local file path before running.
\set ON_ERROR_STOP on

BEGIN;

SELECT set_config('fintracker.batch_id', :'batch_id', false);

DO $block$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM bank_statement_import_batches
        WHERE id = current_setting('fintracker.batch_id')::uuid
          AND status = 'STAGED'
    ) THEN
        RAISE EXCEPTION 'Batch is missing or is not in STAGED state';
    END IF;
END
$block$;

CREATE TEMP TABLE bank_statement_import_load (
    account_code VARCHAR(30) NOT NULL,
    source_row_number INTEGER NOT NULL,
    source_row_key VARCHAR(160) NOT NULL,
    statement_section VARCHAR(80),
    raw_date_text VARCHAR(80) NOT NULL,
    transaction_date DATE,
    raw_description TEXT NOT NULL,
    raw_source_line TEXT NOT NULL,
    debit_amount NUMERIC(15, 2) NOT NULL,
    credit_amount NUMERIC(15, 2) NOT NULL,
    currency VARCHAR(3) NOT NULL,
    disposition VARCHAR(20) NOT NULL,
    transaction_type VARCHAR(20),
    category VARCHAR(100),
    classification_reason TEXT
) ON COMMIT DROP;

\copy bank_statement_import_load FROM 'scripts/data-migration/bank-statements/source/normalized-transactions.csv' WITH (FORMAT csv, HEADER true, NULL '');

INSERT INTO bank_statement_import_rows (
    batch_id, user_id, account_code, source_row_number, source_row_key,
    statement_section, raw_date_text, transaction_date, raw_description, raw_source_line,
    debit_amount, credit_amount, currency, disposition, transaction_type,
    category, classification_reason
)
SELECT
    :'batch_id'::uuid,
    :'user_id'::uuid,
    account_code,
    source_row_number,
    source_row_key,
    statement_section,
    raw_date_text,
    transaction_date,
    raw_description,
    raw_source_line,
    debit_amount,
    credit_amount,
    currency,
    disposition,
    transaction_type,
    category,
    classification_reason
FROM bank_statement_import_load
ORDER BY account_code, source_row_number;

COMMIT;

SELECT account_code, COUNT(*) AS staged_rows,
       SUM(debit_amount) AS debit_total,
       SUM(credit_amount) AS credit_total
FROM bank_statement_import_rows
WHERE batch_id = :'batch_id'::uuid
GROUP BY account_code
ORDER BY account_code;
