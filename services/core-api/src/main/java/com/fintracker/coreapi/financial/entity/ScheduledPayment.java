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
 * JPA mapping for a scheduled payment or recurring obligation.
 * Defaults such as USD, pending status, disabled recurrence/autopay, and a three-day reminder are initialized in the entity and can be overridden by the service.
 * updateDetails changes only editable payment attributes and never changes the owner or primary key.
 */
@Entity
@Table(name = "scheduled_payments")
public class ScheduledPayment {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "payment_name", nullable = false, columnDefinition = "text")
    private String paymentName;

    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal amount;

    @Column(columnDefinition = "text")
    private String currency = "USD";

    @Column(name = "exchange_rate", precision = 10, scale = 6)
    private BigDecimal exchangeRate;

    @Column(name = "inr_equivalent", precision = 15, scale = 2)
    private BigDecimal inrEquivalent;

    @Column(columnDefinition = "text")
    private String category;

    @Column(columnDefinition = "text")
    private String recipient;

    @Column(name = "due_date", nullable = false)
    private LocalDate dueDate;

    @Column(columnDefinition = "text")
    private String frequency;

    @Column(name = "is_recurring")
    private Boolean recurring = false;

    @Column(name = "auto_pay")
    private Boolean autoPay = false;

    @Column(columnDefinition = "text")
    private String status = "pending";

    @Column(name = "reminder_days")
    private Integer reminderDays = 3;

    @Column(columnDefinition = "text")
    private String notes;

    @Column(name = "created_at")
    private Instant createdAt;

    @Column(name = "updated_at")
    private Instant updatedAt;

    protected ScheduledPayment() {}

    public ScheduledPayment(UUID userId, String paymentName, BigDecimal amount, LocalDate dueDate) {
        this.userId = userId;
        this.paymentName = paymentName;
        this.amount = amount;
        this.dueDate = dueDate;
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

    public UUID getId() {
        return id;
    }

    public UUID getUserId() {
        return userId;
    }

    public String getPaymentName() {
        return paymentName;
    }

    public BigDecimal getAmount() {
        return amount;
    }

    public String getCurrency() {
        return currency;
    }

    public BigDecimal getExchangeRate() {
        return exchangeRate;
    }

    public BigDecimal getInrEquivalent() {
        return inrEquivalent;
    }

    public String getCategory() {
        return category;
    }

    public String getRecipient() {
        return recipient;
    }

    public LocalDate getDueDate() {
        return dueDate;
    }

    public String getFrequency() {
        return frequency;
    }

    public Boolean getRecurring() {
        return recurring;
    }

    public Boolean getAutoPay() {
        return autoPay;
    }

    public String getStatus() {
        return status;
    }

    public Integer getReminderDays() {
        return reminderDays;
    }

    public String getNotes() {
        return notes;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    /** Applies editable payment fields while preserving database ID and owner. */
    public void updateDetails(
            String paymentName,
            BigDecimal amount,
            String currency,
            BigDecimal exchangeRate,
            BigDecimal inrEquivalent,
            String category,
            String recipient,
            LocalDate dueDate,
            String frequency,
            Boolean recurring,
            Boolean autoPay,
            String status,
            Integer reminderDays,
            String notes) {
        this.paymentName = paymentName;
        this.amount = amount;
        this.currency = currency;
        this.exchangeRate = exchangeRate;
        this.inrEquivalent = inrEquivalent;
        this.category = category;
        this.recipient = recipient;
        this.dueDate = dueDate;
        this.frequency = frequency;
        this.recurring = recurring;
        this.autoPay = autoPay;
        this.status = status;
        this.reminderDays = reminderDays;
        this.notes = notes;
    }
}
