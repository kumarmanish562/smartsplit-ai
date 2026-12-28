package com.smartsplit.repository;

import com.smartsplit.entity.ExpenseShare;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ExpenseShareRepository extends JpaRepository<ExpenseShare, UUID> {

    List<ExpenseShare> findByExpenseId(UUID expenseId);

    List<ExpenseShare> findByUserId(UUID userId);
}
