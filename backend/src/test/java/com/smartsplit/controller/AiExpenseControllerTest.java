package com.smartsplit.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.smartsplit.config.SecurityConfig;
import com.smartsplit.dto.CreateExpenseItemRequest;
import com.smartsplit.dto.CreateExpenseShareRequest;
import com.smartsplit.dto.ParsedExpenseDraftDto;
import com.smartsplit.entity.ExpenseGroup;
import com.smartsplit.entity.GroupMember;
import com.smartsplit.entity.User;
import com.smartsplit.exception.AiParsingException;
import com.smartsplit.exception.GlobalExceptionHandler;
import com.smartsplit.repository.GroupMemberRepository;
import com.smartsplit.security.JwtService;
import com.smartsplit.service.AiExpenseParserService;
import com.smartsplit.service.GroupAccessService;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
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

@WebMvcTest(AiExpenseController.class)
@Import({
        SecurityConfig.class,
        GlobalExceptionHandler.class,
        AiExpenseControllerTest.JwtTestConfig.class
})
class AiExpenseControllerTest {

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
    private GroupAccessService groupAccessService;

    @MockitoBean
    private GroupMemberRepository groupMemberRepository;

    @MockitoBean
    private AiExpenseParserService aiExpenseParserService;

    @Test
    void parseTextRequiresAuthentication() throws Exception {
        mockMvc.perform(post("/api/groups/{groupId}/expenses/ai/parse-text", UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "prompt": "Rahul paid 500 for lunch" }
                                """))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void parseTextReturns403ForNonMember() throws Exception {
        UUID groupId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        when(groupAccessService.requireMembership(groupId))
                .thenThrow(new AccessDeniedException("You are not a member of this group"));

        mockMvc.perform(post("/api/groups/{groupId}/expenses/ai/parse-text", groupId)
                        .header("Authorization", "Bearer " + tokenFor(userId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "prompt": "Rahul paid 500 for lunch" }
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403));
    }

    @Test
    void parseTextReturns400OnBlankPrompt() throws Exception {
        UUID groupId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();

        mockMvc.perform(post("/api/groups/{groupId}/expenses/ai/parse-text", groupId)
                        .header("Authorization", "Bearer " + tokenFor(userId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "prompt": "   " }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));
    }

    @Test
    void parseTextReturnsDraftOnSuccess() throws Exception {
        UUID groupId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        GroupMember membership = membership(groupId, userId, "Rahul");

        when(groupAccessService.requireMembership(groupId)).thenReturn(membership);
        when(groupMemberRepository.findByGroupIdOrderByJoinedAtAsc(groupId)).thenReturn(List.of(membership));

        ParsedExpenseDraftDto draft = new ParsedExpenseDraftDto(
                "Team Lunch",
                "FOOD",
                LocalDate.of(2026, 12, 29),
                userId,
                "EQUAL",
                "INR",
                new BigDecimal("500.00"),
                BigDecimal.ZERO.setScale(2),
                BigDecimal.ZERO.setScale(2),
                "AI_TEXT",
                List.of(),
                List.of(new CreateExpenseShareRequest(userId, new BigDecimal("500.00"), null)),
                List.of(),
                0.95
        );
        when(aiExpenseParserService.parseNaturalLanguageExpense(eq(groupId), eq("Rahul paid 500 for lunch"), any()))
                .thenReturn(draft);

        mockMvc.perform(post("/api/groups/{groupId}/expenses/ai/parse-text", groupId)
                        .header("Authorization", "Bearer " + tokenFor(userId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "prompt": "Rahul paid 500 for lunch" }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.merchant").value("Team Lunch"))
                .andExpect(jsonPath("$.totalAmount").value(500.00))
                .andExpect(jsonPath("$.source").value("AI_TEXT"));
    }

    @Test
    void parseReceiptReturnsDraftOnSuccess() throws Exception {
        UUID groupId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        GroupMember membership = membership(groupId, userId, "Rahul");

        when(groupAccessService.requireMembership(groupId)).thenReturn(membership);
        when(groupMemberRepository.findByGroupIdOrderByJoinedAtAsc(groupId)).thenReturn(List.of(membership));

        ParsedExpenseDraftDto draft = new ParsedExpenseDraftDto(
                "Cafe Mocha",
                "FOOD",
                LocalDate.of(2026, 12, 29),
                userId,
                "ITEMIZED",
                "INR",
                new BigDecimal("315.00"),
                new BigDecimal("15.00"),
                BigDecimal.ZERO.setScale(2),
                "AI_RECEIPT",
                List.of(new CreateExpenseItemRequest("Latte", new BigDecimal("2.00"), new BigDecimal("150.00"), new BigDecimal("300.00"))),
                List.of(),
                List.of(),
                0.92
        );
        when(aiExpenseParserService.parseReceiptText(eq(groupId), eq("Cafe Mocha\nLatte x2 300\nTax 15\nTotal 315"), any()))
                .thenReturn(draft);

        mockMvc.perform(post("/api/groups/{groupId}/expenses/ai/parse-receipt", groupId)
                        .header("Authorization", "Bearer " + tokenFor(userId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "rawReceiptText": "Cafe Mocha\\nLatte x2 300\\nTax 15\\nTotal 315" }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.merchant").value("Cafe Mocha"))
                .andExpect(jsonPath("$.items[0].name").value("Latte"))
                .andExpect(jsonPath("$.source").value("AI_RECEIPT"));
    }

    @Test
    void parseReceiptReturns502OnUpstreamAiFailure() throws Exception {
        UUID groupId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        GroupMember membership = membership(groupId, userId, "Rahul");

        when(groupAccessService.requireMembership(groupId)).thenReturn(membership);
        when(groupMemberRepository.findByGroupIdOrderByJoinedAtAsc(groupId)).thenReturn(List.of(membership));
        when(aiExpenseParserService.parseReceiptText(eq(groupId), any(), any()))
                .thenThrow(new AiParsingException("Failed to parse expense via AI provider"));

        mockMvc.perform(post("/api/groups/{groupId}/expenses/ai/parse-receipt", groupId)
                        .header("Authorization", "Bearer " + tokenFor(userId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "rawReceiptText": "Total 100" }
                                """))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.status").value(502));
    }

    private GroupMember membership(UUID groupId, UUID userId, String name) {
        ExpenseGroup group = new ExpenseGroup();
        group.setId(groupId);
        User user = new User();
        user.setId(userId);
        user.setName(name);
        user.setEmail(name.toLowerCase() + "@smartsplit.ai");
        GroupMember gm = new GroupMember();
        gm.setGroup(group);
        gm.setUser(user);
        gm.setRole("OWNER");
        return gm;
    }

    private String tokenFor(UUID userId) {
        User user = new User();
        user.setId(userId);
        user.setEmail("member@smartsplit.ai");
        return jwtService.generateToken(user);
    }
}
