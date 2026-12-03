package com.fintracker.coreapi.ai.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verifyNoInteractions;

import com.fintracker.coreapi.ai.dto.AiChatRequest;
import com.fintracker.coreapi.financial.service.FinancialReportingService;
import com.fintracker.coreapi.financial.dto.response.FinancialReportRow;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import org.springframework.http.HttpMethod;
import java.net.SocketTimeoutException;

class AiAssistantServiceTest {

    @Test
    void refusesAiRequestsWhenServerCredentialIsNotConfigured() {
        FinancialReportingService reportingService = mock(FinancialReportingService.class);
        AiAssistantService service =
                new AiAssistantService(
                        RestClient.builder(), reportingService, " ", Duration.ofSeconds(3), Duration.ofSeconds(20));

        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> service.chat(new AiChatRequest("How much did I spend?", List.of())));

        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, exception.getStatusCode());
        verifyNoInteractions(reportingService);
    }
}
    @Test
    void sendsOwnerScopedFinancialContextAndConversationHistoryToTheProvider() {
        FinancialReportingService reportingService = mock(FinancialReportingService.class);
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        when(reportingService.summarize(any(LocalDate.class), any(LocalDate.class)))
                .thenReturn(List.of(new FinancialReportRow(
                        "INCOME", "Salary", "USD", new BigDecimal("5000.00"), 2, null)));

        server.expect(requestTo(org.hamcrest.Matchers.containsString(
                        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent")))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Content-Type", MediaType.APPLICATION_JSON_VALUE))
                .andExpect(content().string(org.hamcrest.Matchers.containsString("ALL-TIME FINANCIAL SUMMARY")))
                .andExpect(content().string(org.hamcrest.Matchers.containsString("CURRENT-MONTH FINANCIAL SUMMARY")))
                .andExpect(content().string(org.hamcrest.Matchers.containsString("Salary")))
                .andExpect(content().string(org.hamcrest.Matchers.containsString("\\"role\\":\\"model\\"")))
                .andRespond(withSuccess("""
                        {"candidates":[{"content":{"parts":[{"text":"Your income is USD 5,000."}]}}]}
                        """, MediaType.APPLICATION_JSON));

        AiAssistantService service = new AiAssistantService(
                builder, reportingService, "unit-test-api-key", Duration.ofSeconds(3), Duration.ofSeconds(20));

        var response = service.chat(new AiChatRequest(
                "Summarize my income.",
                List.of(
                        new AiChatRequest.ChatMessage("user", "What is my salary?"),
                        new AiChatRequest.ChatMessage("assistant", "I will check your records."))));

        assertEquals("Your income is USD 5,000.", response.response());
        org.mockito.Mockito.verify(reportingService, org.mockito.Mockito.times(2))
                .summarize(any(LocalDate.class), any(LocalDate.class));
        server.verify();
    }

    @Test
    void mapsAnEmptyProviderCandidateToBadGateway() {
        FinancialReportingService reportingService = mock(FinancialReportingService.class);
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        when(reportingService.summarize(any(LocalDate.class), any(LocalDate.class))).thenReturn(List.of());
        server.expect(requestTo(org.hamcrest.Matchers.containsString("generateContent")))
                .andRespond(withSuccess("""
                        {"candidates":[]}
                        """, MediaType.APPLICATION_JSON));

        AiAssistantService service = new AiAssistantService(
                builder, reportingService, "unit-test-api-key", Duration.ofSeconds(3), Duration.ofSeconds(20));

        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> service.chat(new AiChatRequest("Summarize my records.", List.of())));

        assertEquals(HttpStatus.BAD_GATEWAY, exception.getStatusCode());
        server.verify();
    }

    @Test
    void mapsProviderRateLimitErrorsToSafeBadGatewayResponses() {
        FinancialReportingService reportingService = mock(FinancialReportingService.class);
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        when(reportingService.summarize(any(LocalDate.class), any(LocalDate.class))).thenReturn(List.of());
        server.expect(requestTo(org.hamcrest.Matchers.containsString("generateContent")))
                .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));

        AiAssistantService service = new AiAssistantService(
                builder, reportingService, "do-not-leak-this-key", Duration.ofSeconds(3), Duration.ofSeconds(20));

        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> service.chat(new AiChatRequest("Summarize my records.", List.of())));

        assertEquals(HttpStatus.BAD_GATEWAY, exception.getStatusCode());
        org.junit.jupiter.api.Assertions.assertFalse(exception.getMessage().contains("do-not-leak-this-key"));
        server.verify();
    }

    @Test
    void mapsProviderSocketTimeoutToGatewayTimeout() {
        FinancialReportingService reportingService = mock(FinancialReportingService.class);
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        when(reportingService.summarize(any(LocalDate.class), any(LocalDate.class))).thenReturn(List.of());
        server.expect(requestTo(org.hamcrest.Matchers.containsString("generateContent")))
                .andRespond(withException(new SocketTimeoutException("provider timeout")));

        AiAssistantService service = new AiAssistantService(
                builder, reportingService, "unit-test-api-key", Duration.ofSeconds(3), Duration.ofSeconds(20));

        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> service.chat(new AiChatRequest("Summarize my records.", List.of())));

        assertEquals(HttpStatus.GATEWAY_TIMEOUT, exception.getStatusCode());
        server.verify();
    }

