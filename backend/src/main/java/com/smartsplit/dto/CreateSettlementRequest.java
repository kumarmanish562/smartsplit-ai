package com.smartsplit.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.UUID;

public record CreateSettlementRequest(
        @NotNull(message = "fromUserId is required")
        UUID fromUserId,

        @NotNull(message = "toUserId is required")
        UUID toUserId,

        @NotNull(message = "Amount is required")
        @DecimalMin(value = "0.01", message = "Settlement amount must be greater than zero")
        BigDecimal amount,

        @Size(max = 120, message = "UPI reference must be at most 120 characters")
        String upiRef
) {
}
