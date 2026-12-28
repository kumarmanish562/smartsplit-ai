package com.smartsplit.dto;

import com.smartsplit.entity.User;
import java.time.Instant;
import java.util.UUID;

public record UserDto(
        UUID id,
        String name,
        String email,
        String upiId,
        Instant createdAt
) {
    public static UserDto from(User user) {
        return new UserDto(
                user.getId(),
                user.getName(),
                user.getEmail(),
                user.getUpiId(),
                user.getCreatedAt()
        );
    }
}
