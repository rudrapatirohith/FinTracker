-- V10: Auditable staging and provenance for one-time bank statement imports.
-- Approved rows land in canonical income/monthly_expenses tables, not a parallel ledger.
CREATE TABLE bank_statement_import_batches (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL,
 source_file_sha256 CHAR(64) NOT NULL, normalized_file_sha256 CHAR(64) NOT NULL,
 source_file_name TEXT NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'STAGED',
 expected_row_count INTEGER NOT NULL, imported_row_count INTEGER NOT NULL DEFAULT 0,
 created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, approved_at TIMESTAMPTZ, imported_at TIMESTAMPTZ,
 CONSTRAINT fk_bank_statement_import_batches_user FOREIGN KEY(user_id) REFERENCES app_users(id) ON DELETE CASCADE,
 CONSTRAINT uq_bank_statement_import_batches_id_user UNIQUE(id,user_id),
 CONSTRAINT chk_bank_statement_import_batches_source_hash CHECK(length(source_file_sha256)=64 AND source_file_sha256 ~ '^[0-9a-f]{64}$'),
 CONSTRAINT chk_bank_statement_import_batches_normalized_hash CHECK(length(normalized_file_sha256)=64 AND normalized_file_sha256 ~ '^[0-9a-f]{64}$'),
 CONSTRAINT chk_bank_statement_import_batches_status CHECK(status IN ('STAGED','APPROVED','IMPORTED','ROLLED_BACK')),
 CONSTRAINT chk_bank_statement_import_batches_expected_rows CHECK(expected_row_count>0),
 CONSTRAINT chk_bank_statement_import_batches_imported_rows CHECK(imported_row_count>=0 AND imported_row_count<=expected_row_count)
);
CREATE UNIQUE INDEX uq_bank_statement_import_batches_active_source
 ON bank_statement_import_batches(user_id,source_file_sha256,normalized_file_sha256) WHERE status<>'ROLLED_BACK';

CREATE TABLE bank_statement_import_rows (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), batch_id UUID NOT NULL, user_id UUID NOT NULL,
 account_code VARCHAR(30) NOT NULL, source_row_number INTEGER NOT NULL, source_row_key VARCHAR(160) NOT NULL,
 statement_section VARCHAR(80), raw_date_text VARCHAR(80) NOT NULL, transaction_date DATE,
 raw_description TEXT NOT NULL, raw_source_line TEXT NOT NULL,
 debit_amount NUMERIC(15,2) NOT NULL DEFAULT 0, credit_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
 currency VARCHAR(3) NOT NULL DEFAULT 'USD', disposition VARCHAR(20) NOT NULL,
 transaction_type VARCHAR(20), category VARCHAR(100), classification_reason TEXT,
 imported_income_id UUID, imported_monthly_expense_id UUID,
 created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT fk_bank_statement_import_rows_batch_owner FOREIGN KEY(batch_id,user_id)
   REFERENCES bank_statement_import_batches(id,user_id) ON DELETE CASCADE,
 CONSTRAINT fk_bank_statement_import_rows_income FOREIGN KEY(imported_income_id) REFERENCES income(id) ON DELETE SET NULL,
 CONSTRAINT fk_bank_statement_import_rows_expense FOREIGN KEY(imported_monthly_expense_id) REFERENCES monthly_expenses(id) ON DELETE SET NULL,
 CONSTRAINT chk_bank_statement_import_rows_one_target CHECK(imported_income_id IS NULL OR imported_monthly_expense_id IS NULL),
 CONSTRAINT uq_bank_statement_import_rows_income UNIQUE(imported_income_id),
 CONSTRAINT uq_bank_statement_import_rows_expense UNIQUE(imported_monthly_expense_id),
 CONSTRAINT uq_bank_statement_import_rows_source_position UNIQUE(batch_id,account_code,source_row_number),
 CONSTRAINT uq_bank_statement_import_rows_source_key UNIQUE(batch_id,source_row_key),
 CONSTRAINT chk_bank_statement_import_rows_account CHECK(account_code IN ('BOFA_DEBIT','BOFA_CREDIT','CHASE_CREDIT')),
 CONSTRAINT chk_bank_statement_import_rows_position CHECK(source_row_number>0),
 CONSTRAINT chk_bank_statement_import_rows_amounts CHECK(debit_amount>=0 AND credit_amount>=0 AND
   ((debit_amount>0 AND credit_amount=0) OR (credit_amount>0 AND debit_amount=0))),
 CONSTRAINT chk_bank_statement_import_rows_disposition CHECK(disposition IN ('IMPORT','EXCLUDE','REVIEW')),
 CONSTRAINT chk_bank_statement_import_rows_type CHECK(transaction_type IS NULL OR transaction_type IN ('EXPENSE','INCOME','REFUND','TRANSFER')),
 CONSTRAINT chk_bank_statement_import_rows_importable_fields CHECK(disposition<>'IMPORT' OR
   (transaction_date IS NOT NULL AND transaction_type IS NOT NULL AND category IS NOT NULL AND BTRIM(category)<>'')),
 CONSTRAINT chk_bank_statement_import_rows_currency CHECK(currency ~ '^[A-Z]{3}$')
);
CREATE INDEX idx_bank_statement_import_rows_batch_disposition ON bank_statement_import_rows(batch_id,disposition);
CREATE INDEX idx_bank_statement_import_rows_user_date ON bank_statement_import_rows(user_id,transaction_date DESC) WHERE transaction_date IS NOT NULL;

ALTER TABLE income ADD COLUMN source_account_code VARCHAR(30), ADD COLUMN source_row_key VARCHAR(160), ADD COLUMN source_import_batch_id UUID;
ALTER TABLE income
 ADD CONSTRAINT fk_income_statement_import_batch_owner FOREIGN KEY(source_import_batch_id,user_id)
   REFERENCES bank_statement_import_batches(id,user_id) ON DELETE CASCADE,
 ADD CONSTRAINT chk_income_statement_import_metadata CHECK(
   (source_account_code IS NULL AND source_row_key IS NULL AND source_import_batch_id IS NULL) OR
   (source_account_code IN ('BOFA_DEBIT','BOFA_CREDIT','CHASE_CREDIT') AND source_row_key IS NOT NULL AND source_import_batch_id IS NOT NULL));
CREATE UNIQUE INDEX uq_income_user_statement_source_row ON income(user_id,source_row_key) WHERE source_row_key IS NOT NULL;

ALTER TABLE monthly_expenses ADD COLUMN expense_kind VARCHAR(20) NOT NULL DEFAULT 'PURCHASE',
 ADD COLUMN source_account_code VARCHAR(30), ADD COLUMN source_row_key VARCHAR(160), ADD COLUMN source_import_batch_id UUID;
ALTER TABLE monthly_expenses
 ADD CONSTRAINT chk_monthly_expenses_expense_kind CHECK(expense_kind IN ('PURCHASE','REFUND')),
 ADD CONSTRAINT fk_monthly_expenses_statement_import_batch_owner FOREIGN KEY(source_import_batch_id,user_id)
   REFERENCES bank_statement_import_batches(id,user_id) ON DELETE CASCADE,
 ADD CONSTRAINT chk_monthly_expenses_statement_import_metadata CHECK(
   (source_account_code IS NULL AND source_row_key IS NULL AND source_import_batch_id IS NULL) OR
   (source_account_code IN ('BOFA_DEBIT','BOFA_CREDIT','CHASE_CREDIT') AND source_row_key IS NOT NULL AND source_import_batch_id IS NOT NULL));
CREATE UNIQUE INDEX uq_monthly_expenses_user_statement_source_row
 ON monthly_expenses(user_id,source_row_key) WHERE source_row_key IS NOT NULL;
