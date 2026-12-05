-- Exports the complete staged row manifest locally for owner review.
-- The CSV contains private financial data and is ignored by Git.
\set ON_ERROR_STOP on
\pset format csv
\o scripts/data-migration/bank-statements/reports/statement-import-preview.csv

SELECT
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
FROM bank_statement_import_rows
WHERE batch_id = :'batch_id'::uuid
ORDER BY account_code, source_row_number;

\o
\pset format aligned
