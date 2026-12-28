package com.smartsplit.dto;

import com.smartsplit.entity.Expense;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record ExpenseDto(
        UUID id,
        UUID groupId,
        UUID paidByUserId,
        String paidByUserName,
        String merchant,
        String category,
        BigDecimal totalAmount,
        BigDecimal taxAmount,
        BigDecimal tipAmount,
        LocalDate expenseDate,
        String receiptUrl,
        String source,
        Instant createdAt,
        List<ExpenseItemDto> items,
        List<ExpenseShareDto> shares
) {
    public static ExpenseDto from(
            Expense expense,
            List<ExpenseItemDto> items,
            List<ExpenseShareDto> shares
    ) {
        return new ExpenseDto(
                expense.getId(),
                expense.getGroup().getId(),
                expense.getPaidBy().getId(),
                expense.getPaidBy().getName(),
                expense.getMerchant(),
                expense.getCategory(),
                expense.getTotalAmount(),
                expense.getTaxAmount(),
                expense.getTipAmount(),
                expense.getExpenseDate(),
                expense.getReceiptUrl(),
                expense.getSource(),
                expense.getCreatedAt(),
                items,
                shares
        );
    }
}
