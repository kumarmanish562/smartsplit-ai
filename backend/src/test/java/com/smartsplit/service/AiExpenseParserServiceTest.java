package com.smartsplit.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.smartsplit.dto.GroupMemberDto;
import com.smartsplit.dto.ParsedExpenseDraftDto;
import com.smartsplit.exception.AiParsingException;
import com.smartsplit.service.AiExpenseParserService.AiLineItem;
import com.smartsplit.service.AiExpenseParserService.AiShare;
import com.smartsplit.service.AiExpenseParserService.AiStructuredExpense;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Answers;
import org.springframework.ai.chat.client.ChatClient;

class AiExpenseParserServiceTest {

    private ChatClient chatClient;
    private AiExpenseParserService parserService;

    private UUID groupId;
    private UUID rahulId;
    private UUID amitId;
    private UUID nehaId;
    private List<GroupMemberDto> members;

    @BeforeEach
    void setUp() {
        chatClient = mock(ChatClient.class, Answers.RETURNS_DEEP_STUBS);
        parserService = new AiExpenseParserService(chatClient);

        groupId = UUID.randomUUID();
        rahulId = UUID.randomUUID();
        amitId = UUID.randomUUID();
        nehaId = UUID.randomUUID();
        members = List.of(
                new GroupMemberDto(rahulId, "Rahul", "rahul@smartsplit.ai", "rahul@upi", "OWNER"),
                new GroupMemberDto(amitId, "Amit", "amit@smartsplit.ai", "amit@upi", "MEMBER"),
                new GroupMemberDto(nehaId, "Neha", "neha@smartsplit.ai", "neha@upi", "MEMBER")
        );
    }

    @Test
    void parseNaturalLanguageExpenseReturnsValidatedDraft() {
        AiStructuredExpense aiResponse = new AiStructuredExpense(
                "Team Dinner",
                "FOOD",
                "2026-12-29",
                rahulId,
                "EQUAL",
                "INR",
                "1200.00",
                "0.00",
                "0.00",
                List.of(),
                List.of(
                        new AiShare(rahulId, "400.00"),
                        new AiShare(amitId, "400.00"),
                        new AiShare(nehaId, "400.00")
                ),
                List.of(),
                0.95
        );

        when(chatClient.prompt().system(anyString()).user(anyString()).call().entity(AiStructuredExpense.class))
                .thenReturn(aiResponse);

        ParsedExpenseDraftDto draft = parserService.parseNaturalLanguageExpense(
                groupId,
                "Rahul paid 1200 for dinner split equally with Amit and Neha",
                members
        );

        assertThat(draft.merchant()).isEqualTo("Team Dinner");
        assertThat(draft.category()).isEqualTo("FOOD");
        assertThat(draft.expenseDate()).isEqualTo(LocalDate.of(2026, 12, 29));
        assertThat(draft.paidByUserId()).isEqualTo(rahulId);
        assertThat(draft.totalAmount()).isEqualByComparingTo(new BigDecimal("1200.00"));
        assertThat(draft.source()).isEqualTo("AI_TEXT");
        assertThat(draft.shares()).hasSize(3);
        assertThat(draft.warnings()).isEmpty();
        assertThat(draft.confidence()).isEqualTo(0.95);
    }

    @Test
    void parseNaturalLanguageExpenseFlagsAmbiguousAndNonMemberUsers() {
        UUID outsiderId = UUID.randomUUID();
        AiStructuredExpense aiResponse = new AiStructuredExpense(
                "Coffee",
                "FOOD",
                "2026-12-29",
                rahulId,
                "EXACT",
                "INR",
                "300.00",
                "0.00",
                "0.00",
                List.of(),
                List.of(
                        new AiShare(rahulId, "150.00"),
                        new AiShare(outsiderId, "150.00")
                ),
                List.of("Ambiguous member name 'Sam' could not be matched"),
                0.90
        );

        when(chatClient.prompt().system(anyString()).user(anyString()).call().entity(AiStructuredExpense.class))
                .thenReturn(aiResponse);

        ParsedExpenseDraftDto draft = parserService.parseNaturalLanguageExpense(
                groupId,
                "Rahul paid 300 for coffee with Sam",
                members
        );

        assertThat(draft.shares()).hasSize(1);
        assertThat(draft.warnings()).anyMatch(w -> w.contains("Ambiguous member name 'Sam'"));
        assertThat(draft.warnings()).anyMatch(w -> w.contains("Ignored share for non-member user"));
        assertThat(draft.warnings()).anyMatch(w -> w.contains("Share sum (150.00) does not match totalAmount (300.00)"));
        assertThat(draft.confidence()).isLessThanOrEqualTo(0.75);
    }

    @Test
    void parseReceiptTextFlagsItemAndTotalMismatch() {
        AiStructuredExpense aiResponse = new AiStructuredExpense(
                "Cafe Mocha",
                "FOOD",
                "2026-12-29",
                null,
                "ITEMIZED",
                "INR",
                "500.00",
                "25.00",
                "0.00",
                List.of(
                        new AiLineItem("Latte", "2.00", "150.00", "300.00"),
                        new AiLineItem("Croissant", "1.00", "120.00", "120.00")
                ),
                List.of(),
                List.of(),
                0.92
        );

        when(chatClient.prompt().system(anyString()).user(anyString()).call().entity(AiStructuredExpense.class))
                .thenReturn(aiResponse);

        ParsedExpenseDraftDto draft = parserService.parseReceiptText(
                groupId,
                "Cafe Mocha\n2x Latte 300\n1x Croissant 120\nTax 25\nTotal 500",
                members
        );

        assertThat(draft.merchant()).isEqualTo("Cafe Mocha");
        assertThat(draft.source()).isEqualTo("AI_RECEIPT");
        assertThat(draft.items()).hasSize(2);
        assertThat(draft.taxAmount()).isEqualByComparingTo("25.00");
        assertThat(draft.totalAmount()).isEqualByComparingTo("500.00");
        assertThat(draft.warnings())
                .anyMatch(w -> w.contains("Items + tax + tip sum (445.00) does not match totalAmount (500.00)"));
    }

    @Test
    void blankPromptThrowsIllegalArgumentException() {
        assertThatThrownBy(() -> parserService.parseNaturalLanguageExpense(groupId, "   ", members))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void upstreamAiFailureThrowsAiParsingException() {
        when(chatClient.prompt().system(anyString()).user(anyString()).call().entity(AiStructuredExpense.class))
                .thenThrow(new RuntimeException("OpenAI 503 Service Unavailable"));

        assertThatThrownBy(() -> parserService.parseReceiptText(groupId, "Total 100", members))
                .isInstanceOf(AiParsingException.class)
                .hasMessageContaining("Failed to parse expense via AI provider");
    }
}
