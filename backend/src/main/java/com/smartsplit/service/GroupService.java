package com.smartsplit.service;

import com.smartsplit.dto.AddMemberRequest;
import com.smartsplit.dto.CreateGroupRequest;
import com.smartsplit.dto.GroupDetailDto;
import com.smartsplit.dto.GroupDto;
import com.smartsplit.dto.GroupMemberDto;
import com.smartsplit.entity.ExpenseGroup;
import com.smartsplit.entity.GroupMember;
import com.smartsplit.entity.User;
import com.smartsplit.exception.DuplicateResourceException;
import com.smartsplit.exception.ResourceNotFoundException;
import com.smartsplit.repository.ExpenseGroupRepository;
import com.smartsplit.repository.GroupMemberRepository;
import com.smartsplit.repository.UserRepository;
import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class GroupService {

    private final ExpenseGroupRepository expenseGroupRepository;
    private final GroupMemberRepository groupMemberRepository;
    private final UserRepository userRepository;
    private final GroupAccessService groupAccessService;
    private final SettlementService settlementService;

    public GroupService(
            ExpenseGroupRepository expenseGroupRepository,
            GroupMemberRepository groupMemberRepository,
            UserRepository userRepository,
            GroupAccessService groupAccessService,
            SettlementService settlementService
    ) {
        this.expenseGroupRepository = expenseGroupRepository;
        this.groupMemberRepository = groupMemberRepository;
        this.userRepository = userRepository;
        this.groupAccessService = groupAccessService;
        this.settlementService = settlementService;
    }

    @Transactional
    public GroupDto createGroup(CreateGroupRequest request) {
        UUID userId = groupAccessService.getAuthenticatedUserId();
        User creator = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found"));

        ExpenseGroup group = new ExpenseGroup();
        group.setName(request.name().trim());
        group.setCurrency(
                request.currency() != null && !request.currency().isBlank()
                        ? request.currency().trim().toUpperCase(Locale.ROOT)
                        : "INR"
        );
        group.setCreatedBy(creator);
        ExpenseGroup savedGroup = expenseGroupRepository.save(group);

        GroupMember ownerMembership = new GroupMember();
        ownerMembership.setGroup(savedGroup);
        ownerMembership.setUser(creator);
        ownerMembership.setRole("OWNER");
        groupMemberRepository.save(ownerMembership);

        return new GroupDto(
                savedGroup.getId(),
                savedGroup.getName(),
                savedGroup.getCurrency(),
                1L,
                BigDecimal.ZERO.setScale(2),
                savedGroup.getCreatedAt()
        );
    }

    @Transactional(readOnly = true)
    public List<GroupDto> listMyGroups() {
        UUID userId = groupAccessService.getAuthenticatedUserId();
        List<GroupMember> memberships = groupMemberRepository.findByUserId(userId);

        return memberships.stream()
                .map(membership -> {
                    ExpenseGroup group = membership.getGroup();
                    long memberCount = groupMemberRepository.countByGroupId(group.getId());
                    BigDecimal netBalance = settlementService.getUserNetBalance(group.getId(), userId);
                    return new GroupDto(
                            group.getId(),
                            group.getName(),
                            group.getCurrency(),
                            memberCount,
                            netBalance,
                            group.getCreatedAt()
                    );
                })
                .toList();
    }

    @Transactional(readOnly = true)
    public GroupDetailDto getGroupDetails(UUID groupId) {
        GroupMember callerMembership = groupAccessService.requireMembership(groupId);
        ExpenseGroup group = callerMembership.getGroup();

        List<GroupMemberDto> members = groupMemberRepository.findByGroupIdOrderByJoinedAtAsc(groupId)
                .stream()
                .map(GroupMemberDto::from)
                .toList();

        return new GroupDetailDto(
                group.getId(),
                group.getName(),
                group.getCurrency(),
                members.size(),
                group.getCreatedAt(),
                members
        );
    }

    @Transactional
    public GroupMemberDto addMember(UUID groupId, AddMemberRequest request) {
        GroupMember callerMembership = groupAccessService.requireMembership(groupId);
        String normalizedEmail = request.email().trim().toLowerCase(Locale.ROOT);

        User targetUser = userRepository.findByEmailIgnoreCase(normalizedEmail)
                .orElseThrow(() -> new ResourceNotFoundException("User with email " + normalizedEmail + " not found"));

        if (groupMemberRepository.existsByGroupIdAndUserId(groupId, targetUser.getId())) {
            throw new DuplicateResourceException("User is already a member of this group");
        }

        GroupMember member = new GroupMember();
        member.setGroup(callerMembership.getGroup());
        member.setUser(targetUser);
        member.setRole("MEMBER");
        return GroupMemberDto.from(groupMemberRepository.save(member));
    }
}
