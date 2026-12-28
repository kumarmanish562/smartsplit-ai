package com.smartsplit.dto;

import com.smartsplit.entity.Settlement;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record SettlementDto(
        UUID id,
        UUID groupId,
        UUID fromUserId,
        String fromUserName,
        UUID toUserId,
        String toUserName,
        BigDecimal amount,
        String upiRef,
        String status,
        Instant createdAt
) {
    public static SettlementDto from(Settlement settlement) {
        return new SettlementDto(
                settlement.getId(),
                settlement.getGroup().getId(),
                settlement.getFromUser().getId(),
                settlement.getFromUser().getName(),
                settlement.getToUser().getId(),
                settlement.getToUser().getName(),
                settlement.getAmount(),
                settlement.getUpiRef(),
                settlement.getStatus(),
                settlement.getCreatedAt()
        );
    }
}
