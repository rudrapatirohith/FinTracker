package com.fintracker.coreapi.financial;

import static org.assertj.core.api.Assertions.assertThat;

import com.fintracker.coreapi.financial.dto.request.LoanPaymentRequest;
import com.fintracker.coreapi.financial.dto.request.LoanRequest;
import com.fintracker.coreapi.financial.entity.Loan;
import com.fintracker.coreapi.financial.repository.LoanPaymentRepository;
import com.fintracker.coreapi.financial.repository.LoanRepository;
import com.fintracker.coreapi.financial.service.LoanApiService;
import com.fintracker.coreapi.financial.service.LoanPaymentApiService;
import com.fintracker.coreapi.identity.entity.AppUser;
import com.fintracker.coreapi.identity.repository.AppUserRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.server.ResponseStatusException;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * Verifies that concurrent loan-payment requests cannot both spend the same
 * outstanding principal. This test must use PostgreSQL because the behavior
 * under test depends on the pessimistic row lock in LoanRepository.
 */
@SpringBootTest
@ActiveProfiles("test")
@Testcontainers
class LoanPaymentConcurrencyPostgresIntegrationTests {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("fintracker_loan_concurrency_test")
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
    @Autowired private LoanPaymentRepository paymentRepository;
    @Autowired private JdbcTemplate jdbc;

    @BeforeEach
    void cleanDatabase() {
        SecurityContextHolder.clearContext();
        jdbc.update("DELETE FROM app_users");
    }

    @Test
    void simultaneousPaymentsCannotOverdrawTheSameLoanBalance() throws Exception {
        AppUser owner = users.save(new AppUser(UUID.randomUUID(), "loan.concurrent@example.test", null));
        authenticate(owner.getId());

        var created = loans.create(new LoanRequest(
                "Concurrent test loan",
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
        SecurityContextHolder.clearContext();

        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<Boolean> first = executor.submit(() -> submitPayment(owner.getId(), loanId, ready, start));
            Future<Boolean> second = executor.submit(() -> submitPayment(owner.getId(), loanId, ready, start));

            assertThat(ready.await(10, TimeUnit.SECONDS))
                    .as("both payment requests should reach the synchronization barrier")
                    .isTrue();
            start.countDown();

            List<Boolean> outcomes = List.of(
                    first.get(15, TimeUnit.SECONDS),
                    second.get(15, TimeUnit.SECONDS));
            assertThat(outcomes).containsExactlyInAnyOrder(true, false);

            Loan persistedLoan = loanRepository.findByIdAndUserId(loanId, owner.getId()).orElseThrow();
            assertThat(persistedLoan.getCurrentBalance()).isEqualByComparingTo("300.00");
            assertThat(paymentRepository.findAllByLoanIdAndUserId(
                    loanId, owner.getId(), org.springframework.data.domain.PageRequest.of(0, 10))
                    .getTotalElements()).isEqualTo(1);
        } finally {
            executor.shutdownNow();
            SecurityContextHolder.clearContext();
        }
    }

    private boolean submitPayment(
            UUID userId, UUID loanId, CountDownLatch ready, CountDownLatch start) throws Exception {
        authenticate(userId);
        ready.countDown();
        start.await();
        try {
            payments.create(loanId, new LoanPaymentRequest(
                    new BigDecimal("600.00"),
                    new BigDecimal("600.00"),
                    BigDecimal.ZERO,
                    LocalDate.of(2026, 11, 1),
                    "Bank transfer",
                    "Concurrent principal payment",
                    "INR",
                    null,
                    null));
            return true;
        } catch (ResponseStatusException expectedBusinessRejection) {
            return false;
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    private void authenticate(UUID userId) {
        Jwt jwt = Jwt.withTokenValue("concurrent-test-token")
                .header("alg", "HS256")
                .subject(userId.toString())
                .build();
        SecurityContextHolder.getContext().setAuthentication(
                new TestingAuthenticationToken(jwt, "credentials", "ROLE_USER"));
    }
}
