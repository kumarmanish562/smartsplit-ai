package com.smartsplit.service;

import com.smartsplit.entity.ExpenseGroup;
import com.smartsplit.entity.GroupMember;
import com.smartsplit.exception.ResourceNotFoundException;
import com.smartsplit.repository.ExpenseGroupRepository;
import com.smartsplit.repository.GroupMemberRepository;
import java.util.UUID;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class GroupAccessService {

    private final ExpenseGroupRepository expenseGroupRepository;
    private final GroupMemberRepository groupMemberRepository;

    public GroupAccessService(
            ExpenseGroupRepository expenseGroupRepository,
            GroupMemberRepository groupMemberRepository
    ) {
        this.expenseGroupRepository = expenseGroupRepository;
        this.groupMemberRepository = groupMemberRepository;
    }

    public UUID getAuthenticatedUserId() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof UUID userId)) {
            throw new AccessDeniedException("User is not authenticated");
        }
        return userId;
    }

    @Transactional(readOnly = true)
    public GroupMember requireMembership(UUID groupId) {
        return requireMembership(groupId, getAuthenticatedUserId());
    }

    @Transactional(readOnly = true)
    public GroupMember requireMembership(UUID groupId, UUID userId) {
        ExpenseGroup group = expenseGroupRepository.findById(groupId)
                .orElseThrow(() -> new ResourceNotFoundException("Group not found"));

        return groupMemberRepository.findByGroupIdAndUserId(group.getId(), userId)
                .orElseThrow(() -> new AccessDeniedException("You are not a member of this group"));
    }
}
