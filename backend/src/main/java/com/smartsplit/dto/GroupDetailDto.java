package com.smartsplit.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record GroupDetailDto(
        UUID id,
        String name,
        String currency,
        long memberCount,
        Instant createdAt,
        List<GroupMemberDto> members
) {
}
