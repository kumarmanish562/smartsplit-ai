package com.smartsplit.repository;

import com.smartsplit.entity.ExpenseGroup;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ExpenseGroupRepository extends JpaRepository<ExpenseGroup, UUID> {
}
