package com.fintracker.coreapi.financial;

import static org.assertj.core.api.Assertions.assertThat;

import com.fintracker.coreapi.financial.dto.request.LoanPaymentRequest;
import com.fintracker.coreapi.financial.dto.request.LoanRequest;
import com.fintracker.coreapi.financial.dto.request.TransferRequest;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;
import java.math.BigDecimal;
import java.time.LocalDate;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * Exercises Jakarta Bean Validation constraints on financial API request DTOs.
 *
 * <p>These tests run without Spring or PostgreSQL. Service-level cross-field
 * rules and actual HTTP error serialization are covered in their respective
 * service and MVC/PostgreSQL integration suites.</p>
 */
class FinancialRequestValidationTest {
    private static ValidatorFactory validatorFactory;
    private static Validator validator;

    @BeforeAll
    static void createValidator() {
        validatorFactory = Validation.buildDefaultValidatorFactory();
        validator = validatorFactory.getValidator();
    }

    @AfterAll
    static void closeValidator() {
        validatorFactory.close();
    }

    @Test
    void loanPaymentAcceptsValidPrincipalAndInterestBreakdown() {
        LoanPaymentRequest request = new LoanPaymentRequest(
                new BigDecimal("120.00"), new BigDecimal("100.00"), new BigDecimal("20.00"),
                LocalDate.of(2026, 1, 10), "Bank transfer", "Monthly payment", "INR", null, null);

        assertThat(validator.validate(request)).isEmpty();
        assertThat(request.isBreakdownValid()).isTrue();
    }

    @Test
    void loanPaymentRejectsTotalThatDoesNotEqualPrincipalAndInterest() {
        LoanPaymentRequest request = new LoanPaymentRequest(
                new BigDecimal("120.00"), new BigDecimal("90.00"), new BigDecimal("20.00"),
                LocalDate.of(2026, 1, 10), "Bank transfer", null, "INR", null, null);

        assertThat(request.isBreakdownValid()).isFalse();
        assertThat(validator.validate(request))
                .anySatisfy(violation -> assertThat(violation.getMessage())
                        .contains("amount must equal principalAmount plus interestAmount"));
    }

    @Test
    void loanPaymentRejectsUnsupportedCurrencyAndExcessivePrecision() {
        LoanPaymentRequest request = new LoanPaymentRequest(
                new BigDecimal("120.001"), new BigDecimal("100.001"), new BigDecimal("20.00"),
                LocalDate.of(2026, 1, 10), null, null, "EUR", null, null);

        assertThat(validator.validate(request)).hasSizeGreaterThanOrEqualTo(3);
    }

    @Test
    void transferRequiresSupportedCurrenciesPositiveAmountsAndExchangeRate() {
        TransferRequest request = transfer("XYZ", "INR", "0.00", "0.000000");

        assertThat(validator.validate(request)).isNotEmpty();
    }

    @Test
    void transferAcceptsSupportedCurrencyCodesAndBoundedHistoricalRate() {
        TransferRequest request = transfer("USD", "INR", "100.00", "83.250000");

        assertThat(validator.validate(request)).isEmpty();
    }

    @Test
    void transferRejectsNegativeInrEquivalent() {
        TransferRequest request = new TransferRequest(
                "Recipient", "India", new BigDecimal("100.00"), "USD",
                new BigDecimal("8325.00"), "INR", new BigDecimal("83.250000"),
                BigDecimal.ZERO, "Bank", "Family support", "completed",
                LocalDate.of(2026, 1, 10), null, null,
                new BigDecimal("83.250000"), new BigDecimal("-1.00"));

        assertThat(validator.validate(request))
                .anySatisfy(violation -> assertThat(violation.getMessage())
                        .contains("INR equivalent cannot be negative"));
    }

    @Test
    void loanRequiresSupportedCurrencyAndPositivePrincipal() {
        LoanRequest request = new LoanRequest(
                "Personal loan", BigDecimal.ZERO, BigDecimal.ZERO, null, null,
                LocalDate.of(2026, 1, 1), null, null, "personal", "active", "EUR", null);

        assertThat(validator.validate(request)).isNotEmpty();
    }

    private TransferRequest transfer(String sentCurrency, String receivedCurrency, String sentAmount, String rate) {
        return new TransferRequest(
                "Recipient", "India", new BigDecimal(sentAmount), sentCurrency,
                new BigDecimal("8325.00"), receivedCurrency, new BigDecimal(rate),
                BigDecimal.ZERO, "Bank", "Family support", "completed",
                LocalDate.of(2026, 1, 10), null, null,
                new BigDecimal("83.250000"), new BigDecimal("8325.00"));
    }
}
