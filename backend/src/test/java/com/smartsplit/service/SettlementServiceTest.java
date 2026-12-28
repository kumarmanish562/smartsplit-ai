package com.smartsplit.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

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
import com.smartsplit.service.SettlementService.MemberBalance;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class SettlementServiceTest {

    private SettlementService settlementService;

    @BeforeEach
    void setUp() {
        settlementService = new SettlementService(
                mock(GroupAccessService.class),
                mock(GroupMemberRepository.class),
                mock(ExpenseRepository.class),
                mock(ExpenseShareRepository.class),
                mock(SettlementRepository.class)
        );
    }

    @Test
    void twoPersonSplitGeneratesSingleSettlementWithUpiDeepLink() {
        User alice = user("Alice Kumar", "alice@okaxis");
        User bob = user("Bob", "bob@okicici");

        List<MemberBalance> balances = List.of(
                new MemberBalance(alice.getId(), alice.getName(), alice.getUpiId(), new BigDecimal("250.00")),
                new MemberBalance(bob.getId(), bob.getName(), bob.getUpiId(), new BigDecimal("-250.00"))
        );

        List<SettlementSuggestionDto> suggestions = settlementService.matchMinimumCashFlow(balances, "INR");

        assertThat(suggestions).hasSize(1);
        SettlementSuggestionDto s = suggestions.get(0);
        assertThat(s.fromUserId()).isEqualTo(bob.getId());
        assertThat(s.toUserId()).isEqualTo(alice.getId());
        assertThat(s.amount()).isEqualByComparingTo("250.00");
        assertThat(s.upiDeepLink())
                .isEqualTo("upi://pay?pa=alice@okaxis&pn=Alice%20Kumar&am=250.00&cu=INR&tn=SmartSplit");
    }

    @Test
    void threePersonCircularDebtSimplifiesToZeroTransactions() {
        User alice = user("Alice", "alice@upi");
        User bob = user("Bob", "bob@upi");
        User charlie = user("Charlie", "charlie@upi");

        ExpenseGroup group = new ExpenseGroup();
        group.setId(UUID.randomUUID());

        List<GroupMember> members = List.of(
                member(group, alice),
                member(group, bob),
                member(group, charlie)
        );

        // Circular debt: Alice pays 100 for Bob, Bob pays 100 for Charlie, Charlie pays 100 for Alice
        Expense e1 = expense(group, alice, "100.00");
        Expense e2 = expense(group, bob, "100.00");
        Expense e3 = expense(group, charlie, "100.00");

        List<ExpenseShare> shares = List.of(
                share(e1, bob, "100.00"),
                share(e2, charlie, "100.00"),
                share(e3, alice, "100.00")
        );

        Map<UUID, BigDecimal> net = settlementService.computeNetBalances(
                members, List.of(e1, e2, e3), shares, List.of()
        );

        assertThat(net.get(alice.getId())).isEqualByComparingTo("0.00");
        assertThat(net.get(bob.getId())).isEqualByComparingTo("0.00");
        assertThat(net.get(charlie.getId())).isEqualByComparingTo("0.00");

        List<MemberBalance> inputs = members.stream()
                .map(m -> new MemberBalance(
                        m.getUser().getId(),
                        m.getUser().getName(),
                        m.getUser().getUpiId(),
                        net.get(m.getUser().getId())
                ))
                .toList();

        assertThat(settlementService.matchMinimumCashFlow(inputs, "INR")).isEmpty();
    }

    @Test
    void oddDecimalSplitReconcilesCleanlyAcrossThreeMembers() {
        User alice = user("Alice", "alice@upi");
        User bob = user("Bob", "bob@upi");
        User charlie = user("Charlie", "charlie@upi");

        ExpenseGroup group = new ExpenseGroup();
        group.setId(UUID.randomUUID());

        List<GroupMember> members = List.of(
                member(group, alice),
                member(group, bob),
                member(group, charlie)
        );

        // Alice pays 100.00 split across 3 members: 33.34 + 33.33 + 33.33 = 100.00
        Expense e1 = expense(group, alice, "100.00");
        List<ExpenseShare> shares = List.of(
                share(e1, alice, "33.34"),
                share(e1, bob, "33.33"),
                share(e1, charlie, "33.33")
        );

        Map<UUID, BigDecimal> net = settlementService.computeNetBalances(
                members, List.of(e1), shares, List.of()
        );

        assertThat(net.get(alice.getId())).isEqualByComparingTo("66.66");
        assertThat(net.get(bob.getId())).isEqualByComparingTo("-33.33");
        assertThat(net.get(charlie.getId())).isEqualByComparingTo("-33.33");

        BigDecimal netSum = net.values().stream().reduce(BigDecimal.ZERO, BigDecimal::add);
        assertThat(netSum).isEqualByComparingTo("0.00");

        List<MemberBalance> inputs = members.stream()
                .map(m -> new MemberBalance(
                        m.getUser().getId(),
                        m.getUser().getName(),
                        m.getUser().getUpiId(),
                        net.get(m.getUser().getId())
                ))
                .toList();

        List<SettlementSuggestionDto> suggestions = settlementService.matchMinimumCashFlow(inputs, "INR");
        assertThat(suggestions).hasSize(2);
        BigDecimal totalSuggested = suggestions.stream()
                .map(SettlementSuggestionDto::amount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        assertThat(totalSuggested).isEqualByComparingTo("66.66");
    }

    @Test
    void missingUpiIdReturnsEmptyDeepLinkSafely() {
        User alice = user("Alice", null);
        User bob = user("Bob", "bob@upi");

        List<MemberBalance> balances = List.of(
                new MemberBalance(alice.getId(), alice.getName(), alice.getUpiId(), new BigDecimal("120.00")),
                new MemberBalance(bob.getId(), bob.getName(), bob.getUpiId(), new BigDecimal("-120.00"))
        );

        List<SettlementSuggestionDto> suggestions = settlementService.matchMinimumCashFlow(balances, "INR");
        assertThat(suggestions).hasSize(1);
        assertThat(suggestions.get(0).upiDeepLink()).isEmpty();
        assertThat(settlementService.buildUpiDeepLink("   ", "Alice", new BigDecimal("120.00"), "INR")).isEmpty();
    }

    private static User user(String name, String upiId) {
        User u = new User();
        u.setId(UUID.randomUUID());
        u.setName(name);
        u.setEmail(name.toLowerCase().replace(" ", "") + "@smartsplit.ai");
        u.setUpiId(upiId);
        return u;
    }

    private static GroupMember member(ExpenseGroup group, User user) {
        GroupMember gm = new GroupMember();
        gm.setId(UUID.randomUUID());
        gm.setGroup(group);
        gm.setUser(user);
        gm.setRole("MEMBER");
        return gm;
    }

    private static Expense expense(ExpenseGroup group, User paidBy, String amount) {
        Expense e = new Expense();
        e.setId(UUID.randomUUID());
        e.setGroup(group);
        e.setPaidBy(paidBy);
        e.setTotalAmount(new BigDecimal(amount));
        return e;
    }

    private static ExpenseShare share(Expense expense, User user, String amount) {
        ExpenseShare s = new ExpenseShare();
        s.setId(UUID.randomUUID());
        s.setExpense(expense);
        s.setUser(user);
        s.setShareAmount(new BigDecimal(amount));
        return s;
    }
}
