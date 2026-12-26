-- V11: Keep bank-feed lifecycle state on canonical income/expense rows.
-- Existing and manually created records remain POSTED. The sync can insert PENDING
-- rows, then update that same row to POSTED when the provider finalizes it.
ALTER TABLE income
    ADD COLUMN transaction_status VARCHAR(20) NOT NULL DEFAULT 'POSTED',
    ADD CONSTRAINT chk_income_transaction_status
        CHECK (transaction_status IN ('PENDING', 'POSTED', 'CANCELLED', 'REVERSED'));

ALTER TABLE monthly_expenses
    ADD COLUMN transaction_status VARCHAR(20) NOT NULL DEFAULT 'POSTED',
    ADD CONSTRAINT chk_monthly_expenses_transaction_status
        CHECK (transaction_status IN ('PENDING', 'POSTED', 'CANCELLED', 'REVERSED'));

CREATE INDEX idx_income_user_status_date
    ON income(user_id, transaction_status, date DESC);

CREATE INDEX idx_monthly_expenses_user_status_date
    ON monthly_expenses(user_id, transaction_status, expense_date DESC);
