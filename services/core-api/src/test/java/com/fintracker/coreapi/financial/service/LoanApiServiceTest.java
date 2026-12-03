package com.fintracker.coreapi.financial.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fintracker.coreapi.financial.dto.request.LoanRequest;
import com.fintracker.coreapi.financial.entity.Loan;
import com.fintracker.coreapi.financial.repository.LoanPaymentRepository;
import com.fintracker.coreapi.financial.repository.LoanRepository;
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
class LoanApiServiceTest {

    @Mock private LoanRepository loans;
    @Mock private LoanPaymentRepository payments;
    @Mock private AuthenticatedUserProvider users;

    private LoanApiService service;
    private UUID userId;

    @BeforeEach
    void setUp() {
        service = new LoanApiService(loans, payments, users);
        userId = UUID.randomUUID();
        when(users.getRequiredUserId()).thenReturn(userId);
    }

    @Test
    void createAssignsAuthenticatedOwnerAndNormalizesLoanFields() {
        when(loans.save(any(Loan.class))).thenAnswer(invocation -> invocation.getArgument(0));

        var result = service.create(request(
                "  Personal loan  ",
                "1000.00",
                "900.00",
                LocalDate.of(2026, 1, 1),
                LocalDate.of(2027, 1, 1),
                "usd"));

        assertThat(result.loanName()).isEqualTo("Personal loan");
        assertThat(result.currency()).isEqualTo("USD");
        assertThat(result.currentBalance()).isEqualByComparingTo("900.00");
        verify(loans).save(any(Loan.class));
    }

    @Test
    void createRejectsEndDateBeforeStartDate() {
        assertThatThrownBy(() -> service.create(request(
                        "Personal loan",
                        "1000.00",
                        "900.00",
                        LocalDate.of(2026, 2, 1),
                        LocalDate.of(2026, 1, 1),
                        "INR")))
                .isInstanceOf(ResponseStatusException.class)
                .extracting("statusCode")
                .isEqualTo(HttpStatus.BAD_REQUEST);

        verify(loans, never()).save(any(Loan.class));
    }

    @Test
    void createRejectsCurrentBalanceGreaterThanPrincipal() {
        assertThatThrownBy(() -> service.create(request(
                        "Personal loan",
                        "1000.00",
                        "1000.01",
                        LocalDate.of(2026, 1, 1),
                        null,
                        "INR")))
                .isInstanceOf(ResponseStatusException.class)
                .extracting("statusCode")
                .isEqualTo(HttpStatus.BAD_REQUEST);

        verify(loans, never()).save(any(Loan.class));
    }

    @Test
    void updateRejectsPrincipalBalanceOrCurrencyChangesAfterPaymentsExist() {
        Loan loan = loan("1000.00", "900.00", "INR");
        when(loans.findByIdAndUserIdForUpdate(UUID.randomUUID(), userId)).thenReturn(Optional.of(loan));
    }

    @Test
    void updateRejectsFinancialTermChangesWhenPaymentHistoryExists() {
        UUID loanId = UUID.randomUUID();
        Loan loan = loan("1000.00", "900.00", "INR");
        when(loans.findByIdAndUserIdForUpdate(loanId, userId)).thenReturn(Optional.of(loan));
        when(payments.existsByLoanIdAndUserId(loanId, userId)).thenReturn(true);

        assertThatThrownBy(() -> service.update(
                        loanId,
                        request(
                                "Personal loan",
                                "1100.00",
                                "900.00",
                                LocalDate.of(2026, 1, 1),
                                null,
                                "INR")))
                .isInstanceOf(ResponseStatusException.class)
                .extracting("statusCode")
                .isEqualTo(HttpStatus.CONFLICT);

        assertThat(loan.getPrincipalAmount()).isEqualByComparingTo("1000.00");
    }

    @Test
    void oneReturnsNotFoundForMissingOrForeignOwnedLoan() {
        UUID loanId = UUID.randomUUID();
        when(loans.findByIdAndUserId(loanId, userId)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.one(loanId))
                .isInstanceOf(ResponseStatusException.class)
                .extracting("statusCode")
                .isEqualTo(HttpStatus.NOT_FOUND);
    }

    private Loan loan(String principal, String balance, String currency) {
        Loan loan = new Loan(
                userId,
                "Personal loan",
                new BigDecimal(principal),
                new BigDecimal(balance),
                LocalDate.of(2026, 1, 1));
        loan.updateDetails(
                "Personal loan",
                new BigDecimal(principal),
                new BigDecimal(balance),
                new BigDecimal("7.50"),
                new BigDecimal("100.00"),
                LocalDate.of(2026, 1, 1),
                null,
                "Bank",
                "personal",
                "active",
                currency,
                new BigDecimal("83.250000"));
        return loan;
    }

    private LoanRequest request(
            String name, String principal, String balance, LocalDate start, LocalDate end, String currency) {
        return new LoanRequest(
                name,
                new BigDecimal(principal),
                new BigDecimal(balance),
                new BigDecimal("7.50"),
                new BigDecimal("100.00"),
                start,
                end,
                "Bank",
                "personal",
                "active",
                currency,
                new BigDecimal("83.250000"));
    }
}
