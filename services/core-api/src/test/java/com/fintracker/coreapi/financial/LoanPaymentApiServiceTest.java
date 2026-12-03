package com.fintracker.coreapi.financial;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fintracker.coreapi.financial.dto.request.LoanPaymentRequest;
import com.fintracker.coreapi.financial.entity.Loan;
import com.fintracker.coreapi.financial.entity.LoanPayment;
import com.fintracker.coreapi.financial.repository.LoanPaymentRepository;
import com.fintracker.coreapi.financial.service.LoanApiService;
import com.fintracker.coreapi.financial.service.LoanPaymentApiService;
import com.fintracker.coreapi.identity.service.AuthenticatedUserProvider;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.server.ResponseStatusException;

/**
 * Unit tests for the loan-payment accounting rules.
 *
 * <p>Repositories are mocked so these tests isolate the service's business
 * decisions. PostgreSQL locking, persistence, and transaction rollback are
 * covered separately by Testcontainers integration tests.</p>
 */
@ExtendWith(MockitoExtension.class)
class LoanPaymentApiServiceTest {
    @Mock private LoanPaymentRepository payments;
    @Mock private LoanApiService loans;

    private final AuthenticatedUserProvider users = new AuthenticatedUserProvider();
    private LoanPaymentApiService service;
    private UUID userId;
    private UUID loanId;

    @BeforeEach
    void setUp() {
        userId = UUID.randomUUID();
        loanId = UUID.randomUUID();
        Jwt jwt = Jwt.withTokenValue("unit-test-token")
                .header("alg", "HS256")
                .subject(userId.toString())
                .build();
        SecurityContextHolder.getContext()
                .setAuthentication(new TestingAuthenticationToken(jwt, "credentials", "ROLE_USER"));
        service = new LoanPaymentApiService(payments, loans, users);
    }

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void createReducesOutstandingBalanceByPrincipalOnly() {
        Loan loan = loan("900.00");
        when(loans.requireOwnedForUpdate(loanId, userId)).thenReturn(loan);
        when(payments.save(any(LoanPayment.class))).thenAnswer(invocation -> invocation.getArgument(0));

        service.create(loanId, payment("120.00", "100.00", "20.00"));

        assertThat(loan.getCurrentBalance()).isEqualByComparingTo("800.00");
        verify(payments).save(any(LoanPayment.class));
    }

    @Test
    void createRejectsPaymentWhoseTotalDoesNotEqualPrincipalPlusInterest() {
        Loan loan = loan("900.00");
        when(loans.requireOwnedForUpdate(loanId, userId)).thenReturn(loan);

        assertThatThrownBy(() -> service.create(loanId, payment("120.00", "90.00", "20.00")))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("Payment amount must equal principal plus interest");

        assertThat(loan.getCurrentBalance()).isEqualByComparingTo("900.00");
        verify(payments, never()).save(any(LoanPayment.class));
    }

    @Test
    void createRejectsPrincipalGreaterThanOutstandingBalanceWithoutMutatingLoan() {
        Loan loan = loan("50.00");
        when(loans.requireOwnedForUpdate(loanId, userId)).thenReturn(loan);

        assertThatThrownBy(() -> service.create(loanId, payment("60.00", "60.00", "0.00")))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("cannot exceed the current loan balance");

        assertThat(loan.getCurrentBalance()).isEqualByComparingTo("50.00");
        verify(payments, never()).save(any(LoanPayment.class));
    }

    @Test
    void createRejectsPaymentCurrencyDifferentFromLoanCurrency() {
        Loan loan = loan("900.00");
        when(loans.requireOwnedForUpdate(loanId, userId)).thenReturn(loan);

        LoanPaymentRequest request = new LoanPaymentRequest(
                new BigDecimal("120.00"), new BigDecimal("100.00"), new BigDecimal("20.00"),
                LocalDate.of(2026, 1, 10), "Bank", null, "USD", null, null);

        assertThatThrownBy(() -> service.create(loanId, request))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("must match the loan currency");
        verify(payments, never()).save(any(LoanPayment.class));
    }

    @Test
    void updateAppliesOnlyThePrincipalDifferenceToTheBalance() {
        Loan loan = loan("800.00");
        LoanPayment existing = new LoanPayment(loanId, userId, new BigDecimal("120.00"), LocalDate.of(2026, 1, 1));
        existing.updateDetails(new BigDecimal("120.00"), new BigDecimal("100.00"), new BigDecimal("20.00"),
                LocalDate.of(2026, 1, 1), "Bank", null, "INR", null, null);
        UUID paymentId = UUID.randomUUID();
        when(loans.requireOwnedForUpdate(loanId, userId)).thenReturn(loan);
        when(payments.findByIdAndUserId(paymentId, userId)).thenReturn(Optional.of(existing));

        service.update(loanId, paymentId, payment("180.00", "150.00", "30.00"));

        assertThat(loan.getCurrentBalance()).isEqualByComparingTo("750.00");
        assertThat(existing.getPrincipalAmount()).isEqualByComparingTo("150.00");
        assertThat(existing.getAmount()).isEqualByComparingTo("180.00");
    }

    @Test
    void updateRejectsPaymentThatBelongsToAnotherParentLoan() {
        Loan otherLoan = loan("900.00");
        LoanPayment existing = new LoanPayment(UUID.randomUUID(), userId,
                new BigDecimal("120.00"), LocalDate.of(2026, 1, 1));
        when(loans.requireOwnedForUpdate(loanId, userId)).thenReturn(otherLoan);
        when(payments.findByIdAndUserId(any(UUID.class), org.mockito.ArgumentMatchers.eq(userId)))
                .thenReturn(Optional.of(existing));

        assertThatThrownBy(() -> service.update(loanId, UUID.randomUUID(), payment("120.00", "100.00", "20.00")))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("Loan payment not found");
        assertThat(otherLoan.getCurrentBalance()).isEqualByComparingTo("900.00");
    }

    @Test
    void deleteRestoresThePreviouslyAppliedPrincipal() {
        Loan loan = loan("800.00");
        LoanPayment existing = new LoanPayment(loanId, userId, new BigDecimal("120.00"), LocalDate.of(2026, 1, 1));
        existing.updateDetails(new BigDecimal("120.00"), new BigDecimal("100.00"), new BigDecimal("20.00"),
                LocalDate.of(2026, 1, 1), "Bank", null, "INR", null, null);
        UUID paymentId = UUID.randomUUID();
        when(loans.requireOwnedForUpdate(loanId, userId)).thenReturn(loan);
        when(payments.findByIdAndUserId(paymentId, userId)).thenReturn(Optional.of(existing));

        service.delete(loanId, paymentId);

        assertThat(loan.getCurrentBalance()).isEqualByComparingTo("900.00");
        verify(payments).delete(existing);
    }

    private Loan loan(String balance) {
        Loan loan = new Loan(userId, "Personal loan", new BigDecimal("900.00"),
                new BigDecimal(balance), LocalDate.of(2025, 1, 1));
        loan.updateDetails("Personal loan", new BigDecimal("900.00"), new BigDecimal(balance),
                null, null, LocalDate.of(2025, 1, 1), null, null, null, "active", "INR", null);
        return loan;
    }

    private LoanPaymentRequest payment(String total, String principal, String interest) {
        return new LoanPaymentRequest(new BigDecimal(total), new BigDecimal(principal), new BigDecimal(interest),
                LocalDate.of(2026, 1, 10), "Bank", null, null, null, null);
    }
}
