-- V8: Persist the USD/INR reference rate captured when a loan or scheduled
-- payment is entered. Existing rows remain NULL because their historical rate
-- cannot be reconstructed reliably from the stored amount alone.
ALTER TABLE loans
    ADD COLUMN exchange_rate NUMERIC(10, 6);

ALTER TABLE scheduled_payments
    ADD COLUMN exchange_rate NUMERIC(10, 6),
    ADD COLUMN inr_equivalent NUMERIC(15, 2);

COMMENT ON COLUMN loans.exchange_rate IS
    'USD-to-INR reference rate captured when the loan was recorded; NULL means no historical conversion rate is available.';

COMMENT ON COLUMN scheduled_payments.exchange_rate IS
    'USD-to-INR reference rate captured when the scheduled payment was recorded; NULL means no historical conversion rate is available.';

COMMENT ON COLUMN scheduled_payments.inr_equivalent IS
    'INR value calculated from the scheduled payment amount and its saved USD-to-INR reference rate, or the original amount when currency is INR.';
