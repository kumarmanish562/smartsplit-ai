import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Plus,
  Receipt,
  Scale,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { balancesApi, expensesApi, getErrorMessage, groupsApi } from '../api/client';
import { AddExpenseModal } from '../components/AddExpenseModal';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import type {
  ExpenseDto,
  GroupBalancesResponse,
  GroupDetailDto,
  SettlementSuggestionDto,
} from '../types/api';
import { formatCurrency } from '../utils/format';

type TabKey = 'expenses' | 'balances' | 'members';

export function GroupDetailPage() {
  const { groupId = '' } = useParams();
  const { user } = useAuth();

  const [tab, setTab] = useState<TabKey>('expenses');
  const [group, setGroup] = useState<GroupDetailDto | null>(null);
  const [expenses, setExpenses] = useState<ExpenseDto[]>([]);
  const [balances, setBalances] = useState<GroupBalancesResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const [showAddExpense, setShowAddExpense] = useState(false);
  const [settlingKey, setSettlingKey] = useState<string | null>(null);

  const [memberEmail, setMemberEmail] = useState('');
  const [addingMember, setAddingMember] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);

  const loadGroupData = useCallback(async () => {
    if (!groupId) return;
    setLoading(true);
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
    }
  }, [groupId]);

  useEffect(() => {
    void loadGroupData();
  }, [loadGroupData]);

  const isOwner = Boolean(
    group?.members.some((m) => m.id === user?.id && m.role === 'OWNER')
  );

  const handleDeleteExpense = async (expenseId: string) => {
    setActionMessage(null);
    try {
      await expensesApi.remove(groupId, expenseId);
      setExpenses((prev) => prev.filter((e) => e.id !== expenseId));
      const updatedBalances = await balancesApi.getBalances(groupId);
      setBalances(updatedBalances);
      setActionMessage('Expense deleted.');
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleMarkSettled = async (suggestion: SettlementSuggestionDto) => {
    const key = `${suggestion.fromUserId}-${suggestion.toUserId}`;
    setSettlingKey(key);
    setActionMessage(null);
    setError(null);
    try {
      await balancesApi.recordSettlement(groupId, {
        fromUserId: suggestion.fromUserId,
        toUserId: suggestion.toUserId,
        amount: suggestion.amount,
      });
      const updatedBalances = await balancesApi.getBalances(groupId);
      setBalances(updatedBalances);
      setActionMessage(
        `Recorded settlement: ${suggestion.fromUserName} paid ${suggestion.toUserName} ${formatCurrency(
          suggestion.amount,
          group?.currency
        )}.`
      );
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSettlingKey(null);
    }
  };

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault();
    setMemberError(null);
    if (!memberEmail.trim()) {
      setMemberError('Enter a user email address.');
      return;
    }

    setAddingMember(true);
    try {
      const added = await groupsApi.addMember(groupId, { email: memberEmail.trim() });
      setGroup((prev) =>
        prev
          ? {
              ...prev,
              memberCount: prev.memberCount + 1,
              members: [...prev.members, added],
            }
          : prev
      );
      setMemberEmail('');
      const updatedBalances = await balancesApi.getBalances(groupId);
      setBalances(updatedBalances);
    } catch (err) {
      setMemberError(getErrorMessage(err));
    } finally {
      setAddingMember(false);
    }
  };

  return (
    <Layout>
      <div className="mb-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white mb-3"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Groups
        </Link>

        {group && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-2xl font-bold text-white">{group.name}</h1>
                <span className="rounded-lg bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-300">
                  {group.currency}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                {group.memberCount} {group.memberCount === 1 ? 'member' : 'members'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowAddExpense(true)}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add Expense
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadGroupData()}
            className="underline font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {actionMessage && (
        <div className="mb-5 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{actionMessage}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-2xl border border-slate-800 bg-slate-900/60 animate-pulse" />
          ))}
        </div>
      ) : group ? (
        <>
          {/* Tabs */}
          <div className="flex items-center gap-2 border-b border-slate-800 mb-6 overflow-x-auto">
            <button
              type="button"
              onClick={() => setTab('expenses')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'expenses'
                  ? 'border-indigo-500 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Receipt className="h-4 w-4" />
              Expenses ({expenses.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('balances')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'balances'
                  ? 'border-indigo-500 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Scale className="h-4 w-4" />
              Balances &amp; Settle Up
            </button>
            <button
              type="button"
              onClick={() => setTab('members')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'members'
                  ? 'border-indigo-500 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Users className="h-4 w-4" />
              Members ({group.members.length})
            </button>
          </div>

          {/* Expenses Tab */}
          {tab === 'expenses' && (
            <div className="space-y-4">
              {expenses.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-10 text-center">
                  <Receipt className="h-9 w-9 text-slate-500 mx-auto mb-3" />
                  <h2 className="text-sm font-semibold text-white">No expenses recorded yet</h2>
                  <p className="text-xs text-slate-400 mt-1 mb-4">
                    Add an expense manually or parse a receipt/message with AI.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowAddExpense(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    Add Expense
                  </button>
                </div>
              ) : (
                expenses.map((exp) => {
                  const canDelete = isOwner || exp.paidByUserId === user?.id;
                  return (
                    <div
                      key={exp.id}
                      className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-semibold text-white">{exp.merchant}</h3>
                            <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                              {exp.category}
                            </span>
                            {exp.source.startsWith('AI') && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-indigo-500/15 px-2 py-0.5 text-[11px] font-medium text-indigo-300">
                                <Sparkles className="h-3 w-3" />
                                {exp.source}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-400 mt-1">
                            Paid by <span className="text-slate-200 font-medium">{exp.paidByUserName}</span> ·{' '}
                            {exp.expenseDate}
                          </p>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-lg font-bold text-white">
                            {formatCurrency(exp.totalAmount, group.currency)}
                          </span>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteExpense(exp.id)}
                              title="Delete expense"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {exp.shares.length > 0 && (
                        <div className="mt-4 pt-3 border-t border-slate-800/80 flex flex-wrap gap-2">
                          {exp.shares.map((share) => (
                            <span
                              key={share.id}
                              className="rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1 text-xs text-slate-300"
                            >
                              {share.userName}:{' '}
                              <span className="font-semibold text-white">
                                {formatCurrency(share.shareAmount, group.currency)}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Balances & Settle Up Tab */}
          {tab === 'balances' && balances && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                <h2 className="text-base font-semibold text-white mb-4">Net Balances</h2>
                <div className="space-y-3">
                  {balances.balances.map((b) => {
                    const isPos = b.netBalance > 0;
                    const isNeg = b.netBalance < 0;
                    return (
                      <div
                        key={b.userId}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3"
                      >
                        <span className="text-sm font-medium text-slate-200">{b.userName}</span>
                        <span
                          className={`text-sm font-semibold ${
                            isPos
                              ? 'text-emerald-400'
                              : isNeg
                                ? 'text-rose-400'
                                : 'text-slate-400'
                          }`}
                        >
                          {isPos
                            ? `Gets back ${formatCurrency(b.netBalance, group.currency)}`
                            : isNeg
                              ? `Owes ${formatCurrency(Math.abs(b.netBalance), group.currency)}`
                              : 'Settled'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                <h2 className="text-base font-semibold text-white mb-1">
                  Suggested Settlements
                </h2>
                <p className="text-xs text-slate-400 mb-4">
                  Minimum-cash-flow plan to settle all group debts.
                </p>

                {balances.suggestedSettlements.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/40 p-8 text-center">
                    <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto mb-2" />
                    <p className="text-sm font-medium text-white">All settled up!</p>
                    <p className="text-xs text-slate-400 mt-1">
                      No pending payments in this group.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {balances.suggestedSettlements.map((s) => {
                      const key = `${s.fromUserId}-${s.toUserId}`;
                      return (
                        <div
                          key={key}
                          className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div>
                            <div className="flex items-center gap-2 text-sm font-medium text-white">
                              <span>{s.fromUserName}</span>
                              <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
                              <span>{s.toUserName}</span>
                            </div>
                            <p className="text-base font-bold text-emerald-400 mt-0.5">
                              {formatCurrency(s.amount, group.currency)}
                            </p>
                            {s.upiDeepLink && (
                              <a
                                href={s.upiDeepLink}
                                className="inline-block mt-1 text-[11px] text-indigo-400 hover:underline"
                              >
                                Pay via UPI ({s.toUpiId})
                              </a>
                            )}
                          </div>

                          <button
                            type="button"
                            disabled={settlingKey === key}
                            onClick={() => void handleMarkSettled(s)}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {settlingKey === key ? 'Recording...' : 'Mark Settled'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Members Tab */}
          {tab === 'members' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                <h2 className="text-base font-semibold text-white mb-4">Group Members</h2>
                <div className="space-y-2.5">
                  {group.members.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3"
                    >
                      <div>
                        <p className="text-sm font-medium text-white">{m.name}</p>
                        <p className="text-xs text-slate-400">
                          {m.email}
                          {m.upiId ? ` · UPI: ${m.upiId}` : ''}
                        </p>
                      </div>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          m.role === 'OWNER'
                            ? 'bg-indigo-500/20 text-indigo-300'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {m.role}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 h-fit">
                <h2 className="text-base font-semibold text-white mb-1">Add Member</h2>
                <p className="text-xs text-slate-400 mb-4">
                  Invite an existing SmartSplit user by their registered email.
                </p>

                {memberError && (
                  <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
                    <span>{memberError}</span>
                  </div>
                )}

                <form onSubmit={handleAddMember} className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="email"
                    value={memberEmail}
                    onChange={(e) => setMemberEmail(e.target.value)}
                    placeholder="friend@example.com"
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={addingMember}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
                  >
                    <UserPlus className="h-4 w-4" />
                    {addingMember ? 'Adding...' : 'Add'}
                  </button>
                </form>
              </div>
            </div>
          )}
        </>
      ) : null}

      {showAddExpense && group && (
        <AddExpenseModal
          groupId={group.id}
          currency={group.currency}
          members={group.members}
          currentUserId={user?.id ?? ''}
          onClose={() => setShowAddExpense(false)}
          onCreated={async (created) => {
            setExpenses((prev) => [created, ...prev]);
            setShowAddExpense(false);
            setActionMessage(`Added "${created.merchant}".`);
            try {
              const updatedBalances = await balancesApi.getBalances(groupId);
              setBalances(updatedBalances);
            } catch {
              // Ignore secondary refresh error
            }
          }}
        />
      )}
    </Layout>
  );
}
