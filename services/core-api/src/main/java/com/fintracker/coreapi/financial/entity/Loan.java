package com.fintracker.coreapi.financial.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * JPA mapping for a loan account.
 * Principal amount, current balance, interest terms, dates, lender, status, and currency are persisted independently. Loan-payment services adjust current balance by the principal delta within the same transaction as payment changes.
 * updateDetails preserves the record identity and tenant owner.
 */
@Entity
@Table(name = "loans")
public class Loan {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "loan_name", nullable = false, columnDefinition = "text")
    private String loanName;

    @Column(name = "principal_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal principalAmount;

    @Column(name = "current_balance", nullable = false, precision = 12, scale = 2)
    private BigDecimal currentBalance;

    @Column(name = "interest_rate", precision = 5, scale = 2)
    private BigDecimal interestRate;

    @Column(name = "monthly_payment", precision = 12, scale = 2)
    private BigDecimal monthlyPayment;

    @Column(name = "start_date", nullable = false)
    private LocalDate startDate;

    @Column(name = "end_date")
    private LocalDate endDate;

    @Column(columnDefinition = "text")
    private String lender;

    @Column(name = "loan_type", columnDefinition = "text")
    private String loanType;

    @Column(columnDefinition = "text")
    private String status = "active";

    @Column(name = "created_at")
    private Instant createdAt;

    @Column(name = "updated_at")
    private Instant updatedAt;

    @Column(nullable = false, columnDefinition = "text")
    private String currency = "INR";

    @Column(name = "exchange_rate", precision = 10, scale = 6)
    private BigDecimal exchangeRate;

    protected Loan() {}

    public Loan(
            UUID userId, String loanName, BigDecimal principalAmount, BigDecimal currentBalance, LocalDate startDate) {
        this.userId = userId;
        this.loanName = loanName;
        this.principalAmount = principalAmount;
        this.currentBalance = currentBalance;
        this.startDate = startDate;
    }

    /**
     * Initializes createdAt and updatedAt immediately before the first insert; existing non-null timestamp values are preserved.
     */
    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        if (createdAt == null) {
            createdAt = now;
        }
        if (updatedAt == null) {
            updatedAt = now;
        }
    }

    /**
     * Refreshes updatedAt immediately before an entity update so the audit timestamp reflects the latest persisted change.
     */
    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }

    /** Updates loan terms without changing the owning user or loan identity. */
    public void updateDetails(
            String name,
            BigDecimal principal,
            BigDecimal balance,
            BigDecimal rate,
            BigDecimal payment,
            LocalDate start,
            LocalDate end,
            String lender,
            String type,
            String status,
            String currency,
            BigDecimal exchangeRate) {
        loanName = name;
        principalAmount = principal;
        currentBalance = balance;
        interestRate = rate;
        monthlyPayment = payment;
        startDate = start;
        endDate = end;
        this.lender = lender;
        loanType = type;
        this.status = status;
        this.currency = currency;
        this.exchangeRate = exchangeRate;
    }

    /**
     * Applies a principal delta to the outstanding balance. A positive delta represents principal paid; a negative delta reverses a previously recorded principal payment.
     */
    public void adjustPrincipalBalance(BigDecimal principalDelta) {
        BigDecimal updatedBalance = currentBalance.subtract(principalDelta);
        if (updatedBalance.signum() < 0) {
            throw new IllegalArgumentException("Principal adjustment cannot make the loan balance negative.");
        }
        currentBalance = updatedBalance;
        if (updatedBalance.signum() == 0) {
            status = "paid_off";
        } else if ("paid_off".equals(status)) {
            // Reversing a payment reopens a previously paid-off loan, but must not
            // overwrite other lifecycle states such as closed or defaulted.
            status = "active";
        }
    }

    public UUID getId() {
        return id;
    }

    public UUID getUserId() {
        return userId;
    }

    public String getLoanName() {
        return loanName;
    }

    public BigDecimal getPrincipalAmount() {
        return principalAmount;
    }

    public BigDecimal getCurrentBalance() {
        return currentBalance;
    }

    public BigDecimal getInterestRate() {
        return interestRate;
    }

    public BigDecimal getMonthlyPayment() {
        return monthlyPayment;
    }

    public LocalDate getStartDate() {
        return startDate;
    }

    public LocalDate getEndDate() {
        return endDate;
    }

    public String getLender() {
        return lender;
    }

    public String getLoanType() {
        return loanType;
    }

    public String getStatus() {
        return status;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public String getCurrency() {
        return currency;
    }

    public BigDecimal getExchangeRate() {
        return exchangeRate;
    }
}
