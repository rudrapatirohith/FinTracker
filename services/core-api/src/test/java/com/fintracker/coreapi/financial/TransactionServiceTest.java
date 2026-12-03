package com.fintracker.coreapi.financial;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fintracker.coreapi.financial.dto.request.TransactionRequest;
import com.fintracker.coreapi.financial.entity.FinancialTransaction;
import com.fintracker.coreapi.financial.repository.FinancialTransactionRepository;
import com.fintracker.coreapi.financial.service.TransactionService;
import com.fintracker.coreapi.identity.service.AuthenticatedUserProvider;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Optional;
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
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
class TransactionServiceTest {
    @Mock private FinancialTransactionRepository repository;

    private final AuthenticatedUserProvider users = new AuthenticatedUserProvider();
    private TransactionService service;
    private UUID userId;

    @BeforeEach
    void setUp() {
        userId = UUID.randomUUID();
        Jwt jwt = Jwt.withTokenValue("transaction-unit-test-token")
                .header("alg", "HS256")
                .subject(userId.toString())
                .build();
        SecurityContextHolder.getContext().setAuthentication(
                new TestingAuthenticationToken(jwt, "credentials", "ROLE_USER"));
        service = new TransactionService(repository, users);
    }

    @AfterEach
    void clearSecurityContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void createDerivesOwnerTrimsFieldsDefaultsCurrencyAndCopiesTags() {
        String[] inputTags = {"food", "lunch"};
        when(repository.save(any(FinancialTransaction.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        service.create(request(" expense ", " dining ", null, inputTags));

        ArgumentCaptor<FinancialTransaction> captor = ArgumentCaptor.forClass(FinancialTransaction.class);
        verify(repository).save(captor.capture());
        FinancialTransaction saved = captor.getValue();
        assertThat(saved.getUserId()).isEqualTo(userId);
        assertThat(saved.getType()).isEqualTo("expense");
        assertThat(saved.getCategory()).isEqualTo("dining");
        assertThat(saved.getCurrency()).isEqualTo("USD");

        inputTags[0] = "mutated-after-create";
        assertThat(saved.getTags()).containsExactly("food", "lunch");
        String[] exposedTags = saved.getTags();
        exposedTags[1] = "mutated-after-read";
        assertThat(saved.getTags()).containsExactly("food", "lunch");
    }

    @Test
    void createRejectsUnknownOrForeignCanonicalReferenceBeforePersistence() {
        UUID referenceId = UUID.randomUUID();
        when(repository.existsCanonicalSourceForUser(referenceId, userId)).thenReturn(false);

        assertThatThrownBy(() -> service.create(request("expense", "food", referenceId, null)))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("referenceId must identify a financial source record owned by the signed-in user");

        verify(repository, never()).save(any(FinancialTransaction.class));
    }

    @Test
    void createAcceptsAReferenceVerifiedForTheAuthenticatedOwner() {
        UUID referenceId = UUID.randomUUID();
        when(repository.existsCanonicalSourceForUser(referenceId, userId)).thenReturn(true);
        when(repository.save(any(FinancialTransaction.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        service.create(request("expense", "food", referenceId, null));

        ArgumentCaptor<FinancialTransaction> captor = ArgumentCaptor.forClass(FinancialTransaction.class);
        verify(repository).save(captor.capture());
        assertThat(captor.getValue().getReferenceId()).isEqualTo(referenceId);
        verify(repository).existsCanonicalSourceForUser(referenceId, userId);
    }

    @Test
    void updatePreservesExistingCanonicalReferenceWhenRequestOmitsReferenceId() {
        UUID transactionId = UUID.randomUUID();
        UUID canonicalReference = UUID.randomUUID();
        FinancialTransaction existing = new FinancialTransaction(
                userId, "expense", "food", new BigDecimal("25.00"), LocalDate.of(2026, 1, 1));
        existing.updateDetails("expense", "food", null, new BigDecimal("25.00"), "USD",
                "Lunch", "Cafe", LocalDate.of(2026, 1, 1), "card", canonicalReference,
                new String[] {"food"});
        when(repository.findByIdAndUserId(transactionId, userId)).thenReturn(Optional.of(existing));

        service.update(transactionId, request("expense", "dining", null, new String[] {"dinner"}));

        assertThat(existing.getReferenceId()).isEqualTo(canonicalReference);
        assertThat(existing.getCategory()).isEqualTo("dining");
        verify(repository, never()).existsCanonicalSourceForUser(any(UUID.class), any(UUID.class));
    }

    @Test
    void updateRejectsReplacingTheReferenceWithAnotherUsersCanonicalRecord() {
        UUID transactionId = UUID.randomUUID();
        UUID foreignReference = UUID.randomUUID();
        FinancialTransaction existing = new FinancialTransaction(
                userId, "expense", "food", new BigDecimal("25.00"), LocalDate.of(2026, 1, 1));
        when(repository.findByIdAndUserId(transactionId, userId)).thenReturn(Optional.of(existing));
        when(repository.existsCanonicalSourceForUser(foreignReference, userId)).thenReturn(false);

        assertThatThrownBy(() -> service.update(
                        transactionId, request("expense", "food", foreignReference, null)))
                .isInstanceOf(ResponseStatusException.class);
    }

    private TransactionRequest request(String type, String category, UUID referenceId, String[] tags) {
        return new TransactionRequest(
                type,
                category,
                "subcategory",
                new BigDecimal("42.50"),
                null,
                "Unit test transaction",
                "Test merchant",
                LocalDate.of(2026, 11, 3),
                "card",
                referenceId,
                tags);
    }
}
