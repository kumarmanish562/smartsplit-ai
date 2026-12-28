package com.smartsplit.dto;

import java.math.BigDecimal;
import java.util.UUID;

public record BalanceDto(
        UUID userId,
        String userName,
        BigDecimal netBalance
) {
}
