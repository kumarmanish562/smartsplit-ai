import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { balancesApi, expensesApi, getErrorMessage, groupsApi } from '../api/client';
import { AddExpenseModal } from '../components/AddExpenseModal';
import { useAuth } from '../context/AuthContext';
import type {
  ExpenseDto,
  GroupBalancesResponse,
  GroupDetailDto,
  SettlementSuggestionDto,
} from '../types/api';
import { formatCurrency } from '../utils/format';

interface GroupDetailScreenProps {
  groupId: string;
  onBack: () => void;
}

type TabKey = 'expenses' | 'balances' | 'members';

export function GroupDetailScreen({ groupId, onBack }: GroupDetailScreenProps) {
  const { user } = useAuth();
  const [tab, setTab] = useState<TabKey>('expenses');
  const [group, setGroup] = useState<GroupDetailDto | null>(null);
  const [expenses, setExpenses] = useState<ExpenseDto[]>([]);
  const [balances, setBalances] = useState<GroupBalancesResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [settlingKey, setSettlingKey] = useState<string | null>(null);

  const [memberEmail, setMemberEmail] = useState('');
  const [addingMember, setAddingMember] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [detailData, expenseData, balanceData] = await Promise.all([
          groupsApi.getDetail(groupId),
          expensesApi.list(groupId),
          balancesApi.getBalances(groupId),
        ]);
        setGroup(detailData);
        setExpenses(expenseData);
        setBalances(balanceData);
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [groupId]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const handlePayViaUpi = async (s: SettlementSuggestionDto) => {
    if (!s.toUpiId || !s.upiDeepLink) {
      Alert.alert(
        'UPI ID Not Configured',
        `${s.toUserName} has not added a UPI ID to their profile yet.`
      );
      return;
    }

    const currency = group?.currency ?? 'INR';
    const url =
      s.upiDeepLink ||
      `upi://pay?pa=${encodeURIComponent(s.toUpiId)}&pn=${encodeURIComponent(s.toUserName)}&am=${s.amount.toFixed(2)}&cu=${currency}&tn=SmartSplit`;

    try {
      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        Alert.alert(
          'No UPI App Available',
          `Could not find an app to handle UPI payments. UPI ID: ${s.toUpiId}`
        );
        return;
      }
      await Linking.openURL(url);
    } catch {
      Alert.alert(
        'Unable to Open UPI App',
        `Please pay ${formatCurrency(s.amount, currency)} to ${s.toUpiId} manually.`
      );
    }
  };

  const handleMarkSettled = async (s: SettlementSuggestionDto) => {
    const key = `${s.fromUserId}-${s.toUserId}`;
    setSettlingKey(key);
    try {
      await balancesApi.recordSettlement(groupId, {
        fromUserId: s.fromUserId,
        toUserId: s.toUserId,
        amount: s.amount,
      });
      const updated = await balancesApi.getBalances(groupId);
      setBalances(updated);
    } catch (err) {
      Alert.alert('Settlement Failed', getErrorMessage(err));
    } finally {
      setSettlingKey(null);
    }
  };

  const handleAddMember = async () => {
    setMemberError(null);
    if (!memberEmail.trim()) {
      setMemberError('Enter an email address.');
      return;
    }
    setAddingMember(true);
    try {
      const added = await groupsApi.addMember(groupId, { email: memberEmail.trim() });
      setGroup((prev) =>
        prev
          ? { ...prev, memberCount: prev.memberCount + 1, members: [...prev.members, added] }
          : prev
      );
      setMemberEmail('');
      const updated = await balancesApi.getBalances(groupId);
      setBalances(updated);
    } catch (err) {
      setMemberError(getErrorMessage(err));
    } finally {
      setAddingMember(false);
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    try {
      await expensesApi.remove(groupId, expenseId);
      setExpenses((prev) => prev.filter((e) => e.id !== expenseId));
      const updated = await balancesApi.getBalances(groupId);
      setBalances(updated);
    } catch (err) {
      Alert.alert('Delete Failed', getErrorMessage(err));
    }
  };

  const isOwner = Boolean(group?.members.some((m) => m.id === user?.id && m.role === 'OWNER'));

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack}>
          <Text style={styles.backText}>← Groups</Text>
        </TouchableOpacity>
        {group && (
          <TouchableOpacity style={styles.addBtn} onPress={() => setShowAddExpense(true)}>
            <Text style={styles.addBtnText}>+ Expense</Text>
          </TouchableOpacity>
        )}
      </View>

      {group && (
        <View style={styles.titleBar}>
          <Text style={styles.title}>{group.name}</Text>
          <Text style={styles.subtitle}>
            {group.currency} · {group.memberCount} {group.memberCount === 1 ? 'member' : 'members'}
          </Text>
        </View>
      )}

      {error && (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => void loadData(false)}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color="#6366f1" />
        </View>
      ) : group ? (
        <>
          <View style={styles.tabRow}>
            {(['expenses', 'balances', 'members'] as const).map((t) => (
              <TouchableOpacity
                key={t}
                style={[styles.tabBtn, tab === t && styles.tabBtnActive]}
                onPress={() => setTab(t)}
              >
                <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
                  {t === 'expenses'
                    ? `Expenses (${expenses.length})`
                    : t === 'balances'
                      ? 'Balances'
                      : `Members (${group.members.length})`}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <ScrollView
            contentContainerStyle={styles.content}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void loadData(true)}
                tintColor="#6366f1"
              />
            }
          >
            {tab === 'expenses' && (
              <>
                {expenses.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyTitle}>No expenses yet</Text>
                    <Text style={styles.emptySub}>
                      Tap &quot;+ Expense&quot; to add manually or parse with AI.
                    </Text>
                  </View>
                ) : (
                  expenses.map((exp) => {
                    const canDelete = isOwner || exp.paidByUserId === user?.id;
                    return (
                      <View key={exp.id} style={styles.card}>
                        <View style={styles.rowBetween}>
                          <View style={styles.flex1}>
                            <Text style={styles.cardTitle}>{exp.merchant}</Text>
                            <Text style={styles.cardMeta}>
                              Paid by {exp.paidByUserName} · {exp.expenseDate} · {exp.category}
                              {exp.source.startsWith('AI') ? ` · ${exp.source}` : ''}
                            </Text>
                          </View>
                          <Text style={styles.amount}>
                            {formatCurrency(exp.totalAmount, group.currency)}
                          </Text>
                        </View>

                        {exp.shares.length > 0 && (
                          <View style={styles.shareWrap}>
                            {exp.shares.map((s) => (
                              <Text key={s.id} style={styles.shareChip}>
                                {s.userName}: {formatCurrency(s.shareAmount, group.currency)}
                              </Text>
                            ))}
                          </View>
                        )}

                        {canDelete && (
                          <TouchableOpacity
                            onPress={() => void handleDeleteExpense(exp.id)}
                            style={styles.deleteBtn}
                          >
                            <Text style={styles.deleteText}>Delete</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    );
                  })
                )}
              </>
            )}

            {tab === 'balances' && balances && (
              <>
                <Text style={styles.sectionTitle}>Net Balances</Text>
                {balances.balances.map((b) => {
                  const isPos = b.netBalance > 0;
                  const isNeg = b.netBalance < 0;
                  return (
                    <View key={b.userId} style={styles.balanceRow}>
                      <Text style={styles.memberName}>{b.userName}</Text>
                      <Text
                        style={[
                          styles.balanceValue,
                          isPos ? styles.posText : isNeg ? styles.negText : styles.neutralText,
                        ]}
                      >
                        {isPos
                          ? `Gets back ${formatCurrency(b.netBalance, group.currency)}`
                          : isNeg
                            ? `Owes ${formatCurrency(Math.abs(b.netBalance), group.currency)}`
                            : 'Settled'}
                      </Text>
                    </View>
                  );
                })}

                <Text style={[styles.sectionTitle, styles.sectionGap]}>Suggested Settlements</Text>
                {balances.suggestedSettlements.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyTitle}>All settled up!</Text>
                  </View>
                ) : (
                  balances.suggestedSettlements.map((s) => {
                    const key = `${s.fromUserId}-${s.toUserId}`;
                    return (
                      <View key={key} style={styles.card}>
                        <Text style={styles.cardTitle}>
                          {s.fromUserName} → {s.toUserName}
                        </Text>
                        <Text style={styles.settleAmt}>
                          {formatCurrency(s.amount, group.currency)}
                        </Text>
                        <View style={styles.settleActions}>
                          <TouchableOpacity
                            style={styles.upiBtn}
                            onPress={() => void handlePayViaUpi(s)}
                          >
                            <Text style={styles.upiBtnText}>Pay via UPI</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.settledBtn, settlingKey === key && styles.disabled]}
                            disabled={settlingKey === key}
                            onPress={() => void handleMarkSettled(s)}
                          >
                            <Text style={styles.settledBtnText}>
                              {settlingKey === key ? 'Saving...' : 'Mark Settled'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })
                )}
              </>
            )}

            {tab === 'members' && (
              <>
                <Text style={styles.sectionTitle}>Add Member</Text>
                {memberError && (
                  <View style={styles.errorBox}>
                    <Text style={styles.errorText}>{memberError}</Text>
                  </View>
                )}
                <View style={styles.addMemberRow}>
                  <TextInput
                    style={styles.memberInput}
                    value={memberEmail}
                    onChangeText={setMemberEmail}
                    placeholder="friend@example.com"
                    placeholderTextColor="#64748b"
                    autoCapitalize="none"
                    keyboardType="email-address"
                  />
                  <TouchableOpacity
                    style={[styles.addBtn, addingMember && styles.disabled]}
                    disabled={addingMember}
                    onPress={() => void handleAddMember()}
                  >
                    <Text style={styles.addBtnText}>{addingMember ? '...' : 'Add'}</Text>
                  </TouchableOpacity>
                </View>

                <Text style={[styles.sectionTitle, styles.sectionGap]}>Current Members</Text>
                {group.members.map((m) => (
                  <View key={m.id} style={styles.balanceRow}>
                    <View>
                      <Text style={styles.memberName}>{m.name}</Text>
                      <Text style={styles.cardMeta}>
                        {m.email}
                        {m.upiId ? ` · ${m.upiId}` : ''}
                      </Text>
                    </View>
                    <Text style={styles.roleBadge}>{m.role}</Text>
                  </View>
                ))}
              </>
            )}
          </ScrollView>
        </>
      ) : null}

      {group && (
        <AddExpenseModal
          visible={showAddExpense}
          groupId={group.id}
          currency={group.currency}
          members={group.members}
          currentUserId={user?.id ?? ''}
          onClose={() => setShowAddExpense(false)}
          onCreated={async (created) => {
            setExpenses((prev) => [created, ...prev]);
            setShowAddExpense(false);
            try {
              const updated = await balancesApi.getBalances(groupId);
              setBalances(updated);
            } catch {
              // Ignore secondary refresh error
            }
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020617' },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backText: { color: '#818cf8', fontSize: 15, fontWeight: '600' },
  addBtn: {
    backgroundColor: '#4f46e5',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  addBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  titleBar: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 },
  title: { fontSize: 22, fontWeight: '700', color: '#f8fafc' },
  subtitle: { fontSize: 12, color: '#94a3b8', marginTop: 2 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  tabRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
    paddingHorizontal: 12,
  },
  tabBtn: { paddingHorizontal: 12, paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabBtnActive: { borderBottomColor: '#6366f1' },
  tabText: { color: '#94a3b8', fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: '#f8fafc' },
  content: { padding: 16, paddingBottom: 40 },
  card: {
    backgroundColor: '#0f172a',
    borderColor: '#1e293b',
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  flex1: { flex: 1 },
  cardTitle: { color: '#f8fafc', fontSize: 15, fontWeight: '700' },
  cardMeta: { color: '#94a3b8', fontSize: 12, marginTop: 3 },
  amount: { color: '#f8fafc', fontSize: 16, fontWeight: '700' },
  shareWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  shareChip: {
    backgroundColor: '#020617',
    color: '#cbd5e1',
    fontSize: 11,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  deleteBtn: { marginTop: 10, alignSelf: 'flex-end' },
  deleteText: { color: '#fb7185', fontSize: 12, fontWeight: '600' },
  sectionTitle: { color: '#f8fafc', fontSize: 15, fontWeight: '700', marginBottom: 10 },
  sectionGap: { marginTop: 16 },
  balanceRow: {
    backgroundColor: '#0f172a',
    borderColor: '#1e293b',
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    marginBottom: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  memberName: { color: '#f8fafc', fontSize: 14, fontWeight: '600' },
  balanceValue: { fontSize: 13, fontWeight: '700' },
  posText: { color: '#34d399' },
  negText: { color: '#fb7185' },
  neutralText: { color: '#94a3b8' },
  settleAmt: { color: '#34d399', fontSize: 18, fontWeight: '700', marginTop: 4 },
  settleActions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  upiBtn: {
    flex: 1,
    backgroundColor: '#1e293b',
    borderColor: '#4f46e5',
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  upiBtnText: { color: '#a5b4fc', fontWeight: '700', fontSize: 13 },
  settledBtn: {
    flex: 1,
    backgroundColor: '#059669',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  settledBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  addMemberRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  memberInput: {
    flex: 1,
    backgroundColor: '#0f172a',
    borderColor: '#334155',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#f8fafc',
    fontSize: 14,
  },
  roleBadge: {
    backgroundColor: '#1e293b',
    color: '#a5b4fc',
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  emptyBox: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#334155',
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
  },
  emptyTitle: { color: '#f8fafc', fontSize: 15, fontWeight: '600' },
  emptySub: { color: '#94a3b8', fontSize: 12, marginTop: 4, textAlign: 'center' },
  errorBox: {
    margin: 16,
    marginBottom: 0,
    backgroundColor: 'rgba(244, 63, 94, 0.12)',
    borderColor: 'rgba(244, 63, 94, 0.4)',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  errorText: { color: '#fda4af', fontSize: 13, flex: 1 },
  retryText: { color: '#fff', fontWeight: '700', fontSize: 13, marginLeft: 12 },
  disabled: { opacity: 0.6 },
});
