#!/usr/bin/env bash
# Exercises the actual psql operator scripts against an isolated migrated PostgreSQL database.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL must point to an isolated test database}"

ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

SQL_DIR="scripts/data-migration/bank-statements/sql"
SOURCE_DIR="scripts/data-migration/bank-statements/source"
mkdir -p "$SOURCE_DIR" scripts/data-migration/bank-statements/reports

TEST_USER_ID="11111111-1111-4111-8111-111111111111"
SOURCE_FILE="$SOURCE_DIR/synthetic-source.txt"
NORMALIZED_FILE="$SOURCE_DIR/normalized-transactions.csv"

printf 'Synthetic bank statement import fixture\n' > "$SOURCE_FILE"
cat > "$NORMALIZED_FILE" <<'CSV'
account_code,source_row_number,source_row_key,statement_section,raw_date_text,transaction_date,raw_description,raw_source_line,debit_amount,credit_amount,currency,disposition,transaction_type,category,classification_reason
BOFA_DEBIT,1,BOFA_DEBIT:000001,January 2026,01/02/26,2026-01-02,Synthetic grocery purchase,01/02/26 SYNTHETIC GROCERY -$10.00,10.00,0.00,USD,IMPORT,EXPENSE,Food & Dining,Synthetic SQL workflow test
BOFA_CREDIT,1,BOFA_CREDIT:000001,January 2026,01/03/26,2026-01-03,Synthetic merchant refund,01/03/26 SYNTHETIC REFUND +$2.00,0.00,2.00,USD,IMPORT,REFUND,Shopping,Synthetic SQL workflow test
BOFA_CREDIT,2,BOFA_CREDIT:000002,January 2026,01/04/26,2026-01-04,Synthetic other receipt,01/04/26 SYNTHETIC RECEIPT +$3.00,0.00,3.00,USD,IMPORT,INCOME,Other,Synthetic SQL workflow test
CHASE_CREDIT,1,CHASE_CREDIT:000001,January 2026,01/05/26,2026-01-05,Synthetic card settlement,01/05/26 PAYMENT RECEIVED +$4.00,0.00,4.00,USD,EXCLUDE,TRANSFER,Credit Card Payment,Synthetic settlement must not be imported
CSV

SOURCE_HASH="$(sha256sum "$SOURCE_FILE" | cut -d ' ' -f 1)"
NORMALIZED_HASH="$(sha256sum "$NORMALIZED_FILE" | cut -d ' ' -f 1)"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "
INSERT INTO app_users (id, email, email_normalized, password_hash)
VALUES ('$TEST_USER_ID', 'bank-import-test@example.test', 'bank-import-test@example.test', 'test-hash')
ON CONFLICT (id) DO NOTHING;
"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -v user_id="$TEST_USER_ID" \
  -v source_file_sha256="$SOURCE_HASH" \
  -v normalized_file_sha256="$NORMALIZED_HASH" \
  -v source_file_name="synthetic-source.txt" \
  -v expected_row_count="4" \
  -f "$SQL_DIR/00_create_batch.sql" \
  -f "$SQL_DIR/01_load_rows.sql" \
  -f "$SQL_DIR/02_validate.sql" \
  -f "$SQL_DIR/02_export_preview.sql" \
  -f "$SQL_DIR/03_approve_batch.sql"

BATCH_ID="$(psql "$DATABASE_URL" -AtX -v ON_ERROR_STOP=1 -c "
SELECT id::text FROM bank_statement_import_batches
WHERE user_id = '$TEST_USER_ID'
  AND source_file_sha256 = '$SOURCE_HASH'
  AND normalized_file_sha256 = '$NORMALIZED_HASH'
  AND status = 'APPROVED';
")"
test -n "$BATCH_ID"

# Approval must reject a batch whose row count matches but whose source
# occurrence sequence has a gap (1, 3). This guards against silent omissions.
GAP_BATCH_ID="$(psql "$DATABASE_URL" -qAtX -v ON_ERROR_STOP=1 -c "
INSERT INTO bank_statement_import_batches
  (user_id, source_file_sha256, normalized_file_sha256, source_file_name, expected_row_count)
VALUES ('$TEST_USER_ID', repeat('e', 64), repeat('f', 64), 'synthetic-gap.txt', 2)
RETURNING id;
")"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "
INSERT INTO bank_statement_import_rows (
  batch_id, user_id, account_code, source_row_number, source_row_key,
  raw_date_text, raw_description, raw_source_line,
  debit_amount, credit_amount, currency, disposition, classification_reason
) VALUES
  ('$GAP_BATCH_ID', '$TEST_USER_ID', 'BOFA_DEBIT', 1, 'BOFA_DEBIT:GAP-1',
   '01/02/26', 'Gap fixture row one', 'Synthetic row one', 0.01, 0.00,
   'USD', 'EXCLUDE', 'Approval gap test'),
  ('$GAP_BATCH_ID', '$TEST_USER_ID', 'BOFA_DEBIT', 3, 'BOFA_DEBIT:GAP-3',
   '01/04/26', 'Gap fixture row three', 'Synthetic row three', 0.01, 0.00,
   'USD', 'EXCLUDE', 'Approval gap test');
"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v batch_id="$GAP_BATCH_ID" -f "$SQL_DIR/03_approve_batch.sql" >/dev/null
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "
DO \\$assert\\$
BEGIN
  IF (SELECT status FROM bank_statement_import_batches WHERE id = '$GAP_BATCH_ID') <> 'STAGED' THEN
    RAISE EXCEPTION 'Approval accepted a source-row sequence with a gap';
  END IF;
END
\\$assert\\$;
"

# A second batch deliberately reuses a source-row key. Importing the first
# batch must not attach its canonical record to the second batch's staging row.
OTHER_BATCH_ID="$(psql "$DATABASE_URL" -qAtX -v ON_ERROR_STOP=1 -c "
INSERT INTO bank_statement_import_batches
  (user_id, source_file_sha256, normalized_file_sha256, source_file_name, expected_row_count)
VALUES ('$TEST_USER_ID', repeat('a', 64), repeat('b', 64), 'synthetic-other.txt', 1)
RETURNING id;
")"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "
INSERT INTO bank_statement_import_rows (
  batch_id, user_id, account_code, source_row_number, source_row_key,
  raw_date_text, transaction_date, raw_description, raw_source_line,
  debit_amount, credit_amount, currency, disposition, transaction_type,
  category, classification_reason
) VALUES (
  '$OTHER_BATCH_ID', '$TEST_USER_ID', 'BOFA_DEBIT', 1, 'BOFA_DEBIT:000001',
  '01/02/26', DATE '2026-01-02', 'Unimported duplicate occurrence',
  'Synthetic second-batch row', 10.00, 0.00, 'USD', 'REVIEW', NULL,
  NULL, 'Must remain unlinked to the first batch'
);
"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v batch_id="$BATCH_ID" -f "$SQL_DIR/04_import_approved_batch.sql"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "
DO \$assert\$
BEGIN
  IF (SELECT COUNT(*) FROM income WHERE source_import_batch_id = '$BATCH_ID') <> 1 THEN
    RAISE EXCEPTION 'Expected one canonical income row';
  END IF;
  IF (SELECT COUNT(*) FROM monthly_expenses WHERE source_import_batch_id = '$BATCH_ID') <> 2 THEN
    RAISE EXCEPTION 'Expected one purchase and one refund';
  END IF;
  IF (SELECT SUM(CASE WHEN expense_kind = 'REFUND' THEN -amount ELSE amount END)
      FROM monthly_expenses WHERE source_import_batch_id = '$BATCH_ID') <> 8.00 THEN
    RAISE EXCEPTION 'Refund did not reduce net expense outflow to USD 8.00';
  END IF;
  IF (SELECT COUNT(*) FROM bank_statement_import_rows
      WHERE batch_id = '$OTHER_BATCH_ID' AND imported_monthly_expense_id IS NOT NULL) <> 0 THEN
    RAISE EXCEPTION 'An imported expense link leaked into another batch';
  END IF;
  IF (SELECT COUNT(*) FROM bank_statement_import_rows
      WHERE batch_id = '$BATCH_ID' AND disposition = 'EXCLUDE'
        AND imported_income_id IS NULL AND imported_monthly_expense_id IS NULL) <> 1 THEN
    RAISE EXCEPTION 'Excluded settlement row was not retained without import';
  END IF;
END
\$assert\$;
"

# A second import attempt must fail because the batch is no longer APPROVED.
if psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v batch_id="$BATCH_ID" -f "$SQL_DIR/04_import_approved_batch.sql" >/dev/null 2>&1; then
  echo "ERROR: re-import of an already imported batch unexpectedly succeeded" >&2
  exit 1
fi

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v batch_id="$BATCH_ID" -f "$SQL_DIR/05_rollback_import.sql"

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "
DO \$assert\$
BEGIN
  IF (SELECT status FROM bank_statement_import_batches WHERE id = '$BATCH_ID') <> 'ROLLED_BACK' THEN
    RAISE EXCEPTION 'Batch did not enter ROLLED_BACK state';
  END IF;
  IF (SELECT COUNT(*) FROM income WHERE source_import_batch_id = '$BATCH_ID') <> 0
     OR (SELECT COUNT(*) FROM monthly_expenses WHERE source_import_batch_id = '$BATCH_ID') <> 0 THEN
    RAISE EXCEPTION 'Rollback left canonical financial rows behind';
  END IF;
  IF (SELECT COUNT(*) FROM bank_statement_import_rows
      WHERE batch_id = '$BATCH_ID'
        AND (imported_income_id IS NOT NULL OR imported_monthly_expense_id IS NOT NULL)) <> 0 THEN
    RAISE EXCEPTION 'Rollback left staging links behind';
  END IF;
END
\$assert\$;
"

echo "Bank statement SQL workflow passed: stage, validate, approve, import, refund accounting, batch isolation, idempotency guard, and rollback."
