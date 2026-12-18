-- Payment account attribution is independent from imported statement provenance.
-- Manual expenses can reference an account without a statement row or import batch.
ALTER TABLE monthly_expenses
    ADD COLUMN payment_account_code VARCHAR(30);

ALTER TABLE monthly_expenses
    ADD CONSTRAINT chk_monthly_expenses_payment_account_code
    CHECK (payment_account_code IS NULL OR payment_account_code IN (
        'BOFA_DEBIT', 'BOFA_CREDIT', 'CHASE_CREDIT', 'CASH_OTHER'
    ));
