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
 * The test deliberately stops after V1, inserts a real customer and profile
 * using the old schema, then runs every remaining migration. The final checks
 * prove the existing rows survive and the later identity, financial, and
 * password-recovery schema is available after the upgrade.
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
}
