package com.smartsplit.service;

import com.smartsplit.dto.CreateExpenseItemRequest;
import com.smartsplit.dto.CreateExpenseRequest;
import com.smartsplit.dto.CreateExpenseShareRequest;
import com.smartsplit.dto.ExpenseDto;
import com.smartsplit.dto.ExpenseItemDto;
import com.smartsplit.dto.ExpenseShareDto;
import com.smartsplit.entity.Expense;
import com.smartsplit.entity.ExpenseGroup;
import com.smartsplit.entity.ExpenseItem;
import com.smartsplit.entity.ExpenseShare;
import com.smartsplit.entity.GroupMember;
import com.smartsplit.entity.User;
import com.smartsplit.exception.ResourceNotFoundException;
import com.smartsplit.repository.ExpenseItemRepository;
import com.smartsplit.repository.ExpenseRepository;
import com.smartsplit.repository.ExpenseShareRepository;
import com.smartsplit.repository.GroupMemberRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ExpenseService {

    private final GroupAccessService groupAccessService;
    private final GroupMemberRepository groupMemberRepository;
    private final ExpenseRepository expenseRepository;
    private final ExpenseItemRepository expenseItemRepository;
    private final ExpenseShareRepository expenseShareRepository;

    public ExpenseService(
            GroupAccessService groupAccessService,
            GroupMemberRepository groupMemberRepository,
            ExpenseRepository expenseRepository,
            ExpenseItemRepository expenseItemRepository,
            ExpenseShareRepository expenseShareRepository
    ) {
        this.groupAccessService = groupAccessService;
        this.groupMemberRepository = groupMemberRepository;
        this.expenseRepository = expenseRepository;
        this.expenseItemRepository = expenseItemRepository;
        this.expenseShareRepository = expenseShareRepository;
    }

    @Transactional
    public ExpenseDto createExpense(UUID groupId, CreateExpenseRequest request) {
        GroupMember callerMembership = groupAccessService.requireMembership(groupId);
        ExpenseGroup group = callerMembership.getGroup();

        Map<UUID, User> memberUsersById = new LinkedHashMap<>();
        for (GroupMember member : groupMemberRepository.findByGroupIdOrderByJoinedAtAsc(groupId)) {
            memberUsersById.put(member.getUser().getId(), member.getUser());
        }

        User paidByUser = memberUsersById.get(request.paidByUserId());
        if (paidByUser == null) {
            throw new IllegalArgumentException("paidByUserId must belong to the group");
        }

        BigDecimal totalAmount = request.totalAmount().setScale(2, RoundingMode.HALF_UP);
        BigDecimal taxAmount = request.taxAmount() != null
                ? request.taxAmount().setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        BigDecimal tipAmount = request.tipAmount() != null
                ? request.tipAmount().setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);

        BigDecimal sharesSum = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        for (CreateExpenseShareRequest shareReq : request.shares()) {
            if (!memberUsersById.containsKey(shareReq.userId())) {
                throw new IllegalArgumentException("Share userId " + shareReq.userId() + " does not belong to the group");
            }
            sharesSum = sharesSum.add(shareReq.shareAmount().setScale(2, RoundingMode.HALF_UP));
        }

        if (sharesSum.compareTo(totalAmount) != 0) {
            throw new IllegalArgumentException(
                    "Sum of shareAmount (" + sharesSum + ") must equal totalAmount (" + totalAmount + ")"
            );
        }

        Expense expense = new Expense();
        expense.setGroup(group);
        expense.setPaidBy(paidByUser);
        expense.setMerchant(request.merchant().trim());
        expense.setCategory(
                request.category() != null && !request.category().isBlank()
                        ? request.category().trim()
                        : "GENERAL"
        );
        expense.setExpenseDate(request.expenseDate());
        expense.setTotalAmount(totalAmount);
        expense.setTaxAmount(taxAmount);
        expense.setTipAmount(tipAmount);
        expense.setReceiptUrl(request.receiptUrl());
        expense.setSource(
                request.source() != null && !request.source().isBlank()
                        ? request.source().trim()
                        : "MANUAL"
        );
        Expense savedExpense = expenseRepository.save(expense);

        List<ExpenseItem> savedItems = new ArrayList<>();
        if (request.items() != null && !request.items().isEmpty()) {
            for (CreateExpenseItemRequest itemReq : request.items()) {
                ExpenseItem item = new ExpenseItem();
                item.setExpense(savedExpense);
                item.setName(itemReq.name().trim());
                item.setQuantity(
                        itemReq.quantity() != null
                                ? itemReq.quantity().setScale(2, RoundingMode.HALF_UP)
                                : BigDecimal.ONE.setScale(2, RoundingMode.HALF_UP)
                );
                item.setUnitPrice(itemReq.unitPrice().setScale(2, RoundingMode.HALF_UP));
                item.setTotalPrice(itemReq.totalPrice().setScale(2, RoundingMode.HALF_UP));
                savedItems.add(item);
            }
            savedItems = expenseItemRepository.saveAll(savedItems);
        }

        Map<UUID, ExpenseItem> itemsById = new LinkedHashMap<>();
        for (ExpenseItem item : savedItems) {
            itemsById.put(item.getId(), item);
        }

        List<ExpenseShare> sharesToSave = new ArrayList<>(request.shares().size());
        for (CreateExpenseShareRequest shareReq : request.shares()) {
            ExpenseShare share = new ExpenseShare();
            share.setExpense(savedExpense);
            share.setUser(memberUsersById.get(shareReq.userId()));
            share.setShareAmount(shareReq.shareAmount().setScale(2, RoundingMode.HALF_UP));
            if (shareReq.expenseItemId() != null) {
                ExpenseItem linkedItem = itemsById.get(shareReq.expenseItemId());
                if (linkedItem == null) {
                    throw new IllegalArgumentException(
                            "expenseItemId " + shareReq.expenseItemId() + " does not belong to this expense"
                    );
                }
                share.setExpenseItem(linkedItem);
            }
            sharesToSave.add(share);
        }
        List<ExpenseShare> savedShares = expenseShareRepository.saveAll(sharesToSave);

        return ExpenseDto.from(
                savedExpense,
                savedItems.stream().map(ExpenseItemDto::from).toList(),
                savedShares.stream().map(ExpenseShareDto::from).toList()
        );
    }

    @Transactional(readOnly = true)
    public List<ExpenseDto> listExpenses(UUID groupId) {
        groupAccessService.requireMembership(groupId);

        List<Expense> expenses = expenseRepository.findByGroupIdOrderByExpenseDateDescCreatedAtDesc(groupId);
        if (expenses.isEmpty()) {
            return List.of();
        }

        List<UUID> expenseIds = expenses.stream().map(Expense::getId).toList();
        Map<UUID, List<ExpenseItemDto>> itemsByExpenseId = new LinkedHashMap<>();
        for (ExpenseItem item : expenseItemRepository.findByExpenseIdIn(expenseIds)) {
            itemsByExpenseId
                    .computeIfAbsent(item.getExpense().getId(), k -> new ArrayList<>())
                    .add(ExpenseItemDto.from(item));
        }

        Map<UUID, List<ExpenseShareDto>> sharesByExpenseId = new LinkedHashMap<>();
        for (ExpenseShare share : expenseShareRepository.findByExpenseIdIn(expenseIds)) {
            sharesByExpenseId
                    .computeIfAbsent(share.getExpense().getId(), k -> new ArrayList<>())
                    .add(ExpenseShareDto.from(share));
        }

        return expenses.stream()
                .map(exp -> ExpenseDto.from(
                        exp,
                        itemsByExpenseId.getOrDefault(exp.getId(), List.of()),
                        sharesByExpenseId.getOrDefault(exp.getId(), List.of())
                ))
                .toList();
    }

    @Transactional
    public void deleteExpense(UUID groupId, UUID expenseId) {
        GroupMember callerMembership = groupAccessService.requireMembership(groupId);
        Expense expense = expenseRepository.findById(expenseId)
                .filter(e -> e.getGroup().getId().equals(groupId))
                .orElseThrow(() -> new ResourceNotFoundException("Expense not found"));

        boolean isOwner = "OWNER".equalsIgnoreCase(callerMembership.getRole());
        boolean isPayer = expense.getPaidBy().getId().equals(callerMembership.getUser().getId());
        if (!isOwner && !isPayer) {
            throw new AccessDeniedException("Only the group OWNER or the user who paid can delete this expense");
        }

        expenseRepository.delete(expense);
    }
}
