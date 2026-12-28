package com.smartsplit.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.smartsplit.entity.User;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class JwtServiceTest {

    private static final String STRONG_SECRET = "test-secret-key-that-is-at-least-32-bytes-long";

    @Test
    void failsFastWhenSecretMissingInNonDev() {
        assertThatThrownBy(() -> new JwtService("", 3600000L, false))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("JWT_SECRET");
    }

    @Test
    void allowsDevFallbackWhenExplicitlyEnabled() {
        JwtService jwtService = new JwtService("", 3600000L, true);
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail("dev@smartsplit.ai");

        String token = jwtService.generateToken(user);
        assertThat(jwtService.isTokenValid(token)).isTrue();
        assertThat(jwtService.extractUserId(token)).isEqualTo(user.getId());
    }

    @Test
    void generatesAndValidatesTokenWithStrongSecret() {
        JwtService jwtService = new JwtService(STRONG_SECRET, 3600000L, false);
        User user = new User();
        user.setId(UUID.randomUUID());
        user.setEmail("alice@smartsplit.ai");

        String token = jwtService.generateToken(user);

        assertThat(jwtService.isTokenValid(token)).isTrue();
        assertThat(jwtService.extractUserId(token)).isEqualTo(user.getId());
        assertThat(jwtService.isTokenValid(token + "tampered")).isFalse();
    }
}
