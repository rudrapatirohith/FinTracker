package com.fintracker.coreapi.financial;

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
import com.fintracker.coreapi.financial.service.LoanApiService;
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

@ExtendWith(MockitoExtension.class)
class LoanApiServiceTest {
    @Mock private LoanRepository loans;
    @Mock private LoanPaymentRepository payments;

    private final AuthenticatedUserProvider users = new AuthenticatedUserProvider();
    private LoanApiService service;
    private UUID userId;

    @BeforeEach
    void setUp() {
        userId = UUID.randomUUID();
        Jwt jwt = Jwt.withTokenValue("unit-test-token")
                .header("alg", "HS256")
                .subject(userId.toString())
                .build();
        SecurityContextHolder.getContext()
                .setAuthentication(new TestingAuthenticationToken(jwt, "credentials", "ROLE_USER"));
        service = new LoanApiService(loans, payments, users);
    }

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void createDerivesOwnerFromSecurityContextAndNormalizesLoanFields() {
        when(loans.save(any(Loan.class))).thenAnswer(invocation -> invocation.getArgument(0));

        service.create(request("Personal loan", "1000.00", "900.00", "INR"));

        org.mockito.ArgumentCaptor<Loan> captor = org.mockito.ArgumentCaptor.forClass(Loan.class);
        verify(loans).save(captor.capture());
        Loan saved = captor.getValue();
        assertThat(saved.getUserId()).isEqualTo(userId);
        assertThat(saved.getLoanName()).isEqualTo("Personal loan");
        assertThat(saved.getCurrency()).isEqualTo("INR");
    }

    @Test
    void createRejectsBalanceGreaterThanPrincipal() {
        assertThatThrownBy(() -> service.create(request("Personal loan", "1000.00", "1100.00", "INR")))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("currentBalance cannot exceed principalAmount");
        verify(loans, never()).save(any(Loan.class));
    }

    @Test
    void createRejectsEndDateBeforeStartDate() {
        LoanRequest invalid = new LoanRequest("Personal loan", new BigDecimal("1000.00"),
                new BigDecimal("900.00"), null, null, LocalDate.of(2026, 2, 1),
                LocalDate.of(2026, 1, 1), null, null, "active", "INR", null);

        assertThatThrownBy(() -> service.create(invalid))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("endDate must be on or after startDate");
        verify(loans, never()).save(any(Loan.class));
    }

    @Test
    void updateRejectsPrincipalBalanceOrCurrencyChangesAfterPaymentHistoryExists() {
        UUID loanId = UUID.randomUUID();
        Loan existing = new Loan(userId, "Personal loan", new BigDecimal("1000.00"),
                new BigDecimal("900.00"), LocalDate.of(2025, 1, 1));
        existing.updateDetails("Personal loan", new BigDecimal("1000.00"), new BigDecimal("900.00"),
                null, null, LocalDate.of(2025, 1, 1), null, null, null, "active", "INR", null);
        when(loans.findByIdAndUserIdForUpdate(loanId, userId)).thenReturn(Optional.of(existing));
        when(payments.existsByLoanIdAndUserId(loanId, userId)).thenReturn(true);

        assertThatThrownBy(() -> service.update(loanId, request("Changed loan", "1200.00", "900.00", "USD")))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("cannot be changed after loan payments exist");

        assertThat(existing.getPrincipalAmount()).isEqualByComparingTo("1000.00");
        assertThat(existing.getCurrency()).isEqualTo("INR");
    }

    @Test
    void updateAllowsNonAccountingMetadataChangesWhenPaymentHistoryExists() {
        UUID loanId = UUID.randomUUID();
        Loan existing = new Loan(userId, "Personal loan", new BigDecimal("1000.00"),
                new BigDecimal("900.00"), LocalDate.of(2025, 1, 1));
        existing.updateDetails("Personal loan", new BigDecimal("1000.00"), new BigDecimal("900.00"),
                null, null, LocalDate.of(2025, 1, 1), null, null, null, "active", "INR", null);
        when(loans.findByIdAndUserIdForUpdate(loanId, userId)).thenReturn(Optional.of(existing));
        when(payments.existsByLoanIdAndUserId(loanId, userId)).thenReturn(true);

        service.update(loanId, request("Updated loan label", "1000.00", "900.00", "INR"));

        assertThat(existing.getLoanName()).isEqualTo("Updated loan label");
    }

    private LoanRequest request(String name, String principal, String balance, String currency) {
        return new LoanRequest(name, new BigDecimal(principal), new BigDecimal(balance),
                new BigDecimal("5.00"), new BigDecimal("100.00"),
                LocalDate.of(2025, 1, 1), null, "Bank", "personal", "active", currency,
                currency.equals("USD") ? new BigDecimal("83.000000") : null);
    }
}
