package com.fintracker.coreapi.financial;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import com.fintracker.coreapi.financial.dto.request.IncomeRequest;
import com.fintracker.coreapi.financial.dto.request.MonthlyExpenseRequest;
import com.fintracker.coreapi.financial.dto.request.ScheduledPaymentRequest;
import com.fintracker.coreapi.financial.entity.Income;
import com.fintracker.coreapi.financial.entity.MonthlyExpense;
import com.fintracker.coreapi.financial.entity.ScheduledPayment;
import com.fintracker.coreapi.financial.repository.IncomeRepository;
import com.fintracker.coreapi.financial.repository.MonthlyExpenseRepository;
import com.fintracker.coreapi.financial.repository.ScheduledPaymentRepository;
import com.fintracker.coreapi.financial.service.IncomeService;
import com.fintracker.coreapi.financial.service.MonthlyExpenseService;
import com.fintracker.coreapi.financial.service.ScheduledPaymentService;
import com.fintracker.coreapi.identity.service.AuthenticatedUserProvider;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;

@ExtendWith(MockitoExtension.class)
class FinancialCrudServicesTest {
    @Mock private IncomeRepository incomes;
    @Mock private MonthlyExpenseRepository expenses;
    @Mock private ScheduledPaymentRepository scheduledPayments;

    private final AuthenticatedUserProvider users = new AuthenticatedUserProvider();
    private UUID userId;

    @BeforeEach
    void setUp() {
        userId = UUID.randomUUID();
        Jwt jwt = Jwt.withTokenValue("financial-crud-unit-test-token")
                .header("alg", "HS256")
                .subject(userId.toString())
                .build();
        SecurityContextHolder.getContext().setAuthentication(
                new TestingAuthenticationToken(jwt, "credentials", "ROLE_USER"));
    }

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void incomeCreateTrimsSourceAndAppliesCurrencyAndRecurrenceDefaults() {
        when(incomes.save(any(Income.class))).thenAnswer(invocation -> invocation.getArgument(0));
        IncomeService service = new IncomeService(incomes, users);
        IncomeRequest request = new IncomeRequest(
                "  Salary  ",
                new BigDecimal("5000.00"),
                null,
                "Earnings",
                "Monthly salary",
                LocalDate.of(2026, 11, 1),
                null,
                null,
                new BigDecimal("83.250000"),
                new BigDecimal("416250.00"));

        service.create(request);

        ArgumentCaptor<Income> captor = ArgumentCaptor.forClass(Income.class);
        org.mockito.Mockito.verify(incomes).save(captor.capture());
        Income saved = captor.getValue();
        assertThat(saved.getUserId()).isEqualTo(userId);
        assertThat(saved.getSource()).isEqualTo("Salary");
        assertThat(saved.getCurrency()).isEqualTo("USD");
        assertThat(saved.getRecurring()).isFalse();
        assertThat(saved.getExchangeRate()).isEqualByComparingTo("83.250000");
        assertThat(saved.getInrEquivalent()).isEqualByComparingTo("416250.00");
    }

    @Test
    void monthlyExpenseCreateNormalizesCurrencyAndPreservesHistoricalConversion() {
        when(expenses.save(any(MonthlyExpense.class))).thenAnswer(invocation -> invocation.getArgument(0));
        MonthlyExpenseService service = new MonthlyExpenseService(expenses, users);
        MonthlyExpenseRequest request = new MonthlyExpenseRequest(
                "  Groceries  ",
                new BigDecimal("125.50"),
                " usd ",
                new BigDecimal("83.250000"),
                new BigDecimal("10447.88"),
                "Food",
                LocalDate.of(2026, 11, 2),
                "Card",
                "Weekly shopping",
                null);

        service.create(request);

        ArgumentCaptor<MonthlyExpense> captor = ArgumentCaptor.forClass(MonthlyExpense.class);
        org.mockito.Mockito.verify(expenses).save(captor.capture());
        MonthlyExpense saved = captor.getValue();
        assertThat(saved.getUserId()).isEqualTo(userId);
        assertThat(saved.getExpenseName()).isEqualTo("Groceries");
        assertThat(saved.getCurrency()).isEqualTo("USD");
        assertThat(saved.getExchangeRate()).isEqualByComparingTo("83.250000");
        assertThat(saved.getInrEquivalent()).isEqualByComparingTo("10447.88");
    }

    @Test
    void scheduledPaymentCreateAppliesSafeDefaultsAndNormalizesStatus() {
        when(scheduledPayments.save(any(ScheduledPayment.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));
        ScheduledPaymentService service = new ScheduledPaymentService(scheduledPayments, users);
        ScheduledPaymentRequest request = new ScheduledPaymentRequest(
                "  Electricity  ",
                new BigDecimal("80.00"),
                " ",
                null,
                null,
                "Utilities",
                "Power company",
                LocalDate.of(2026, 12, 15),
                "once",
                null,
                null,
                " ",
                null,
                "Monthly bill");

        service.create(request);

        ArgumentCaptor<ScheduledPayment> captor = ArgumentCaptor.forClass(ScheduledPayment.class);
        org.mockito.Mockito.verify(scheduledPayments).save(captor.capture());
        ScheduledPayment saved = captor.getValue();
        assertThat(saved.getUserId()).isEqualTo(userId);
        assertThat(saved.getPaymentName()).isEqualTo("Electricity");
        assertThat(saved.getCurrency()).isEqualTo("USD");
        assertThat(saved.getRecurring()).isFalse();
        assertThat(saved.getAutoPay()).isFalse();
        assertThat(saved.getStatus()).isEqualTo("pending");
        assertThat(saved.getReminderDays()).isEqualTo(3);
    }
}
