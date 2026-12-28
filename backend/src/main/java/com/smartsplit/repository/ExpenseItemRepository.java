package com.smartsplit.repository;

import com.smartsplit.entity.ExpenseItem;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ExpenseItemRepository extends JpaRepository<ExpenseItem, UUID> {

    List<ExpenseItem> findByExpenseId(UUID expenseId);

    List<ExpenseItem> findByExpenseIdIn(Collection<UUID> expenseIds);
}
