package com.smartsplit.repository;

import com.smartsplit.entity.Expense;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ExpenseRepository extends JpaRepository<Expense, UUID> {

    List<Expense> findByGroupIdOrderByExpenseDateDescCreatedAtDesc(UUID groupId);

    List<Expense> findByPaidById(UUID paidById);
}
