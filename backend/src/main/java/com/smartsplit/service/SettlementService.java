package com.smartsplit.service;

import com.smartsplit.dto.BalanceDto;
import com.smartsplit.dto.CreateSettlementRequest;
import com.smartsplit.dto.GroupBalancesResponse;
import com.smartsplit.dto.SettlementDto;
import com.smartsplit.dto.SettlementSuggestionDto;
import com.smartsplit.entity.Expense;
import com.smartsplit.entity.ExpenseGroup;
import com.smartsplit.entity.ExpenseShare;
import com.smartsplit.entity.GroupMember;
import com.smartsplit.entity.Settlement;
import com.smartsplit.entity.User;
import com.smartsplit.repository.ExpenseRepository;
import com.smartsplit.repository.ExpenseShareRepository;
import com.smartsplit.repository.GroupMemberRepository;
import com.smartsplit.repository.SettlementRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.PriorityQueue;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SettlementService {

    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);

    private final GroupAccessService groupAccessService;
    private final GroupMemberRepository groupMemberRepository;
    private final ExpenseRepository expenseRepository;
    private final ExpenseShareRepository expenseShareRepository;
    private final SettlementRepository settlementRepository;

    public SettlementService(
            GroupAccessService groupAccessService,
            GroupMemberRepository groupMemberRepository,
            ExpenseRepository expenseRepository,
            ExpenseShareRepository expenseShareRepository,
            SettlementRepository settlementRepository
    ) {
        this.groupAccessService = groupAccessService;
        this.groupMemberRepository = groupMemberRepository;
        this.expenseRepository = expenseRepository;
        this.expenseShareRepository = expenseShareRepository;
        this.settlementRepository = settlementRepository;
    }

    @Transactional(readOnly = true)
    public GroupBalancesResponse getGroupBalances(UUID groupId) {
        GroupMember callerMembership = groupAccessService.requireMembership(groupId);
        ExpenseGroup group = callerMembership.getGroup();

        List<GroupMember> members = groupMemberRepository.findByGroupIdOrderByJoinedAtAsc(groupId);
        List<Expense> expenses = expenseRepository.findByGroupIdOrderByExpenseDateDescCreatedAtDesc(groupId);
        List<ExpenseShare> shares = expenseShareRepository.findByExpenseGroupId(groupId);
        List<Settlement> settlements = settlementRepository.findByGroupIdOrderByCreatedAtDesc(groupId);

        Map<UUID, BigDecimal> netByUser = computeNetBalances(members, expenses, shares, settlements);

        List<BalanceDto> balanceDtos = new ArrayList<>(members.size());
        List<MemberBalance> memberBalances = new ArrayList<>(members.size());
        for (GroupMember member : members) {
            User user = member.getUser();
            BigDecimal net = netByUser.getOrDefault(user.getId(), ZERO).setScale(2, RoundingMode.HALF_UP);
            balanceDtos.add(new BalanceDto(user.getId(), user.getName(), net));
            memberBalances.add(new MemberBalance(user.getId(), user.getName(), user.getUpiId(), net));
        }

        List<SettlementSuggestionDto> suggestions = matchMinimumCashFlow(memberBalances, group.getCurrency());
        return new GroupBalancesResponse(balanceDtos, suggestions);
    }

    @Transactional(readOnly = true)
    public BigDecimal getUserNetBalance(UUID groupId, UUID userId) {
        List<GroupMember> members = groupMemberRepository.findByGroupIdOrderByJoinedAtAsc(groupId);
        List<Expense> expenses = expenseRepository.findByGroupIdOrderByExpenseDateDescCreatedAtDesc(groupId);
        List<ExpenseShare> shares = expenseShareRepository.findByExpenseGroupId(groupId);
        List<Settlement> settlements = settlementRepository.findByGroupIdOrderByCreatedAtDesc(groupId);

        return computeNetBalances(members, expenses, shares, settlements)
                .getOrDefault(userId, ZERO)
                .setScale(2, RoundingMode.HALF_UP);
    }

    @Transactional
    public SettlementDto recordSettlement(UUID groupId, CreateSettlementRequest request) {
        GroupMember callerMembership = groupAccessService.requireMembership(groupId);

        if (request.fromUserId().equals(request.toUserId())) {
            throw new IllegalArgumentException("fromUserId and toUserId cannot be the same user");
        }

        BigDecimal amount = request.amount().setScale(2, RoundingMode.HALF_UP);
        if (amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Settlement amount must be greater than zero");
        }

        GroupMember fromMember = groupMemberRepository.findByGroupIdAndUserId(groupId, request.fromUserId())
                .orElseThrow(() -> new IllegalArgumentException("fromUserId is not a member of this group"));
        GroupMember toMember = groupMemberRepository.findByGroupIdAndUserId(groupId, request.toUserId())
                .orElseThrow(() -> new IllegalArgumentException("toUserId is not a member of this group"));

        Settlement settlement = new Settlement();
        settlement.setGroup(callerMembership.getGroup());
        settlement.setFromUser(fromMember.getUser());
        settlement.setToUser(toMember.getUser());
        settlement.setAmount(amount);
        settlement.setUpiRef(request.upiRef() != null && !request.upiRef().isBlank() ? request.upiRef().trim() : null);
        settlement.setStatus("COMPLETED");

        return SettlementDto.from(settlementRepository.save(settlement));
    }

    public Map<UUID, BigDecimal> computeNetBalances(
            List<GroupMember> members,
            List<Expense> expenses,
            List<ExpenseShare> shares,
            List<Settlement> settlements
    ) {
        Map<UUID, BigDecimal> netByUser = new LinkedHashMap<>();
        for (GroupMember member : members) {
            netByUser.put(member.getUser().getId(), ZERO);
        }

        for (Expense expense : expenses) {
            UUID paidById = expense.getPaidBy().getId();
            netByUser.merge(paidById, expense.getTotalAmount(), BigDecimal::add);
        }

        for (ExpenseShare share : shares) {
            UUID userId = share.getUser().getId();
            netByUser.merge(userId, share.getShareAmount().negate(), BigDecimal::add);
        }

        for (Settlement settlement : settlements) {
            UUID fromId = settlement.getFromUser().getId();
            UUID toId = settlement.getToUser().getId();
            BigDecimal amt = settlement.getAmount();
            netByUser.merge(fromId, amt, BigDecimal::add);
            netByUser.merge(toId, amt.negate(), BigDecimal::add);
        }

        netByUser.replaceAll((k, v) -> v.setScale(2, RoundingMode.HALF_UP));
        return netByUser;
    }

    public List<SettlementSuggestionDto> matchMinimumCashFlow(
            List<MemberBalance> memberBalances,
            String currency
    ) {
        Comparator<PartyNode> byAmountDescThenId = Comparator
                .comparing(PartyNode::amount, Comparator.reverseOrder())
                .thenComparing(PartyNode::userId);

        PriorityQueue<PartyNode> debtors = new PriorityQueue<>(byAmountDescThenId);
        PriorityQueue<PartyNode> creditors = new PriorityQueue<>(byAmountDescThenId);

        for (MemberBalance mb : memberBalances) {
            BigDecimal net = mb.netBalance().setScale(2, RoundingMode.HALF_UP);
            int cmp = net.compareTo(BigDecimal.ZERO);
            if (cmp < 0) {
                debtors.add(new PartyNode(mb.userId(), mb.userName(), mb.upiId(), net.negate()));
            } else if (cmp > 0) {
                creditors.add(new PartyNode(mb.userId(), mb.userName(), mb.upiId(), net));
            }
        }

        List<SettlementSuggestionDto> suggestions = new ArrayList<>();
        String effectiveCurrency = (currency == null || currency.isBlank()) ? "INR" : currency;

        while (!debtors.isEmpty() && !creditors.isEmpty()) {
            PartyNode debtor = debtors.poll();
            PartyNode creditor = creditors.poll();

            BigDecimal transfer = debtor.amount().min(creditor.amount()).setScale(2, RoundingMode.HALF_UP);
            if (transfer.compareTo(BigDecimal.ZERO) > 0) {
                String upiDeepLink = buildUpiDeepLink(
                        creditor.upiId(),
                        creditor.userName(),
                        transfer,
                        effectiveCurrency
                );
                suggestions.add(new SettlementSuggestionDto(
                        debtor.userId(),
                        debtor.userName(),
                        debtor.upiId(),
                        creditor.userId(),
                        creditor.userName(),
                        creditor.upiId(),
                        transfer,
                        upiDeepLink
                ));
            }

            BigDecimal remainingDebt = debtor.amount().subtract(transfer).setScale(2, RoundingMode.HALF_UP);
            BigDecimal remainingCredit = creditor.amount().subtract(transfer).setScale(2, RoundingMode.HALF_UP);

            if (remainingDebt.compareTo(BigDecimal.ZERO) > 0) {
                debtors.add(new PartyNode(debtor.userId(), debtor.userName(), debtor.upiId(), remainingDebt));
            }
            if (remainingCredit.compareTo(BigDecimal.ZERO) > 0) {
                creditors.add(new PartyNode(creditor.userId(), creditor.userName(), creditor.upiId(), remainingCredit));
            }
        }

        return suggestions;
    }

    public String buildUpiDeepLink(
            String toUpiId,
            String toName,
            BigDecimal amount,
            String currency
    ) {
        if (toUpiId == null || toUpiId.isBlank()) {
            return "";
        }
        String encodedName = URLEncoder.encode(toName == null ? "" : toName, StandardCharsets.UTF_8)
                .replace("+", "%20");
        String formattedAmount = amount.setScale(2, RoundingMode.HALF_UP).toPlainString();
        return String.format(
                "upi://pay?pa=%s&pn=%s&am=%s&cu=%s&tn=SmartSplit",
                toUpiId.trim(),
                encodedName,
                formattedAmount,
                currency
        );
    }

    public record MemberBalance(UUID userId, String userName, String upiId, BigDecimal netBalance) {
    }

    private record PartyNode(UUID userId, String userName, String upiId, BigDecimal amount) {
    }
}
