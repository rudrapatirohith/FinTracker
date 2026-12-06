-- Run after staging. This is read-only and produces the reconciliation preview.
\set ON_ERROR_STOP on

SELECT
    b.id AS batch_id,
    b.status,
    b.expected_row_count,
    COUNT(r.id) AS actual_staged_rows,
    COUNT(*) FILTER (WHERE r.disposition = 'IMPORT') AS rows_to_import,
    COUNT(*) FILTER (WHERE r.disposition = 'EXCLUDE') AS rows_retained_but_excluded,
    COUNT(*) FILTER (WHERE r.disposition = 'REVIEW') AS unresolved_rows,
    COALESCE(SUM(r.debit_amount), 0) AS debit_total,
    COALESCE(SUM(r.credit_amount), 0) AS credit_total,
    COALESCE(SUM(r.debit_amount - r.credit_amount), 0) AS net_outflow
FROM bank_statement_import_batches b
LEFT JOIN bank_statement_import_rows r ON r.batch_id = b.id
WHERE b.id = :'batch_id'::uuid
GROUP BY b.id;

SELECT
    account_code,
    COUNT(*) AS row_count,
    COUNT(*) FILTER (WHERE disposition = 'IMPORT') AS import_count,
    COUNT(*) FILTER (WHERE disposition = 'EXCLUDE') AS excluded_count,
    COUNT(*) FILTER (WHERE disposition = 'REVIEW') AS review_count,
    SUM(debit_amount) AS debit_total,
    SUM(credit_amount) AS credit_total,
    SUM(debit_amount - credit_amount) AS net_outflow
FROM bank_statement_import_rows
WHERE batch_id = :'batch_id'::uuid
GROUP BY account_code
ORDER BY account_code;

-- Compare each statement section independently with the source-file summary.
SELECT
    account_code,
    statement_section,
    COUNT(*) AS row_count,
    SUM(debit_amount) AS debit_total,
    SUM(credit_amount) AS credit_total,
    COUNT(*) FILTER (WHERE disposition = 'REVIEW') AS review_count
FROM bank_statement_import_rows
WHERE batch_id = :'batch_id'::uuid
GROUP BY account_code, statement_section
ORDER BY account_code, statement_section;

-- Must return zero rows: source occurrence numbering should be contiguous
-- from 1 through the full row count for each account.
SELECT
    account_code,
    COUNT(*) AS row_count,
    MIN(source_row_number) AS first_row,
    MAX(source_row_number) AS last_row
FROM bank_statement_import_rows
WHERE batch_id = :'batch_id'::uuid
GROUP BY account_code
HAVING MIN(source_row_number) <> 1
    OR MAX(source_row_number) <> COUNT(*);

-- Must return zero rows: duplicate keys, malformed import decisions, or
-- source rows that already exist in either canonical target table.
SELECT r.source_row_key, COUNT(*) AS occurrences
FROM bank_statement_import_rows r
WHERE r.batch_id = :'batch_id'::uuid
GROUP BY r.source_row_key
HAVING COUNT(*) > 1;

SELECT r.source_row_key, r.account_code, r.raw_date_text, r.raw_description
FROM bank_statement_import_rows r
WHERE r.batch_id = :'batch_id'::uuid
  AND r.disposition = 'IMPORT'
  AND (
      r.transaction_date IS NULL
      OR r.transaction_type IS NULL
      OR r.category IS NULL
      OR (r.transaction_type = 'EXPENSE' AND r.debit_amount <= 0)
      OR (r.transaction_type IN ('INCOME', 'REFUND') AND r.credit_amount <= 0)
      OR r.transaction_type NOT IN ('EXPENSE', 'INCOME', 'REFUND')
  )
ORDER BY r.account_code, r.source_row_number;

SELECT r.source_row_key, r.account_code, r.raw_description
FROM bank_statement_import_rows r
JOIN income i ON i.user_id = r.user_id AND i.source_row_key = r.source_row_key
WHERE r.batch_id = :'batch_id'::uuid
UNION ALL
SELECT r.source_row_key, r.account_code, r.raw_description
FROM bank_statement_import_rows r
JOIN monthly_expenses e ON e.user_id = r.user_id AND e.source_row_key = r.source_row_key
WHERE r.batch_id = :'batch_id'::uuid;
