package com.smartsplit.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record CreateExpenseRequest(
        @NotBlank(message = "Merchant is required")
        @Size(max = 160, message = "Merchant must be at most 160 characters")
        String merchant,

        @Size(max = 60, message = "Category must be at most 60 characters")
        String category,

        @NotNull(message = "Expense date is required")
        LocalDate expenseDate,

        @NotNull(message = "paidByUserId is required")
        UUID paidByUserId,

        @NotNull(message = "Total amount is required")
        @DecimalMin(value = "0.01", message = "Total amount must be greater than zero")
        BigDecimal totalAmount,

        @DecimalMin(value = "0.00", message = "Tax amount cannot be negative")
        BigDecimal taxAmount,

        @DecimalMin(value = "0.00", message = "Tip amount cannot be negative")
        BigDecimal tipAmount,

        String receiptUrl,

        @Size(max = 20, message = "Source must be at most 20 characters")
        String source,

        @Valid
        List<CreateExpenseItemRequest> items,

        @NotEmpty(message = "At least one share is required")
        @Valid
        List<CreateExpenseShareRequest> shares
) {
}
