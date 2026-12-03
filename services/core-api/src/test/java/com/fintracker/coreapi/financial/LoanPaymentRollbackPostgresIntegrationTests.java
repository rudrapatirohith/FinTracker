package com.fintracker.coreapi.financial;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;

import com.fintracker.coreapi.financial.dto.request.LoanPaymentRequest;
import com.fintracker.coreapi.financial.dto.request.LoanRequest;
import com.fintracker.coreapi.financial.entity.Loan;
import com.fintracker.coreapi.financial.entity.LoanPayment;
import com.fintracker.coreapi.financial.repository.LoanPaymentRepository;
import com.fintracker.coreapi.financial.repository.LoanRepository;
import com.fintracker.coreapi.financial.service.LoanApiService;
import com.fintracker.coreapi.financial.service.LoanPaymentApiService;
import com.fintracker.coreapi.identity.entity.AppUser;
import com.fintracker.coreapi.identity.repository.AppUserRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Forces the second write in the loan-payment transaction to fail and verifies
 * PostgreSQL rolls back the preceding loan-balance update.
 */
@SpringBootTest
@ActiveProfiles("test")
@Testcontainers
class LoanPaymentRollbackPostgresIntegrationTests {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("fintracker_loan_rollback_test")
            .withUsername("fintracker_test")
            .withPassword("test_password");

    @DynamicPropertySource
    static void configureDatabase(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("spring.flyway.enabled", () -> true);
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "validate");
    }

    @Autowired private AppUserRepository users;
    @Autowired private LoanApiService loans;
    @Autowired private LoanPaymentApiService payments;
    @Autowired private LoanRepository loanRepository;
    @Autowired private JdbcTemplate jdbc;

    @MockitoSpyBean private LoanPaymentRepository paymentRepository;

    @BeforeEach
    void cleanDatabase() {
        SecurityContextHolder.clearContext();
        jdbc.update("DELETE FROM app_users");
    }

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void paymentPersistenceFailureRollsBackTheEarlierLoanBalanceMutation() {
        AppUser owner = users.save(new AppUser(UUID.randomUUID(), "loan.rollback@example.test", null));
        authenticate(owner.getId());

        var created = loans.create(new LoanRequest(
                "Rollback loan",
                new BigDecimal("900.00"),
                new BigDecimal("900.00"),
                new BigDecimal("5.00"),
                new BigDecimal("100.00"),
                LocalDate.of(2026, 1, 1),
                null,
                "Test bank",
                "personal",
                "active",
                "INR",
                null));
        UUID loanId = created.id();

        doThrow(new DataIntegrityViolationException("Simulated payment persistence failure"))
                .when(paymentRepository).save(any(LoanPayment.class));

        assertThatThrownBy(() -> payments.create(loanId, new LoanPaymentRequest(
                        new BigDecimal("120.00"),
                        new BigDecimal("100.00"),
                        new BigDecimal("20.00"),
                        LocalDate.of(2026, 11, 1),
                        "Bank transfer",
                        "Rollback test",
                        "INR",
                        null,
                        null)))
                .isInstanceOf(DataIntegrityViolationException.class);

        Loan persistedLoan = loanRepository.findByIdAndUserId(loanId, owner.getId()).orElseThrow();
        assertThat(persistedLoan.getCurrentBalance()).isEqualByComparingTo("900.00");
        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM loan_payments WHERE loan_id = ?::uuid",
                Integer.class, loanId)).isZero();
    }

    private void authenticate(UUID userId) {
        Jwt jwt = Jwt.withTokenValue("loan-rollback-test-token")
                .header("alg", "HS256")
                .subject(userId.toString())
                .build();
        SecurityContextHolder.getContext().setAuthentication(
                new TestingAuthenticationToken(jwt, "credentials", "ROLE_USER"));
    }
}
