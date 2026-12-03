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
 * Verifies an in-place Flyway upgrade rather than only a fresh database install.
 *
 * The test stops after V1 to seed a pre-existing customer/profile, advances
 * through V4 to seed representative financial records, and then applies the
 * remaining migrations. The final checks prove both identity and ledger data
 * survive and the complete later schema is available after the upgrade.
 */
@Testcontainers
class FlywayUpgradePostgresIntegrationTests {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("fintracker_upgrade_test")
            .withUsername("fintracker_test")
            .withPassword("test_password");

    @Test
    void upgradesV1DatabaseWithExistingCustomerDataToLatestSchemaWithoutLosingRows() throws Exception {
        Flyway v1 = Flyway.configure()
                .dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration")
                .target(MigrationVersion.fromVersion("1"))
                .load();
        v1.migrate();

        UUID userId = UUID.randomUUID();
        try (Connection connection = DriverManager.getConnection(
                POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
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

        // Advance through the original financial schema before adding representative
        // financial rows. The final upgrade must preserve both identity and ledger data.
        Flyway v4 = Flyway.configure()
                .dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration")
                .target(MigrationVersion.fromVersion("4"))
                .load();
        v4.migrate();

        UUID loanId = UUID.randomUUID();
        try (Connection connection = DriverManager.getConnection(
                POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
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
        }

        Flyway latest = Flyway.configure()
                .dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration")
                .load();
        latest.migrate();

        try (Connection connection = DriverManager.getConnection(
                POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
                var customer = connection.prepareStatement("""
                        SELECT u.email_normalized, u.password_hash, p.full_name,
                               p.currency_preference, p.timezone
                        FROM app_users u
                        JOIN user_profiles p ON p.user_id = u.id
                        WHERE u.id = ?
                        """);
                var history = connection.prepareStatement("""
                        SELECT COUNT(*) FROM flyway_schema_history
                        WHERE success = TRUE AND version IS NOT NULL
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
                assertThat(rows.getInt(1)).isGreaterThanOrEqualTo(7);
            }

            assertThat(countForUser(connection, "income", userId)).isEqualTo(1);
            assertThat(countForUser(connection, "monthly_expenses", userId)).isEqualTo(1);
            assertThat(countForUser(connection, "loans", userId)).isEqualTo(1);
            assertThat(countForLoan(connection, loanId)).isEqualTo(1);
        }

        try (Connection connection = DriverManager.getConnection(
                POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
                var schema = connection.prepareStatement("""
                        SELECT COUNT(*) FROM information_schema.tables
                        WHERE table_schema = 'public'
                          AND table_name IN ('oauth_login_handoffs', 'income', 'monthly_expenses',
                                             'loans', 'loan_payments', 'international_transfers',
                                             'scheduled_payments', 'transactions', 'password_reset_tokens')
                        """)) {
            try (var rows = schema.executeQuery()) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getInt(1)).isEqualTo(9);
            }
        }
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
