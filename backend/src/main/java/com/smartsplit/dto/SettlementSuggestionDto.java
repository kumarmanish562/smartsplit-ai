package com.smartsplit.dto;

import java.math.BigDecimal;
import java.util.UUID;

public record SettlementSuggestionDto(
        UUID fromUserId,
        String fromUserName,
        String fromUpiId,
        UUID toUserId,
        String toUserName,
        String toUpiId,
        BigDecimal amount,
        String upiDeepLink
) {
}
