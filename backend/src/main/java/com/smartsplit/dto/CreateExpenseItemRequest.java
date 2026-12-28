package com.smartsplit.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

public record CreateExpenseItemRequest(
        @NotBlank(message = "Item name is required")
        @Size(max = 200, message = "Item name must be at most 200 characters")
        String name,

        @DecimalMin(value = "0.01", message = "Quantity must be positive")
        BigDecimal quantity,

        @NotNull(message = "Unit price is required")
        @DecimalMin(value = "0.00", message = "Unit price cannot be negative")
        BigDecimal unitPrice,

        @NotNull(message = "Total price is required")
        @DecimalMin(value = "0.00", message = "Total price cannot be negative")
        BigDecimal totalPrice
) {
}
