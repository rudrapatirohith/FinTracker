-- Run only after the owner has reviewed the complete row-level preview.
-- This command does not import records; it only transitions a clean batch.
\\set ON_ERROR_STOP on

UPDATE bank_statement_import_batches b
SET status = 'APPROVED',
    approved_at = CURRENT_TIMESTAMP
WHERE b.id = :'batch_id'::uuid
  AND b.status = 'STAGED'
  AND (
      SELECT COUNT(*)
      FROM bank_statement_import_rows r
      WHERE r.batch_id = b.id
  ) = b.expected_row_count
  -- A matching total alone is not sufficient: enforce a contiguous,
  -- one-based source sequence independently for every account.
  AND NOT EXISTS (
      SELECT 1
      FROM bank_statement_import_rows r
      WHERE r.batch_id = b.id
      GROUP BY r.account_code
      HAVING MIN(r.source_row_number) <> 1
          OR MAX(r.source_row_number) <> COUNT(*)
  )
  AND NOT EXISTS (
      SELECT 1
      FROM bank_statement_import_rows r
      WHERE r.batch_id = b.id
        AND r.disposition = 'REVIEW'
  )
  AND NOT EXISTS (
      SELECT 1
      FROM bank_statement_import_rows r
      WHERE r.batch_id = b.id
        AND r.disposition = 'IMPORT'
        AND (
            r.transaction_date IS NULL
            OR r.transaction_type IS NULL
            OR r.category IS NULL
            OR (r.transaction_type = 'EXPENSE' AND r.debit_amount <= 0)
            OR (r.transaction_type IN ('INCOME', 'REFUND') AND r.credit_amount <= 0)
            OR r.transaction_type NOT IN ('EXPENSE', 'INCOME', 'REFUND')
        )
  )
RETURNING id, status, expected_row_count, approved_at;
