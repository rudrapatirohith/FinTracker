package com.fintracker.coreapi.migration;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.DriverManager;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationVersion;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Verifies a populated PostgreSQL database can advance from V1 to the current V10 schema.
 *
 * The test seeds an existing customer/profile after V1, advances through V4,
 * seeds financial and OAuth handoff records, and then applies V5-V10. The final
 * checks prove identity and ledger data survive, legacy handoffs remain usable,
 * and the later historical-rate and cookie-independent schema changes are present.
 */
@Testcontainers
class FlywayUpgradePostgresIntegrationTests {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("fintracker_upgrade_test")
            .withUsername("fintracker_test")
            .withPassword("test_password");

    @Test
    void upgradesPopulatedV1DatabaseThroughV9WithoutLosingCustomerFinancialOrHandoffData() throws Exception {
        Flyway v1 = flywayAt("1");
        v1.migrate();

        UUID userId = UUID.randomUUID();
        try (Connection connection = connection();
                var user = connection.prepareStatement("""
                        INSERT INTO app_users (id, email, email_normalized, password_hash)
                        VALUES (?, ?, ?, ?)
                        """);
                var profile = connection.prepareStatement("""
                        INSERT INTO user_profiles (user_id, full_name, currency_preference, timezone)
                        VALUES (?, ?, ?, ?)
                        """)) {
            user.setObject(1, userId);
            user.setString(2, "upgrade.customer@example.test");
            user.setString(3, "upgrade.customer@example.test");
            user.setString(4, "$argon2id$existing-hash");
            user.executeUpdate();

            profile.setObject(1, userId);
            profile.setString(2, "Existing Upgrade Customer");
            profile.setString(3, "USD");
            profile.setString(4, "America/New_York");
            profile.executeUpdate();
        }

        // V4 is the first version that contains the financial domain tables.
        flywayAt("4").migrate();

        UUID loanId = UUID.randomUUID();
        UUID handoffId = UUID.randomUUID();
        String handoffCodeHash = "a".repeat(64);
        try (Connection connection = connection();
                var income = connection.prepareStatement("""
                        INSERT INTO income (user_id, source, amount, currency, date)
                        VALUES (?, 'Existing salary', 4200.00, 'USD', DATE '2026-01-15')
                        """);
                var expense = connection.prepareStatement("""
                        INSERT INTO monthly_expenses
                            (user_id, expense_name, amount, currency, expense_date)
                        VALUES (?, 'Existing rent', 1500.00, 'USD', DATE '2026-01-16')
                        """);
                var loan = connection.prepareStatement("""
                        INSERT INTO loans
                            (id, user_id, loan_name, principal_amount, current_balance, start_date, currency)
                        VALUES (?, ?, 'Existing auto loan', 12000.00, 9000.00, DATE '2025-01-01', 'USD')
                        """);
                var payment = connection.prepareStatement("""
                        INSERT INTO loan_payments
                            (loan_id, user_id, amount, principal_amount, interest_amount, payment_date, currency)
                        VALUES (?, ?, 500.00, 450.00, 50.00, DATE '2026-01-20', 'USD')
                        """);
                var scheduled = connection.prepareStatement("""
                        INSERT INTO scheduled_payments
                            (user_id, payment_name, amount, currency, due_date, frequency, is_recurring)
                        VALUES (?, 'Existing scheduled bill', 80.00, 'USD', DATE '2026-02-01', 'monthly', TRUE)
                        """);
                var handoff = connection.prepareStatement("""
                        INSERT INTO oauth_login_handoffs
                            (id, code_hash, user_id, refresh_token_hash, created_at, expires_at)
                        VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '1 minute')
                        """)) {
            income.setObject(1, userId);
            income.executeUpdate();
            expense.setObject(1, userId);
            expense.executeUpdate();
            loan.setObject(1, loanId);
            loan.setObject(2, userId);
            loan.executeUpdate();
            payment.setObject(1, loanId);
            payment.setObject(2, userId);
            payment.executeUpdate();
            scheduled.setObject(1, userId);
            scheduled.executeUpdate();
            handoff.setObject(1, handoffId);
            handoff.setString(2, handoffCodeHash);
            handoff.setObject(3, userId);
            handoff.setString(4, "b".repeat(64));
            handoff.executeUpdate();
        }

        // Apply the remaining production migrations, including historical FX, OAuth, and statement-import schema changes.
        Flyway.configure()
                .dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration")
                .load()
                .migrate();


        // V10 must support a complete, owner-scoped source row and its imported
        // transaction without changing any pre-existing financial records.
        UUID importBatchId = UUID.randomUUID();
        UUID importedTransactionId = UUID.randomUUID();
        try (Connection connection = connection();
                var batch = connection.prepareStatement("""
                        INSERT INTO bank_statement_import_batches
                            (id, user_id, source_file_sha256, normalized_file_sha256, source_file_name, expected_row_count)
                        VALUES (?, ?, ?, ?, 'synthetic-test-source.txt', 1)
                        """);
                var stagedRow = connection.prepareStatement("""
                        INSERT INTO bank_statement_import_rows (
                            batch_id, user_id, account_code, source_row_number, source_row_key,
                            statement_section, raw_date_text, transaction_date, raw_description,
                            raw_source_line, debit_amount, credit_amount, currency, disposition,
                            transaction_type, category, classification_reason
                        )
                        VALUES (?, ?, 'BOFA_DEBIT', 1, 'BOFA_DEBIT:000001',
                                'February 2026', '02/15/26', DATE '2026-02-15',
                                'Synthetic rent payment', '02/15/26 SAMPLE RENT PAYMENT -$1234.56',
                                1234.56, 0.00, 'USD', 'IMPORT', 'EXPENSE', 'Rent',
                                'Synthetic migration-schema integration fixture')
                        """);
                var importedTransaction = connection.prepareStatement("""
                        INSERT INTO transactions (
                            id, user_id, type, category, amount, currency, description,
                            transaction_date, payment_method, tags, source_account_code,
                            source_row_key, source_import_batch_id
                        )
                        VALUES (?, ?, 'Expense', 'Rent', 1234.56, 'USD',
                                'Synthetic rent payment', DATE '2026-02-15', 'BANK_STATEMENT',
                                ARRAY['BANK_STATEMENT_IMPORT', 'BOFA_DEBIT'],
                                'BOFA_DEBIT', 'BOFA_DEBIT:000001', ?)
                        """);
                var link = connection.prepareStatement("""
                        UPDATE bank_statement_import_rows
                        SET imported_transaction_id = ?
                        WHERE batch_id = ? AND source_row_key = 'BOFA_DEBIT:000001'
                        """)) {
            batch.setObject(1, importBatchId);
            batch.setObject(2, userId);
            batch.setString(3, "c".repeat(64));
            batch.setString(4, "d".repeat(64));
            batch.executeUpdate();

            stagedRow.setObject(1, importBatchId);
            stagedRow.setObject(2, userId);
            stagedRow.executeUpdate();

            importedTransaction.setObject(1, importedTransactionId);
            importedTransaction.setObject(2, userId);
            importedTransaction.setObject(3, importBatchId);
            importedTransaction.executeUpdate();

            link.setObject(1, importedTransactionId);
            link.setObject(2, importBatchId);
            assertThat(link.executeUpdate()).isEqualTo(1);
        }

        try (Connection connection = connection();
                var customer = connection.prepareStatement("""
                        SELECT u.email_normalized, u.password_hash, p.full_name,
                               p.currency_preference, p.timezone
                        FROM app_users u
                        JOIN user_profiles p ON p.user_id = u.id
                        WHERE u.id = ?
                        """);
                var history = connection.prepareStatement("""
                        SELECT COUNT(*), MAX(version::integer) FROM flyway_schema_history
                        WHERE success = TRUE AND version IS NOT NULL
                        """);
                var loan = connection.prepareStatement("SELECT exchange_rate FROM loans WHERE id = ?");
                var scheduled = connection.prepareStatement("""
                        SELECT exchange_rate, inr_equivalent
                        FROM scheduled_payments WHERE user_id = ?
                        """);
                var handoff = connection.prepareStatement("""
                        SELECT code_hash, consumed_at
                        FROM oauth_login_handoffs WHERE id = ?
                        """)) {
            customer.setObject(1, userId);
            try (var rows = customer.executeQuery()) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getString("email_normalized")).isEqualTo("upgrade.customer@example.test");
                assertThat(rows.getString("password_hash")).isEqualTo("$argon2id$existing-hash");
                assertThat(rows.getString("full_name")).isEqualTo("Existing Upgrade Customer");
                assertThat(rows.getString("currency_preference")).isEqualTo("USD");
                assertThat(rows.getString("timezone")).isEqualTo("America/New_York");
                assertThat(rows.next()).isFalse();
            }

            try (var rows = history.executeQuery()) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getInt(1)).isEqualTo(10);
                assertThat(rows.getString(2)).isEqualTo("10");
            }

            assertThat(countForUser(connection, "income", userId)).isEqualTo(1);
            assertThat(countForUser(connection, "monthly_expenses", userId)).isEqualTo(1);
            assertThat(countForUser(connection, "loans", userId)).isEqualTo(1);
            assertThat(countForUser(connection, "scheduled_payments", userId)).isEqualTo(1);
            assertThat(countForUser(connection, "transactions", userId)).isEqualTo(1);
            assertThat(countForUser(connection, "bank_statement_import_rows", userId)).isEqualTo(1);
            assertThat(countForLoan(connection, loanId)).isEqualTo(1);

            loan.setObject(1, loanId);
            try (var rows = loan.executeQuery()) {
                assertThat(rows.next()).isTrue();
                // V8 must not fabricate historical FX rates for pre-existing rows.
                assertThat(rows.getBigDecimal("exchange_rate")).isNull();
            }

            scheduled.setObject(1, userId);
            try (var rows = scheduled.executeQuery()) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getBigDecimal("exchange_rate")).isNull();
                assertThat(rows.getBigDecimal("inr_equivalent")).isNull();
            }

            handoff.setObject(1, handoffId);
            try (var rows = handoff.executeQuery()) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getString("code_hash")).isEqualTo(handoffCodeHash);
                assertThat(rows.getTimestamp("consumed_at")).isNull();
            }
        }

        try (Connection connection = connection();
                var tables = connection.prepareStatement("""
                        SELECT COUNT(*) FROM information_schema.tables
                        WHERE table_schema = 'public'
                          AND table_name IN ('oauth_login_handoffs', 'income', 'monthly_expenses',
                                             'loans', 'loan_payments', 'international_transfers',
                                             'scheduled_payments', 'transactions', 'password_reset_tokens',
                                             'bank_statement_import_batches', 'bank_statement_import_rows')
                        """);
                var historicalRateColumns = connection.prepareStatement("""
                        SELECT COUNT(*) FROM information_schema.columns
                        WHERE table_schema = 'public'
                          AND ((table_name = 'loans' AND column_name = 'exchange_rate')
                            OR (table_name = 'scheduled_payments'
                                AND column_name IN ('exchange_rate', 'inr_equivalent')))
                        """);
                var removedLegacyColumn = connection.prepareStatement("""
                        SELECT COUNT(*) FROM information_schema.columns
                        WHERE table_schema = 'public'
                          AND table_name = 'oauth_login_handoffs'
                          AND column_name = 'refresh_token_hash'
                        """)) {
            try (var rows = tables.executeQuery()) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getInt(1)).isEqualTo(11);
            }
            try (var rows = historicalRateColumns.executeQuery()) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getInt(1)).isEqualTo(3);
            }
            try (var rows = removedLegacyColumn.executeQuery()) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getInt(1)).isZero();
            }
        }
    }

    private static Flyway flywayAt(String targetVersion) {
        return Flyway.configure()
                .dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration")
                .target(MigrationVersion.fromVersion(targetVersion))
                .load();
    }

    private static Connection connection() throws Exception {
        return DriverManager.getConnection(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
    }

    private static int countForLoan(Connection connection, UUID loanId) throws Exception {
        try (var statement = connection.prepareStatement("SELECT COUNT(*) FROM loan_payments WHERE loan_id = ?")) {
            statement.setObject(1, loanId);
            try (var rows = statement.executeQuery()) {
                rows.next();
                return rows.getInt(1);
            }
        }
    }

    private static int countForUser(Connection connection, String table, UUID userId) throws Exception {
        // Table names are fixed by this test; the UUID remains a bound parameter.
        try (var statement = connection.prepareStatement("SELECT COUNT(*) FROM " + table + " WHERE user_id = ?")) {
            statement.setObject(1, userId);
            try (var rows = statement.executeQuery()) {
                rows.next();
                return rows.getInt(1);
            }
        }
    }
}
