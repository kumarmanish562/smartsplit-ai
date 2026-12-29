package com.smartsplit.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record ParsedExpenseDraftDto(
        String merchant,
        String category,
        LocalDate expenseDate,
        UUID paidByUserId,
        String splitType,
        String currency,
        BigDecimal totalAmount,
        BigDecimal taxAmount,
        BigDecimal tipAmount,
        String source,
        List<CreateExpenseItemRequest> items,
        List<CreateExpenseShareRequest> shares,
        List<String> warnings,
        double confidence
) {
}
