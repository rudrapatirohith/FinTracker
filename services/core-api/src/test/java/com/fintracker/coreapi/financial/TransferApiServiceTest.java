package com.fintracker.coreapi.financial;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fintracker.coreapi.financial.dto.request.TransferRequest;
import com.fintracker.coreapi.financial.entity.InternationalTransfer;
import com.fintracker.coreapi.financial.repository.InternationalTransferRepository;
import com.fintracker.coreapi.financial.service.TransferApiService;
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
class TransferApiServiceTest {
    @Mock private InternationalTransferRepository transfers;

    private final AuthenticatedUserProvider users = new AuthenticatedUserProvider();
    private TransferApiService service;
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
        service = new TransferApiService(transfers, users);
        when(transfers.save(any(InternationalTransfer.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));
    }

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void createNormalizesRecipientCurrencyAndStatusAndUsesServerCalculatedHistoricalEquivalent() {
        service.create(request(" usd ", " inr ", "100.00", "82.500000",
                "83.125000", "COMPLETED"));

        InternationalTransfer saved = savedTransfer();
        assertThat(saved.getUserId()).isEqualTo(userId);
        assertThat(saved.getRecipientName()).isEqualTo("Recipient Name");
        assertThat(saved.getRecipientCountry()).isEqualTo("India");
        assertThat(saved.getCurrencySent()).isEqualTo("USD");
        assertThat(saved.getSentCurrency()).isEqualTo("USD");
        assertThat(saved.getCurrencyReceived()).isEqualTo("INR");
        assertThat(saved.getReceivedCurrency()).isEqualTo("INR");
        assertThat(saved.getStatus()).isEqualTo("completed");
        assertThat(saved.getTransferFee()).isEqualByComparingTo("0.00");
        assertThat(saved.getInrEquivalent()).isEqualByComparingTo("8312.50");
    }

    @Test
    void usdToInrTransferFallsBackToItsTransferRateWhenSeparateReferenceRateIsMissing() {
        service.create(request("USD", "INR", "100.00", "82.500000", null, "pending"));

        assertThat(savedTransfer().getInrEquivalent()).isEqualByComparingTo("8250.00");
    }

    @Test
    void nonUsdTransferToInrUsesTheTransferQuoteAndSentAmount() {
        service.create(request("EUR", "INR", "100.00", "90.000000", null, "completed"));

        // The INR equivalent is based on the sent amount and transfer quote,
        // not the received amount, which may already reflect fees.
        assertThat(savedTransfer().getInrEquivalent()).isEqualByComparingTo("9000.00");
    }

    @Test
    void inrSourceTransferUsesItsSentAmountAsTheInrEquivalent() {
        service.create(request("INR", "USD", "5000.00", "0.012000", "83.250000", "completed"));

        assertThat(savedTransfer().getInrEquivalent()).isEqualByComparingTo("5000.00");
    }

    @Test
    void usdReceivedTransferCanUseTheUsdReferenceRateWhenSourceIsAnotherCurrency() {
        service.create(request("EUR", "USD", "100.00", "1.100000", "83.250000", "completed"));

        assertThat(savedTransfer().getInrEquivalent()).isEqualByComparingTo("9135.00");
    }

    private InternationalTransfer savedTransfer() {
        ArgumentCaptor<InternationalTransfer> captor = ArgumentCaptor.forClass(InternationalTransfer.class);
        verify(transfers).save(captor.capture());
        return captor.getValue();
    }

    private TransferRequest request(
            String sentCurrency,
            String receivedCurrency,
            String amountSent,
            String transferRate,
            String usdToInrRate,
            String status) {
        BigDecimal receivedAmount = receivedCurrency.equalsIgnoreCase("INR")
                ? new BigDecimal("8250.00")
                : new BigDecimal("60.00");
        return new TransferRequest(
                "  Recipient Name  ",
                "  India  ",
                new BigDecimal(amountSent),
                sentCurrency,
                receivedAmount,
                receivedCurrency,
                new BigDecimal(transferRate),
                null,
                "Bank Transfer",
                "Family support",
                status,
                LocalDate.of(2026, 1, 10),
                null,
                "FT-UNIT-001",
                usdToInrRate == null ? null : new BigDecimal(usdToInrRate),
                null);
    }
}
