package com.smartsplit.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record GroupDto(
        UUID id,
        String name,
        String currency,
        long memberCount,
        BigDecimal netBalance,
        Instant createdAt
) {
}
