package com.fintracker.coreapi.financial.service;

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
import com.fintracker.coreapi.identity.service.AuthenticatedUserProvider;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
class LoanPaymentApiServiceTest {

    @Mock private LoanPaymentRepository payments;
    @Mock private LoanApiService loans;
    @Mock private AuthenticatedUserProvider users;

    private LoanPaymentApiService service;
    private UUID userId;
    private UUID loanId;

    @BeforeEach
    void setUp() {
        service = new LoanPaymentApiService(payments, loans, users);
        userId = UUID.randomUUID();
        loanId = UUID.randomUUID();
        when(users.getRequiredUserId()).thenReturn(userId);
    }

    @Test
    void createDeductsOnlyPrincipalAndPersistsPayment() {
        Loan loan = loan("900.00");
        when(loans.requireOwnedForUpdate(loanId, userId)).thenReturn(loan);
        when(payments.save(any(LoanPayment.class))).thenAnswer(invocation -> invocation.getArgument(0));

        var result = service.create(loanId, request("120.00", "100.00", "20.00", "INR"));

        assertThat(result.amount()).isEqualByComparingTo("120.00");
        assertThat(loan.getCurrentBalance()).isEqualByComparingTo("800.00");
        verify(payments).save(any(LoanPayment.class));
    }

    @Test
    void createRejectsPaymentWhoseTotalDoesNotEqualPrincipalPlusInterest() {
        Loan loan = loan("900.00");
        when(loans.requireOwnedForUpdate(loanId, userId)).thenReturn(loan);

        assertThatThrownBy(() -> service.create(
                        loanId, request("120.00", "90.00", "20.00", "INR")))
                .isInstanceOf(ResponseStatusException.class)
                .extracting("statusCode")
                .isEqualTo(HttpStatus.BAD_REQUEST);

        assertThat(loan.getCurrentBalance()).isEqualByComparingTo("900.00");
        verify(payments, never()).save(any(LoanPayment.class));
    }

    @Test
    void createRejectsPrincipalGreaterThanOutstandingBalance() {
        Loan loan = loan("90.00");
        when(loans.requireOwnedForUpdate(loanId, userId)).thenReturn(loan);

        assertThatThrownBy(() -> service.create(
                        loanId, request("120.00", "100.00", "20.00", "INR")))
                .isInstanceOf(ResponseStatusException.class)
                .extracting("statusCode")
                .isEqualTo(HttpStatus.BAD_REQUEST);

        assertThat(loan.getCurrentBalance()).isEqualByComparingTo("90.00");
        verify(payments, never()).save(any(LoanPayment.class));
    }

    @Test
    void createRejectsCurrencyDifferentFromParentLoan() {
        Loan loan = loan("900.00");
        when(loans.requireOwnedForUpdate(loanId, userId)).thenReturn(loan);

        assertThatThrownBy(() -> service.create(
                        loanId, request("120.00", "100.00", "20.00", "USD")))
                .isInstanceOf(ResponseStatusException.class)
                .extracting("statusCode")
                .isEqualTo(HttpStatus.BAD_REQUEST);

        assertThat(loan.getCurrentBalance()).isEqualByComparingTo("900.00");
        verify(payments, never()).save(any(LoanPayment.class));
    }

    @Test
    void updateAppliesOnlyThePrincipalDifferenceToTheBalance() {
        Loan loan = loan("800.00");
        LoanPayment payment = new LoanPayment(
                loanId, userId, new BigDecimal("120.00"), LocalDate.of(2026, 2, 1));
        payment.updateDetails(
                new BigDecimal("120.00"),
                new BigDecimal("100.00"),
                new BigDecimal("20.00"),
                LocalDate.of(2026, 2, 1),
                "bank",
                null,
                "INR",
                null,
                null);
        when(loans.requireOwnedForUpdate(loanId, userId)).thenReturn(loan);
        when(payments.findByIdAndUserId(any(UUID.class), any(UUID.class))).thenReturn(Optional.of(payment));

        var result = service.update(
                loanId,
                UUID.randomUUID(),
                request("170.00", "150.00", "20.00", "INR"));

        assertThat(result.principalAmount()).isEqualByComparingTo("150.00");
        assertThat(loan.getCurrentBalance()).isEqualByComparingTo("750.00");
    }

    @Test
    void deleteRestoresThePreviouslyAppliedPrincipal() {
        Loan loan = loan("800.00");
        LoanPayment payment = new LoanPayment(
                loanId, userId, new BigDecimal("120.00"), LocalDate.of(2026, 2, 1));
        payment.updateDetails(
                new BigDecimal("120.00"),
                new BigDecimal("100.00"),
                new BigDecimal("20.00"),
                LocalDate.of(2026, 2, 1),
                "bank",
                null,
                "INR",
                null,
                null);
        when(loans.requireOwnedForUpdate(loanId, userId)).thenReturn(loan);
        when(payments.findByIdAndUserId(any(UUID.class), any(UUID.class))).thenReturn(Optional.of(payment));

        service.delete(loanId, UUID.randomUUID());

        assertThat(loan.getCurrentBalance()).isEqualByComparingTo("900.00");
        verify(payments).delete(payment);
    }

    @Test
    void paymentMustBelongToTheLoanInTheRoute() {
        LoanPayment payment = new LoanPayment(
                UUID.randomUUID(), userId, new BigDecimal("120.00"), LocalDate.of(2026, 2, 1));
        when(loans.requireOwned(loanId, userId)).thenReturn(loan("900.00"));
        when(payments.findByIdAndUserId(any(UUID.class), any(UUID.class))).thenReturn(Optional.of(payment));

        assertThatThrownBy(() -> service.one(loanId, UUID.randomUUID()))
                .isInstanceOf(ResponseStatusException.class)
                .extracting("statusCode")
                .isEqualTo(HttpStatus.NOT_FOUND);
    }

    private Loan loan(String balance) {
        Loan loan = new Loan(
                userId,
                "Personal loan",
                new BigDecimal("1000.00"),
                new BigDecimal(balance),
                LocalDate.of(2026, 1, 1));
        loan.updateDetails(
                "Personal loan",
                new BigDecimal("1000.00"),
                new BigDecimal(balance),
                new BigDecimal("7.50"),
                new BigDecimal("100.00"),
                LocalDate.of(2026, 1, 1),
                null,
                "Bank",
                "personal",
                "active",
                "INR",
                new BigDecimal("83.250000"));
        return loan;
    }

    private LoanPaymentRequest request(String amount, String principal, String interest, String currency) {
        return new LoanPaymentRequest(
                new BigDecimal(amount),
                new BigDecimal(principal),
                new BigDecimal(interest),
                LocalDate.of(2026, 2, 1),
                "bank",
                "monthly payment",
                currency,
                null,
                null);
    }
}
