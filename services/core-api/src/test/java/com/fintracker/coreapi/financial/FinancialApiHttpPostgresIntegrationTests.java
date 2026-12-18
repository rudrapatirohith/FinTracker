package com.fintracker.coreapi.financial;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.fintracker.coreapi.financial.dto.request.IncomeRequest;
import com.fintracker.coreapi.financial.dto.request.LoanPaymentRequest;
import com.fintracker.coreapi.financial.dto.request.LoanRequest;
import com.fintracker.coreapi.financial.dto.request.MonthlyExpenseRequest;
import com.fintracker.coreapi.financial.dto.request.ScheduledPaymentRequest;
import com.fintracker.coreapi.financial.dto.request.TransactionRequest;
import com.fintracker.coreapi.financial.dto.request.TransferRequest;
import com.fintracker.coreapi.identity.entity.AppUser;
import com.fintracker.coreapi.identity.repository.AppUserRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * End-to-end HTTP contract tests for the remaining financial controllers.
 *
 * <p>Each request passes through Spring Security, CSRF, controller validation,
 * the application service, JPA repositories, Flyway schema, and real
 * PostgreSQL. These tests complement service-level ownership tests and the
 * dedicated income HTTP contract suite.</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Testcontainers
class FinancialApiHttpPostgresIntegrationTests {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("fintracker_financial_http_test")
            .withUsername("fintracker_test")
            .withPassword("test_password");

    @DynamicPropertySource
    static void configureDatabase(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("spring.flyway.enabled", () -> true);
        registry.add("spring.jpa.hibernate.ddl-auto", () -> "validate");
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private AppUserRepository users;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper objectMapper;

    @BeforeEach
    void cleanDatabase() {
        jdbc.update("DELETE FROM app_users");
    }

    @Test
    void monthlyExpenseHttpCrudPersistsAndReturnsTheUpdatedRecord() throws Exception {
        UUID ownerId = createUser("monthly-expense.http@example.test");

        MvcResult created = postJson("/api/v1/monthly-expenses", ownerId, monthlyExpense("Rent", "150.00"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.expenseName").value("Rent"))
                .andReturn();
        String id = responseId(created);

        getJson("/api/v1/monthly-expenses/" + id, ownerId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.amount").value(150.00));

        putJson("/api/v1/monthly-expenses/" + id, ownerId, monthlyExpense("Rent", "175.00"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.amount").value(175.00));

        deleteJson("/api/v1/monthly-expenses/" + id, ownerId)
                .andExpect(status().isNoContent());
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM monthly_expenses WHERE id = ?::uuid",
                Integer.class, id)).isZero();
    }

    @Test
    void monthlyExpensePaymentAccountPersistsWithoutCreatingStatementProvenance() throws Exception {
        UUID ownerId = createUser("monthly-expense.account@example.test");
        MvcResult created = postJson("/api/v1/monthly-expenses", ownerId,
                        monthlyExpense("Manual groceries", "42.50", "CHASE_CREDIT"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.paymentAccountCode").value("CHASE_CREDIT"))
                .andReturn();
        String id = responseId(created);

        assertThat(jdbc.queryForObject(
                "SELECT payment_account_code FROM monthly_expenses WHERE id = ?::uuid", String.class, id))
                .isEqualTo("CHASE_CREDIT");
        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM monthly_expenses WHERE id = ?::uuid AND source_account_code IS NULL AND source_row_key IS NULL AND source_import_batch_id IS NULL",
                Integer.class, id)).isEqualTo(1);

        putJson("/api/v1/monthly-expenses/" + id, ownerId,
                        monthlyExpense("Manual groceries", "42.50", "BOFA_CREDIT"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paymentAccountCode").value("BOFA_CREDIT"));
        getJson("/api/v1/monthly-expenses/" + id, ownerId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paymentAccountCode").value("BOFA_CREDIT"));
    }

    @Test
    void monthlyExpenseRejectsUnknownPaymentAccountCode() throws Exception {
        UUID ownerId = createUser("monthly-expense.invalid-account@example.test");
        postJson("/api/v1/monthly-expenses", ownerId,
                        monthlyExpense("Invalid account", "10.00", "UNRECOGNIZED_ACCOUNT"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void loanAndNestedLoanPaymentHttpLifecycleMaintainsPrincipalBalance() throws Exception {
        UUID ownerId = createUser("loan-payment.http@example.test");

        MvcResult loanCreated = postJson("/api/v1/loans", ownerId, loanRequest())
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.currentBalance").value(900.00))
                .andReturn();
        String loanId = responseId(loanCreated);

        MvcResult paymentCreated = postJson(
                        "/api/v1/loans/" + loanId + "/payments", ownerId, loanPayment("120.00", "100.00", "20.00"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.principalAmount").value(100.00))
                .andReturn();
        String paymentId = responseId(paymentCreated);

        getJson("/api/v1/loans/" + loanId, ownerId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currentBalance").value(800.00));

        putJson("/api/v1/loans/" + loanId + "/payments/" + paymentId,
                        ownerId, loanPayment("175.00", "150.00", "25.00"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.principalAmount").value(150.00));

        getJson("/api/v1/loans/" + loanId, ownerId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currentBalance").value(750.00));

        deleteJson("/api/v1/loans/" + loanId + "/payments/" + paymentId, ownerId)
                .andExpect(status().isNoContent());

        getJson("/api/v1/loans/" + loanId, ownerId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currentBalance").value(900.00));
    }

    @Test
    void internationalTransferHttpCrudPersistsCurrencyAndConversionFields() throws Exception {
        UUID ownerId = createUser("transfer.http@example.test");

        MvcResult created = postJson("/api/v1/international-transfers", ownerId, transfer("Recipient", "100.00"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.currencySent").value("USD"))
                .andExpect(jsonPath("$.currencyReceived").value("INR"))
                .andExpect(jsonPath("$.inrEquivalent").value(8325.00))
                .andReturn();
        String id = responseId(created);

        putJson("/api/v1/international-transfers/" + id, ownerId, transfer("Updated recipient", "125.00"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.recipientName").value("Updated recipient"))
                .andExpect(jsonPath("$.inrEquivalent").value(10406.25));

        getJson("/api/v1/international-transfers/" + id, ownerId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.amountSent").value(125.00));

        deleteJson("/api/v1/international-transfers/" + id, ownerId)
                .andExpect(status().isNoContent());
    }

    @Test
    void scheduledPaymentHttpCrudCanSettleAndDeleteARecord() throws Exception {
        UUID ownerId = createUser("scheduled-payment.http@example.test");

        MvcResult created = postJson("/api/v1/scheduled-payments", ownerId, scheduledPayment("Internet", "80.00", "pending"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("pending"))
                .andReturn();
        String id = responseId(created);

        putJson("/api/v1/scheduled-payments/" + id, ownerId, scheduledPayment("Internet", "80.00", "paid"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("paid"));

        getJson("/api/v1/scheduled-payments/" + id, ownerId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paymentName").value("Internet"));

        deleteJson("/api/v1/scheduled-payments/" + id, ownerId)
                .andExpect(status().isNoContent());
    }

    @Test
    void transactionHttpCrudPersistsTagsAndUpdatesBusinessFields() throws Exception {
        UUID ownerId = createUser("transaction.http@example.test");

        MvcResult created = postJson("/api/v1/transactions", ownerId, transaction("42.50", "Lunch"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.type").value("expense"))
                .andExpect(jsonPath("$.tags[0]").value("food"))
                .andReturn();
        String id = responseId(created);

        putJson("/api/v1/transactions/" + id, ownerId, transaction("52.50", "Dinner"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.amount").value(52.50))
                .andExpect(jsonPath("$.description").value("Dinner"));

        getJson("/api/v1/transactions/" + id, ownerId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tags[1]").value("restaurant"));

        deleteJson("/api/v1/transactions/" + id, ownerId)
                .andExpect(status().isNoContent());
    }

    @Test
    void everyFinancialResourceHidesAnotherOwnersRecordAtTheHttpBoundary() throws Exception {
        UUID ownerId = createUser("financial.tenant.owner@example.test");
        UUID otherUserId = createUser("financial.tenant.other@example.test");

        String expenseId = responseId(postJson(
                        "/api/v1/monthly-expenses", ownerId, monthlyExpense("Private rent", "150.00"))
                .andExpect(status().isCreated())
                .andReturn());
        getJson("/api/v1/monthly-expenses/" + expenseId, otherUserId)
                .andExpect(status().isNotFound());
        putJson("/api/v1/monthly-expenses/" + expenseId, otherUserId, monthlyExpense("Foreign update", "200.00"))
                .andExpect(status().isNotFound());
        deleteJson("/api/v1/monthly-expenses/" + expenseId, otherUserId)
                .andExpect(status().isNotFound());

        String loanId = responseId(postJson("/api/v1/loans", ownerId, loanRequest())
                .andExpect(status().isCreated())
                .andReturn());
        String paymentId = responseId(postJson(
                        "/api/v1/loans/" + loanId + "/payments", ownerId,
                        loanPayment("120.00", "100.00", "20.00"))
                .andExpect(status().isCreated())
                .andReturn());
        getJson("/api/v1/loans/" + loanId, otherUserId)
                .andExpect(status().isNotFound());
        getJson("/api/v1/loans/" + loanId + "/payments/" + paymentId, otherUserId)
                .andExpect(status().isNotFound());
        putJson("/api/v1/loans/" + loanId, otherUserId, loanRequest())
                .andExpect(status().isNotFound());
        deleteJson("/api/v1/loans/" + loanId, otherUserId)
                .andExpect(status().isNotFound());
        putJson("/api/v1/loans/" + loanId + "/payments/" + paymentId, otherUserId,
                        loanPayment("120.00", "100.00", "20.00"))
                .andExpect(status().isNotFound());
        deleteJson("/api/v1/loans/" + loanId + "/payments/" + paymentId, otherUserId)
                .andExpect(status().isNotFound());

        String transferId = responseId(postJson(
                        "/api/v1/international-transfers", ownerId, transfer("Private recipient", "100.00"))
                .andExpect(status().isCreated())
                .andReturn());
        getJson("/api/v1/international-transfers/" + transferId, otherUserId)
                .andExpect(status().isNotFound());
        putJson("/api/v1/international-transfers/" + transferId, otherUserId,
                        transfer("Foreign recipient", "100.00"))
                .andExpect(status().isNotFound());
        deleteJson("/api/v1/international-transfers/" + transferId, otherUserId)
                .andExpect(status().isNotFound());

        String scheduledId = responseId(postJson(
                        "/api/v1/scheduled-payments", ownerId,
                        scheduledPayment("Private utility", "80.00", "pending"))
                .andExpect(status().isCreated())
                .andReturn());
        getJson("/api/v1/scheduled-payments/" + scheduledId, otherUserId)
                .andExpect(status().isNotFound());
        putJson("/api/v1/scheduled-payments/" + scheduledId, otherUserId,
                        scheduledPayment("Foreign utility", "80.00", "paid"))
                .andExpect(status().isNotFound());
        deleteJson("/api/v1/scheduled-payments/" + scheduledId, otherUserId)
                .andExpect(status().isNotFound());

        String transactionId = responseId(postJson(
                        "/api/v1/transactions", ownerId, transaction("42.50", "Private transaction"))
                .andExpect(status().isCreated())
                .andReturn());
        getJson("/api/v1/transactions/" + transactionId, otherUserId)
                .andExpect(status().isNotFound());
        putJson("/api/v1/transactions/" + transactionId, otherUserId,
                        transaction("52.50", "Foreign update"))
                .andExpect(status().isNotFound());
        deleteJson("/api/v1/transactions/" + transactionId, otherUserId)
                .andExpect(status().isNotFound());
    }


    /**
     * Proves tenant isolation at the actual HTTP collection boundary. Repository-only
     * tests are not sufficient: the authenticated principal, controller, pageable
     * binding, service, and database query must work together without leaking rows.
     */
    @Test
    void collectionEndpointsNeverExposeRecordsOwnedByAnotherUser() throws Exception {
        UUID ownerId = createUser("collection.owner@example.test");
        UUID otherUserId = createUser("collection.other@example.test");

        postJson("/api/v1/income", ownerId, income("Owner salary", "123.45", "Owner earnings"))
                .andExpect(status().isCreated());
        postJson("/api/v1/income", otherUserId, income("Private salary", "9876.54", "Private earnings"))
                .andExpect(status().isCreated());

        postJson("/api/v1/monthly-expenses", ownerId, monthlyExpense("Owner rent", "150.00"))
                .andExpect(status().isCreated());
        postJson("/api/v1/monthly-expenses", otherUserId, monthlyExpense("Private rent", "250.00"))
                .andExpect(status().isCreated());

        String ownerLoanId = responseId(postJson("/api/v1/loans", ownerId, loanRequest())
                .andExpect(status().isCreated()).andReturn());
        String otherLoanId = responseId(postJson("/api/v1/loans", otherUserId, loanRequest())
                .andExpect(status().isCreated()).andReturn());

        postJson("/api/v1/loans/" + ownerLoanId + "/payments", ownerId,
                        loanPayment("120.00", "100.00", "20.00"))
                .andExpect(status().isCreated());
        postJson("/api/v1/loans/" + otherLoanId + "/payments", otherUserId,
                        loanPayment("120.00", "100.00", "20.00"))
                .andExpect(status().isCreated());

        postJson("/api/v1/international-transfers", ownerId, transfer("Owner recipient", "100.00"))
                .andExpect(status().isCreated());
        postJson("/api/v1/international-transfers", otherUserId, transfer("Private recipient", "200.00"))
                .andExpect(status().isCreated());

        postJson("/api/v1/scheduled-payments", ownerId,
                        scheduledPayment("Owner utility", "80.00", "pending"))
                .andExpect(status().isCreated());
        postJson("/api/v1/scheduled-payments", otherUserId,
                        scheduledPayment("Private utility", "90.00", "pending"))
                .andExpect(status().isCreated());

        postJson("/api/v1/transactions", ownerId, transaction("42.50", "Owner transaction"))
                .andExpect(status().isCreated());
        postJson("/api/v1/transactions", otherUserId, transaction("92.50", "Private transaction"))
                .andExpect(status().isCreated());

        getJson("/api/v1/income?page=0&size=20", ownerId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].source").value("Owner salary"));
        getJson("/api/v1/monthly-expenses?page=0&size=20", ownerId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].expenseName").value("Owner rent"));
        getJson("/api/v1/loans?page=0&size=20", ownerId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1));
        getJson("/api/v1/loans/" + ownerLoanId + "/payments?page=0&size=20", ownerId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1));
        getJson("/api/v1/loans/" + otherLoanId + "/payments?page=0&size=20", ownerId)
                .andExpect(status().isNotFound());
        getJson("/api/v1/international-transfers?page=0&size=20", ownerId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].recipientName").value("Owner recipient"));
        getJson("/api/v1/scheduled-payments?page=0&size=20", ownerId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].paymentName").value("Owner utility"));
        getJson("/api/v1/transactions?page=0&size=20", ownerId)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].description").value("Owner transaction"));
    }

    /**
     * Exercises all reporting HTTP routes against real PostgreSQL. The seeded
     * foreign-tenant amount must never appear in any report or trend response.
     */
    @Test
    void reportingHttpEndpointsAreAuthenticatedAndReturnOnlyOwnerScopedResults() throws Exception {
        UUID ownerId = createUser("reporting.owner@example.test");
        UUID otherUserId = createUser("reporting.other@example.test");

        jdbc.update(
                "INSERT INTO income (id, user_id, source, amount, currency, category, date) "
                        + "VALUES (?, ?, ?, ?, ?, ?, ?)",
                UUID.randomUUID(), ownerId, "Owner salary", new BigDecimal("123.45"),
                "USD", "Owner earnings", LocalDate.of(2026, 11, 10));
        jdbc.update(
                "INSERT INTO income (id, user_id, source, amount, currency, category, date) "
                        + "VALUES (?, ?, ?, ?, ?, ?, ?)",
                UUID.randomUUID(), otherUserId, "Private salary", new BigDecimal("9876.54"),
                "USD", "Private earnings", LocalDate.of(2026, 11, 10));

        String[] reportPaths = {
            "/api/v1/dashboard/summary?from=2026-11-01&to=2026-11-30",
            "/api/v1/analytics/categories?from=2026-11-01&to=2026-11-30",
            "/api/v1/analytics/monthly-trends?from=2026-11-01&to=2026-11-30",
            "/api/v1/analytics/weekly-trends?from=2026-11-01&to=2026-11-30",
            "/api/v1/reports/summary?from=2026-11-01&to=2026-11-30"
        };

        for (String path : reportPaths) {
            String response = getJson(path, ownerId)
                    .andExpect(status().isOk())
                    .andReturn()
                    .getResponse()
                    .getContentAsString();

            assertThat(response)
                    .as("report response for %s must contain only the authenticated owner's financial data", path)
                    .contains("123.45")
                    .doesNotContain("9876.54", "Private earnings");
        }

        mockMvc.perform(get(reportPaths[0]))
                .andExpect(status().isUnauthorized());
        getJson("/api/v1/dashboard/summary?from=2026-12-01&to=2026-11-01", ownerId)
                .andExpect(status().isBadRequest());
        getJson("/api/v1/reports/summary?to=2026-11-30", ownerId)
                .andExpect(status().isBadRequest());
    }

    private org.springframework.test.web.servlet.ResultActions postJson(String path, UUID ownerId, Object request) throws Exception {
        return mockMvc.perform(post(path)
                        .with(principal(ownerId))
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)));
    }

    private org.springframework.test.web.servlet.ResultActions putJson(String path, UUID ownerId, Object request)
            throws Exception {
        return mockMvc.perform(put(path)
                .with(principal(ownerId))
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(request)));
    }

    private org.springframework.test.web.servlet.ResultActions getJson(String path, UUID ownerId) throws Exception {
        return mockMvc.perform(get(path).with(principal(ownerId)));
    }

    private org.springframework.test.web.servlet.ResultActions deleteJson(String path, UUID ownerId) throws Exception {
        return mockMvc.perform(delete(path).with(principal(ownerId)).with(csrf()));
    }

    private RequestPostProcessor principal(UUID ownerId) {
        return jwt().jwt(token -> token.subject(ownerId.toString()));
    }

    private UUID createUser(String email) {
        return users.save(new AppUser(UUID.randomUUID(), email, null)).getId();
    }

    private String responseId(MvcResult result) throws Exception {
        JsonNode json = objectMapper.readTree(result.getResponse().getContentAsString());
        return json.get("id").asText();
    }


    private IncomeRequest income(String source, String amount, String category) {
        return new IncomeRequest(
                source,
                new BigDecimal(amount),
                "USD",
                category,
                "HTTP collection isolation test",
                LocalDate.of(2026, 11, 10),
                false,
                null,
                new BigDecimal("83.250000"),
                new BigDecimal(amount).multiply(new BigDecimal("83.25")).setScale(2, RoundingMode.HALF_UP));
    }

    private MonthlyExpenseRequest monthlyExpense(String name, String amount) {
        return monthlyExpense(name, amount, null);
    }

    private MonthlyExpenseRequest monthlyExpense(String name, String amount, String paymentAccountCode) {
        return new MonthlyExpenseRequest(name, new BigDecimal(amount), "USD",
                new BigDecimal("83.250000"), new BigDecimal(amount).multiply(new BigDecimal("83.25")).setScale(2, RoundingMode.HALF_UP),
                "Housing", LocalDate.of(2026, 11, 1), "Bank", "HTTP integration test", paymentAccountCode);
    }

    private LoanRequest loanRequest() {
        return new LoanRequest("HTTP loan", new BigDecimal("1000.00"), new BigDecimal("900.00"),
                new BigDecimal("5.00"), new BigDecimal("100.00"), LocalDate.of(2026, 1, 1),
                null, "Test lender", "personal", "active", "INR", null);
    }

    private LoanPaymentRequest loanPayment(String total, String principal, String interest) {
        return new LoanPaymentRequest(new BigDecimal(total), new BigDecimal(principal), new BigDecimal(interest),
                LocalDate.of(2026, 11, 1), "Bank", "HTTP integration payment", "INR", null, null);
    }

    private TransferRequest transfer(String recipient, String amount) {
        BigDecimal sent = new BigDecimal(amount);
        return new TransferRequest(recipient, "India", sent, "USD",
                sent.multiply(new BigDecimal("83.25")).setScale(2, RoundingMode.HALF_UP), "INR", new BigDecimal("83.250000"),
                new BigDecimal("2.00"), "Bank Transfer", "Family support", "pending",
                LocalDate.of(2026, 11, 1), null, "HTTP-TRANSFER-1",
                new BigDecimal("83.250000"), sent.multiply(new BigDecimal("83.25")).setScale(2, RoundingMode.HALF_UP));
    }

    private ScheduledPaymentRequest scheduledPayment(String name, String amount, String status) {
        BigDecimal value = new BigDecimal(amount);
        return new ScheduledPaymentRequest(name, value, "USD", new BigDecimal("83.250000"),
                value.multiply(new BigDecimal("83.25")).setScale(2, RoundingMode.HALF_UP), "Utilities", "Utility provider",
                LocalDate.of(2026, 12, 15), "once", false, false, status, 3, "HTTP scheduled payment");
    }

    private TransactionRequest transaction(String amount, String description) {
        return new TransactionRequest("expense", "food", "restaurant", new BigDecimal(amount),
                "USD", description, "Cafe", LocalDate.of(2026, 11, 3), "card", null,
                new String[] {"food", "restaurant"});
    }
}
