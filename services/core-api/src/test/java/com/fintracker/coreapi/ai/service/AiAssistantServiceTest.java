package com.fintracker.coreapi.ai.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.fintracker.coreapi.ai.dto.AiChatRequest;
import com.fintracker.coreapi.financial.dto.response.FinancialReportRow;
import com.fintracker.coreapi.financial.service.FinancialReportingService;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.ClientHttpRequestFactory;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.UriBuilder;
import tools.jackson.databind.JsonNode;

class AiAssistantServiceTest {

    @Test
    void refusesAiRequestsWhenServerCredentialIsNotConfigured() {
        FinancialReportingService reportingService = mock(FinancialReportingService.class);
        RestClient.Builder builder = mockBuilder();
        AiAssistantService service =
                new AiAssistantService(builder, reportingService, " ", Duration.ofSeconds(3), Duration.ofSeconds(20));

        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> service.chat(new AiChatRequest("How much did I spend?", List.of())));

        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, exception.getStatusCode());
        verifyNoInteractions(reportingService);
    }

    @Test
    void sendsOwnerScopedFinancialContextAndConversationHistoryToTheProvider() {
        FinancialReportingService reportingService = mock(FinancialReportingService.class);
        when(reportingService.summarize(any(LocalDate.class), any(LocalDate.class)))
                .thenReturn(List.of(new FinancialReportRow(
                        "INCOME", "Salary", "USD", new java.math.BigDecimal("5000.00"), 2, null)));
        ProviderFixture fixture = providerFixture(reportingService, providerResponse("Your income is USD 5,000."));

        var response = fixture.service.chat(new AiChatRequest(
                "Summarize my income.",
                List.of(
                        new AiChatRequest.ChatMessage("user", "What is my salary?"),
                        new AiChatRequest.ChatMessage("assistant", "I will check your records."))));

        assertEquals("Your income is USD 5,000.", response.response());
        verify(reportingService, org.mockito.Mockito.times(2))
                .summarize(any(LocalDate.class), any(LocalDate.class));

        org.mockito.ArgumentCaptor<Object> payloadCaptor = org.mockito.ArgumentCaptor.forClass(Object.class);
        verify(fixture.requestSpec).body(payloadCaptor.capture());
        Map<?, ?> payload = (Map<?, ?>) payloadCaptor.getValue();
        Map<?, ?> instruction = (Map<?, ?>) payload.get("systemInstruction");
        List<?> instructionParts = (List<?>) instruction.get("parts");
        String systemText = String.valueOf(((Map<?, ?>) instructionParts.get(0)).get("text"));
        assertThat(systemText)
                .contains("ALL-TIME FINANCIAL SUMMARY")
                .contains("CURRENT-MONTH FINANCIAL SUMMARY")
                .contains("Salary")
                .contains("5000.00 USD");

        List<?> contents = (List<?>) payload.get("contents");
        assertThat(contents).hasSize(3);
        assertThat(contents.get(0).toString()).contains("user", "What is my salary?");
        assertThat(contents.get(1).toString()).contains("model", "I will check your records.");
        assertThat(contents.get(2).toString()).contains("user", "Summarize my income.");
        assertThat(payload.get("generationConfig").toString()).contains("700");
    }

    @Test
    void mapsAnEmptyProviderCandidateToBadGateway() {
        FinancialReportingService reportingService = mock(FinancialReportingService.class);
        when(reportingService.summarize(any(LocalDate.class), any(LocalDate.class))).thenReturn(List.of());
        ProviderFixture fixture = providerFixture(reportingService, providerResponse(""));

        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> fixture.service.chat(new AiChatRequest("Summarize my records.", List.of())));

        assertEquals(HttpStatus.BAD_GATEWAY, exception.getStatusCode());
    }

    @Test
    void mapsProviderRateLimitErrorsToSafeBadGatewayResponses() {
        FinancialReportingService reportingService = mock(FinancialReportingService.class);
        when(reportingService.summarize(any(LocalDate.class), any(LocalDate.class))).thenReturn(List.of());
        ProviderFixture fixture = providerFixture(reportingService, providerResponse("unused"));
        RestClientResponseException providerError = mock(RestClientResponseException.class);
        when(providerError.getStatusCode()).thenReturn(HttpStatus.TOO_MANY_REQUESTS);
        when(fixture.responseSpec.body(JsonNode.class)).thenThrow(providerError);

        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> fixture.service.chat(new AiChatRequest("Summarize my records.", List.of())));

        assertEquals(HttpStatus.BAD_GATEWAY, exception.getStatusCode());
        assertThat(exception.getMessage()).doesNotContain("do-not-leak-this-key");
    }

    @Test
    void mapsProviderSocketTimeoutToGatewayTimeout() {
        FinancialReportingService reportingService = mock(FinancialReportingService.class);
        when(reportingService.summarize(any(LocalDate.class), any(LocalDate.class))).thenReturn(List.of());
        ProviderFixture fixture = providerFixture(reportingService, providerResponse("unused"));
        when(fixture.responseSpec.body(JsonNode.class))
                .thenThrow(new ResourceAccessException("provider timeout", new SocketTimeoutException("timeout")));

        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> fixture.service.chat(new AiChatRequest("Summarize my records.", List.of())));

        assertEquals(HttpStatus.GATEWAY_TIMEOUT, exception.getStatusCode());
    }

    private ProviderFixture providerFixture(FinancialReportingService reportingService, JsonNode result) {
        RestClient.Builder builder = mockBuilder();
        RestClient restClient = mock(RestClient.class);
        RestClient.RequestBodyUriSpec requestSpec = mock(RestClient.RequestBodyUriSpec.class);
        RestClient.ResponseSpec responseSpec = mock(RestClient.ResponseSpec.class);
        when(builder.build()).thenReturn(restClient);
        when(restClient.post()).thenReturn(requestSpec);
        when(requestSpec.uri(org.mockito.ArgumentMatchers.<Function<UriBuilder, URI>>any()))
                .thenReturn(requestSpec);
        when(requestSpec.contentType(MediaType.APPLICATION_JSON)).thenReturn(requestSpec);
        when(requestSpec.body(any(Object.class))).thenReturn(requestSpec);
        when(requestSpec.retrieve()).thenReturn(responseSpec);
        when(responseSpec.body(JsonNode.class)).thenReturn(result);

        AiAssistantService service = new AiAssistantService(
                builder, reportingService, "do-not-leak-this-key", Duration.ofSeconds(3), Duration.ofSeconds(20));
        return new ProviderFixture(service, requestSpec, responseSpec);
    }

    private RestClient.Builder mockBuilder() {
        RestClient.Builder builder = mock(RestClient.Builder.class);
        when(builder.requestFactory(any(ClientHttpRequestFactory.class))).thenReturn(builder);
        return builder;
    }

    private JsonNode providerResponse(String answer) {
        JsonNode root = mock(JsonNode.class);
        JsonNode candidates = mock(JsonNode.class);
        JsonNode candidate = mock(JsonNode.class);
        JsonNode content = mock(JsonNode.class);
        JsonNode parts = mock(JsonNode.class);
        JsonNode part = mock(JsonNode.class);
        JsonNode text = mock(JsonNode.class);
        when(root.path("candidates")).thenReturn(candidates);
        when(candidates.path(0)).thenReturn(candidate);
        when(candidate.path("content")).thenReturn(content);
        when(content.path("parts")).thenReturn(parts);
        when(parts.path(0)).thenReturn(part);
        when(part.path("text")).thenReturn(text);
        when(text.asText("")).thenReturn(answer);
        return root;
    }

    private record ProviderFixture(
            AiAssistantService service,
            RestClient.RequestBodyUriSpec requestSpec,
            RestClient.ResponseSpec responseSpec) {}
}
