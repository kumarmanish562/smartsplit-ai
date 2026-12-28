package com.smartsplit.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.util.UUID;

public record CreateExpenseShareRequest(
        @NotNull(message = "Share userId is required")
        UUID userId,

        @NotNull(message = "Share amount is required")
        @DecimalMin(value = "0.00", message = "Share amount cannot be negative")
        BigDecimal shareAmount,

        UUID expenseItemId
) {
}
