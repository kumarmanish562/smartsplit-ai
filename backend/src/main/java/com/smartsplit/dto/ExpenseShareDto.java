package com.smartsplit.dto;

import com.smartsplit.entity.ExpenseShare;
import java.math.BigDecimal;
import java.util.UUID;

public record ExpenseShareDto(
        UUID id,
        UUID userId,
        String userName,
        UUID expenseItemId,
        BigDecimal shareAmount
) {
    public static ExpenseShareDto from(ExpenseShare share) {
        return new ExpenseShareDto(
                share.getId(),
                share.getUser().getId(),
                share.getUser().getName(),
                share.getExpenseItem() != null ? share.getExpenseItem().getId() : null,
                share.getShareAmount()
        );
    }
}
