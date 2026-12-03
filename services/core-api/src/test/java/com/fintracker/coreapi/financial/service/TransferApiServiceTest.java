package com.fintracker.coreapi.financial.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fintracker.coreapi.financial.dto.request.TransferRequest;
import com.fintracker.coreapi.financial.entity.InternationalTransfer;
import com.fintracker.coreapi.financial.repository.InternationalTransferRepository;
import com.fintracker.coreapi.identity.service.AuthenticatedUserProvider;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class TransferApiServiceTest {

    @Mock private InternationalTransferRepository transfers;
    @Mock private AuthenticatedUserProvider users;

    private TransferApiService service;
    private UUID userId;

    @BeforeEach
    void setUp() {
        service = new TransferApiService(transfers, users);
        userId = UUID.randomUUID();
        when(users.getRequiredUserId()).thenReturn(userId);
    }

    @Test
    void createNormalizesTextCurrenciesStatusAndDefaultsMissingFee() {
        when(transfers.save(any(InternationalTransfer.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        service.create(request(
                "  Recipient  ",
                "  India  ",
                "usd",
                "inr",
                "83.250000",
                "83.250000",
                null));

        ArgumentCaptor<InternationalTransfer> captor = ArgumentCaptor.forClass(InternationalTransfer.class);
        verify(transfers).save(captor.capture());
        InternationalTransfer saved = captor.getValue();

        assertThat(saved.getUserId()).isEqualTo(userId);
        assertThat(saved.getRecipientName()).isEqualTo("Recipient");
        assertThat(saved.getRecipientCountry()).isEqualTo("India");
        assertThat(saved.getCurrencySent()).isEqualTo("USD");
        assertThat(saved.getCurrencyReceived()).isEqualTo("INR");
        assertThat(saved.getSentCurrency()).isEqualTo("USD");
        assertThat(saved.getReceivedCurrency()).isEqualTo("INR");
        assertThat(saved.getStatus()).isEqualTo("pending");
        assertThat(saved.getTransferFee()).isEqualByComparingTo("0.00");
        assertThat(saved.getInrEquivalent()).isEqualByComparingTo("8325.00");
    }

    @Test
    void createUsesTransferQuoteForNonUsdToInrEquivalent() {
        when(transfers.save(any(InternationalTransfer.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        service.create(request(
                "Recipient",
                "India",
                "EUR",
                "INR",
                "90.000000",
                null,
                "2.00"));

        ArgumentCaptor<InternationalTransfer> captor = ArgumentCaptor.forClass(InternationalTransfer.class);
        verify(transfers).save(captor.capture());

        assertThat(captor.getValue().getInrEquivalent()).isEqualByComparingTo("9000.00");
    }

    @Test
    void createUsesSentAmountWhenSourceCurrencyIsInr() {
        when(transfers.save(any(InternationalTransfer.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        service.create(request(
                "Recipient",
                "India",
                "INR",
                "USD",
                "0.012000",
                null,
                null));

        ArgumentCaptor<InternationalTransfer> captor = ArgumentCaptor.forClass(InternationalTransfer.class);
        verify(transfers).save(captor.capture());

        assertThat(captor.getValue().getInrEquivalent()).isEqualByComparingTo("100.00");
    }

    private TransferRequest request(
            String recipient,
            String country,
            String sentCurrency,
            String receivedCurrency,
            String exchangeRate,
            String usdToInrRate,
            String fee) {
        return new TransferRequest(
                recipient,
                country,
                new BigDecimal("100.00"),
                sentCurrency,
                new BigDecimal("8325.00"),
                receivedCurrency,
                new BigDecimal(exchangeRate),
                fee == null ? null : new BigDecimal(fee),
                "bank",
                "family support",
                " PENDING ",
                LocalDate.of(2026, 1, 10),
                null,
                "REF-1",
                usdToInrRate == null ? null : new BigDecimal(usdToInrRate),
                null);
    }
}
