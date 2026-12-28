package com.smartsplit.repository;

import com.smartsplit.entity.ExpenseShare;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ExpenseShareRepository extends JpaRepository<ExpenseShare, UUID> {

    List<ExpenseShare> findByExpenseId(UUID expenseId);

    List<ExpenseShare> findByExpenseIdIn(Collection<UUID> expenseIds);

    List<ExpenseShare> findByExpenseGroupId(UUID groupId);

    List<ExpenseShare> findByUserId(UUID userId);
}
