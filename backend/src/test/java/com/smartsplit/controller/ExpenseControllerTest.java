package com.smartsplit.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.smartsplit.config.SecurityConfig;
import com.smartsplit.entity.User;
import com.smartsplit.exception.GlobalExceptionHandler;
import com.smartsplit.security.JwtService;
import com.smartsplit.service.ExpenseService;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(ExpenseController.class)
@Import({
        SecurityConfig.class,
        GlobalExceptionHandler.class,
        ExpenseControllerTest.JwtTestConfig.class
})
class ExpenseControllerTest {

    @TestConfiguration
    static class JwtTestConfig {
        @Bean
        JwtService jwtService() {
            return new JwtService("test-secret-key-that-is-at-least-32-bytes-long", 3600000L, false);
        }
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JwtService jwtService;

    @MockitoBean
    private ExpenseService expenseService;

    @Test
    void createExpenseReturns400WhenShareSumMismatches() throws Exception {
        UUID groupId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        String token = tokenFor(userId);

        when(expenseService.createExpense(eq(groupId), any()))
                .thenThrow(new IllegalArgumentException("Sum of shareAmount (90.00) must equal totalAmount (100.00)"));

        mockMvc.perform(post("/api/groups/{groupId}/expenses", groupId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "merchant": "Dinner",
                                  "category": "FOOD",
                                  "expenseDate": "2026-12-28",
                                  "paidByUserId": "%s",
                                  "totalAmount": 100.00,
                                  "shares": [
                                    { "userId": "%s", "shareAmount": 90.00 }
                                  ]
                                }
                                """.formatted(userId, userId)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.message").value("Sum of shareAmount (90.00) must equal totalAmount (100.00)"));
    }

    @Test
    void listExpensesReturns403WhenUserNotGroupMember() throws Exception {
        UUID groupId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        String token = tokenFor(userId);

        when(expenseService.listExpenses(groupId))
                .thenThrow(new AccessDeniedException("You are not a member of this group"));

        mockMvc.perform(get("/api/groups/{groupId}/expenses", groupId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403))
                .andExpect(jsonPath("$.message").value("You are not a member of this group"));
    }

    private String tokenFor(UUID userId) {
        User user = new User();
        user.setId(userId);
        user.setEmail("member@smartsplit.ai");
        return jwtService.generateToken(user);
    }
}
