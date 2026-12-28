package com.smartsplit.dto;

public record AuthResponse(
        String token,
        UserDto user
) {
}
