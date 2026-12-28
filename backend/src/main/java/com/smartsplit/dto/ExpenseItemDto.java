package com.smartsplit.dto;

import com.smartsplit.entity.ExpenseItem;
import java.math.BigDecimal;
import java.util.UUID;

public record ExpenseItemDto(
        UUID id,
        String name,
        BigDecimal quantity,
        BigDecimal unitPrice,
        BigDecimal totalPrice
) {
    public static ExpenseItemDto from(ExpenseItem item) {
        return new ExpenseItemDto(
                item.getId(),
                item.getName(),
                item.getQuantity(),
                item.getUnitPrice(),
                item.getTotalPrice()
        );
    }
}
