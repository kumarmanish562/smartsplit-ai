package com.smartsplit.service;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.smartsplit.dto.CreateExpenseRequest;
import com.smartsplit.dto.CreateExpenseShareRequest;
import com.smartsplit.entity.ExpenseGroup;
import com.smartsplit.entity.GroupMember;
import com.smartsplit.entity.User;
import com.smartsplit.repository.ExpenseItemRepository;
import com.smartsplit.repository.ExpenseRepository;
import com.smartsplit.repository.ExpenseShareRepository;
import com.smartsplit.repository.GroupMemberRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;

class ExpenseServiceTest {

    @Test
    void createExpenseRejectsShareSumMismatch() {
        GroupAccessService groupAccessService = mock(GroupAccessService.class);
        GroupMemberRepository groupMemberRepository = mock(GroupMemberRepository.class);
        ExpenseService expenseService = new ExpenseService(
                groupAccessService,
                groupMemberRepository,
                mock(ExpenseRepository.class),
                mock(ExpenseItemRepository.class),
                mock(ExpenseShareRepository.class)
        );

        UUID groupId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        ExpenseGroup group = new ExpenseGroup();
        group.setId(groupId);
        User user = new User();
        user.setId(userId);
        user.setName("Alice");

        GroupMember gm = new GroupMember();
        gm.setGroup(group);
        gm.setUser(user);
        gm.setRole("OWNER");

        when(groupAccessService.requireMembership(groupId)).thenReturn(gm);
        when(groupMemberRepository.findByGroupIdOrderByJoinedAtAsc(groupId)).thenReturn(List.of(gm));

        CreateExpenseRequest request = new CreateExpenseRequest(
                "Cafe",
                "FOOD",
                LocalDate.of(2026, 12, 28),
                userId,
                new BigDecimal("100.00"),
                BigDecimal.ZERO,
                BigDecimal.ZERO,
                null,
                "MANUAL",
                List.of(),
                List.of(new CreateExpenseShareRequest(userId, new BigDecimal("99.99"), null))
        );

        assertThatThrownBy(() -> expenseService.createExpense(groupId, request))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("must equal totalAmount");
    }

    @Test
    void listExpensesPropagatesAccessDeniedForNonMember() {
        GroupAccessService groupAccessService = mock(GroupAccessService.class);
        ExpenseService expenseService = new ExpenseService(
                groupAccessService,
                mock(GroupMemberRepository.class),
                mock(ExpenseRepository.class),
                mock(ExpenseItemRepository.class),
                mock(ExpenseShareRepository.class)
        );

        UUID groupId = UUID.randomUUID();
        when(groupAccessService.requireMembership(groupId))
                .thenThrow(new AccessDeniedException("You are not a member of this group"));

        assertThatThrownBy(() -> expenseService.listExpenses(groupId))
                .isInstanceOf(AccessDeniedException.class);
    }
}
