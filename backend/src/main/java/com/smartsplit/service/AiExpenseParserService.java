package com.smartsplit.service;

import com.smartsplit.dto.CreateExpenseItemRequest;
import com.smartsplit.dto.CreateExpenseShareRequest;
import com.smartsplit.dto.GroupMemberDto;
import com.smartsplit.dto.ParsedExpenseDraftDto;
import com.smartsplit.exception.AiParsingException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.stereotype.Service;

@Service
public class AiExpenseParserService {

    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
    private static final BigDecimal ONE = BigDecimal.ONE.setScale(2, RoundingMode.HALF_UP);

    private static final String SYSTEM_PROMPT = """
            You are an expense parsing assistant for SmartSplit AI.
            Extract structured expense data strictly from the user's input and the provided group member list.
            Rules:
            1. NEVER invent or guess monetary amounts. If an amount is missing, use "0.00" and add a warning.
            2. Return all monetary and quantity values as plain numeric strings suitable for BigDecimal (e.g. "1200.00", "1.00").
            3. Match payer and split participants ONLY to the provided group members by their exact UUID.
            4. If a name is ambiguous, matches multiple members, or does not match any group member, do NOT guess—leave that UUID null or omit the share and add a clear message to warnings.
            5. Use YYYY-MM-DD for expenseDate if present, otherwise null.
            6. splitType should be one of EQUAL, EXACT, or ITEMIZED.
            """;

    private final ChatClient chatClient;

    public AiExpenseParserService(ChatClient chatClient) {
        this.chatClient = chatClient;
    }

    public ParsedExpenseDraftDto parseNaturalLanguageExpense(
            UUID groupId,
            String prompt,
            List<GroupMemberDto> members
    ) {
        if (prompt == null || prompt.isBlank()) {
            throw new IllegalArgumentException("Prompt must not be blank");
        }

        String userMessage = buildUserPrompt("natural_language", groupId, prompt.trim(), members);
        AiStructuredExpense raw = callAi(userMessage);
        return buildValidatedDraft(raw, "AI_TEXT", members);
    }

    public ParsedExpenseDraftDto parseReceiptText(
            UUID groupId,
            String rawReceiptText,
            List<GroupMemberDto> members
    ) {
        if (rawReceiptText == null || rawReceiptText.isBlank()) {
            throw new IllegalArgumentException("Receipt text must not be blank");
        }

        String userMessage = buildUserPrompt("receipt_ocr", groupId, rawReceiptText.trim(), members);
        AiStructuredExpense raw = callAi(userMessage);
        return buildValidatedDraft(raw, "AI_RECEIPT", members);
    }

    private AiStructuredExpense callAi(String userMessage) {
        try {
            AiStructuredExpense result = chatClient.prompt()
                    .system(SYSTEM_PROMPT)
                    .user(userMessage)
                    .call()
                    .entity(AiStructuredExpense.class);
            if (result == null) {
                throw new AiParsingException("AI provider returned an empty structured response");
            }
            return result;
        } catch (AiParsingException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new AiParsingException("Failed to parse expense via AI provider: " + ex.getMessage(), ex);
        }
    }

    private String buildUserPrompt(
            String mode,
            UUID groupId,
            String input,
            List<GroupMemberDto> members
    ) {
        String memberList = (members == null || members.isEmpty())
                ? "None"
                : members.stream()
                        .map(m -> String.format("- id=%s, name=%s, email=%s", m.id(), m.name(), m.email()))
                        .collect(Collectors.joining("\n"));

        return """
                Mode: %s
                Group ID: %s
                Group Members:
                %s

                Input:
                %s
                """.formatted(mode, groupId, memberList, input);
    }

    private ParsedExpenseDraftDto buildValidatedDraft(
            AiStructuredExpense raw,
            String source,
            List<GroupMemberDto> members
    ) {
        Set<String> warnings = new LinkedHashSet<>();
        if (raw.warnings() != null) {
            for (String w : raw.warnings()) {
                if (w != null && !w.isBlank()) {
                    warnings.add(w.trim());
                }
            }
        }

        Set<UUID> validMemberIds = members == null
                ? Set.of()
                : members.stream().map(GroupMemberDto::id).collect(Collectors.toSet());

        String merchant = (raw.title() != null && !raw.title().isBlank())
                ? raw.title().trim()
                : "Untitled Expense";
        if (raw.title() == null || raw.title().isBlank()) {
            warnings.add("Expense title could not be determined");
        }

        String category = (raw.category() != null && !raw.category().isBlank())
                ? raw.category().trim().toUpperCase()
                : "GENERAL";

        LocalDate expenseDate = parseDate(raw.expenseDate(), warnings);

        UUID paidByUserId = raw.paidByUserId();
        if (paidByUserId != null && !validMemberIds.contains(paidByUserId)) {
            warnings.add("Suggested payer (" + paidByUserId + ") is not a member of this group");
            paidByUserId = null;
        }

        String splitType = (raw.splitType() != null && !raw.splitType().isBlank())
                ? raw.splitType().trim().toUpperCase()
                : "EQUAL";

        String currency = (raw.currency() != null && !raw.currency().isBlank())
                ? raw.currency().trim().toUpperCase()
                : "INR";

        BigDecimal totalAmount = parseNonNegativeAmount(raw.totalAmount(), "totalAmount", warnings);
        if (totalAmount.compareTo(BigDecimal.ZERO) == 0) {
            warnings.add("Total amount could not be determined or is zero");
        }
        BigDecimal taxAmount = parseNonNegativeAmount(raw.taxAmount(), "taxAmount", warnings);
        BigDecimal tipAmount = parseNonNegativeAmount(raw.tipAmount(), "tipAmount", warnings);

        List<CreateExpenseItemRequest> items = new ArrayList<>();
        BigDecimal itemsSum = ZERO;
        if (raw.items() != null) {
            for (AiLineItem item : raw.items()) {
                if (item == null || item.name() == null || item.name().isBlank()) {
                    continue;
                }
                BigDecimal qty = parsePositiveQuantity(item.quantity(), warnings);
                BigDecimal unitPrice = parseNonNegativeAmount(item.unitPrice(), "item.unitPrice", warnings);
                BigDecimal totalPrice = parseNonNegativeAmount(item.totalPrice(), "item.totalPrice", warnings);
                items.add(new CreateExpenseItemRequest(item.name().trim(), qty, unitPrice, totalPrice));
                itemsSum = itemsSum.add(totalPrice);
            }
        }

        if (!items.isEmpty() && totalAmount.compareTo(BigDecimal.ZERO) > 0) {
            BigDecimal expectedTotal = itemsSum.add(taxAmount).add(tipAmount).setScale(2, RoundingMode.HALF_UP);
            if (expectedTotal.compareTo(totalAmount) != 0) {
                warnings.add("Items + tax + tip sum (" + expectedTotal + ") does not match totalAmount (" + totalAmount + ")");
            }
        }

        List<CreateExpenseShareRequest> shares = new ArrayList<>();
        BigDecimal sharesSum = ZERO;
        if (raw.shares() != null) {
            for (AiShare share : raw.shares()) {
                if (share == null || share.userId() == null) {
                    warnings.add("Omitted share with missing userId");
                    continue;
                }
                if (!validMemberIds.contains(share.userId())) {
                    warnings.add("Ignored share for non-member user (" + share.userId() + ")");
                    continue;
                }
                BigDecimal shareAmount = parseNonNegativeAmount(share.shareAmount(), "shareAmount", warnings);
                shares.add(new CreateExpenseShareRequest(share.userId(), shareAmount, null));
                sharesSum = sharesSum.add(shareAmount);
            }
        }

        if (!shares.isEmpty() && totalAmount.compareTo(BigDecimal.ZERO) > 0
                && sharesSum.compareTo(totalAmount) != 0) {
            warnings.add("Share sum (" + sharesSum + ") does not match totalAmount (" + totalAmount + ")");
        }

        double confidence = raw.confidence() != null ? raw.confidence() : 0.85;
        confidence = Math.max(0.0, Math.min(1.0, confidence));
        if (!warnings.isEmpty() && confidence > 0.75) {
            confidence = 0.75;
        }

        return new ParsedExpenseDraftDto(
                merchant,
                category,
                expenseDate,
                paidByUserId,
                splitType,
                currency,
                totalAmount,
                taxAmount,
                tipAmount,
                source,
                List.copyOf(items),
                List.copyOf(shares),
                List.copyOf(warnings),
                confidence
        );
    }

    private LocalDate parseDate(String rawDate, Set<String> warnings) {
        if (rawDate == null || rawDate.isBlank()) {
            return LocalDate.now();
        }
        try {
            return LocalDate.parse(rawDate.trim());
        } catch (DateTimeParseException ex) {
            warnings.add("Unrecognized expenseDate '" + rawDate + "'; defaulted to today");
            return LocalDate.now();
        }
    }

    private BigDecimal parseNonNegativeAmount(String rawValue, String fieldName, Set<String> warnings) {
        if (rawValue == null || rawValue.isBlank()) {
            return ZERO;
        }
        try {
            BigDecimal parsed = new BigDecimal(rawValue.trim()).setScale(2, RoundingMode.HALF_UP);
            if (parsed.compareTo(BigDecimal.ZERO) < 0) {
                warnings.add(fieldName + " was negative (" + parsed + "); clamped to 0.00");
                return ZERO;
            }
            return parsed;
        } catch (NumberFormatException ex) {
            warnings.add("Invalid numeric value for " + fieldName + ": '" + rawValue + "'");
            return ZERO;
        }
    }

    private BigDecimal parsePositiveQuantity(String rawValue, Set<String> warnings) {
        if (rawValue == null || rawValue.isBlank()) {
            return ONE;
        }
        try {
            BigDecimal parsed = new BigDecimal(rawValue.trim()).setScale(2, RoundingMode.HALF_UP);
            if (parsed.compareTo(BigDecimal.ZERO) <= 0) {
                warnings.add("Item quantity was non-positive (" + parsed + "); defaulted to 1.00");
                return ONE;
            }
            return parsed;
        } catch (NumberFormatException ex) {
            warnings.add("Invalid item quantity '" + rawValue + "'; defaulted to 1.00");
            return ONE;
        }
    }

    public record AiStructuredExpense(
            String title,
            String category,
            String expenseDate,
            UUID paidByUserId,
            String splitType,
            String currency,
            String totalAmount,
            String taxAmount,
            String tipAmount,
            List<AiLineItem> items,
            List<AiShare> shares,
            List<String> warnings,
            Double confidence
    ) {
    }

    public record AiLineItem(
            String name,
            String quantity,
            String unitPrice,
            String totalPrice
    ) {
    }

    public record AiShare(
            UUID userId,
            String shareAmount
    ) {
    }
}
