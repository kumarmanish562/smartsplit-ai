import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  FileText,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { expensesApi, getErrorMessage } from '../api/client';
import type {
  CreateExpenseItemRequest,
  CreateExpenseShareRequest,
  ExpenseDto,
  GroupMemberDto,
  ParsedExpenseDraftDto,
} from '../types/api';
import { formatCurrency, round2, todayIsoDate } from '../utils/format';

interface AddExpenseModalProps {
  groupId: string;
  currency: string;
  members: GroupMemberDto[];
  currentUserId: string;
  onClose: () => void;
  onCreated: (expense: ExpenseDto) => void;
}

type EntryMode = 'manual' | 'ai';
type SplitType = 'EQUAL' | 'EXACT' | 'PERCENTAGE';
type AiInputType = 'text' | 'receipt';

const CATEGORIES = ['FOOD', 'TRAVEL', 'STAY', 'GROCERIES', 'UTILITIES', 'GENERAL'];

function buildEqualShares(total: number, participantIds: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  if (participantIds.length === 0 || total <= 0) {
    for (const id of participantIds) result[id] = '0.00';
    return result;
  }
  const baseCents = Math.floor((Math.round(total * 100)) / participantIds.length);
  let remainderCents = Math.round(total * 100) - baseCents * participantIds.length;
  for (const id of participantIds) {
    const extra = remainderCents > 0 ? 1 : 0;
    if (remainderCents > 0) remainderCents -= 1;
    result[id] = ((baseCents + extra) / 100).toFixed(2);
  }
  return result;
}

export function AddExpenseModal({
  groupId,
  currency,
  members,
  currentUserId,
  onClose,
  onCreated,
}: AddExpenseModalProps) {
  const [mode, setMode] = useState<EntryMode>('manual');

  // Shared editable expense fields (used for Manual and AI Draft Confirmation)
  const [merchant, setMerchant] = useState('');
  const [category, setCategory] = useState('FOOD');
  const [expenseDate, setExpenseDate] = useState(todayIsoDate);
  const [paidByUserId, setPaidByUserId] = useState(
    members.some((m) => m.id === currentUserId) ? currentUserId : (members[0]?.id ?? '')
  );
  const [totalAmount, setTotalAmount] = useState('');
  const [taxAmount, setTaxAmount] = useState('0.00');
  const [tipAmount, setTipAmount] = useState('0.00');
  const [splitType, setSplitType] = useState<SplitType>('EQUAL');
  const [selectedIds, setSelectedIds] = useState<string[]>(() => members.map((m) => m.id));
  const [exactInputs, setExactInputs] = useState<Record<string, string>>(() =>
    Object.fromEntries(members.map((m) => [m.id, '0.00']))
  );
  const [percentInputs, setPercentInputs] = useState<Record<string, string>>(() => {
    const pct = members.length > 0 ? (100 / members.length).toFixed(2) : '0.00';
    return Object.fromEntries(members.map((m) => [m.id, pct]));
  });

  // AI Draft state
  const [aiInputType, setAiInputType] = useState<AiInputType>('text');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiReceiptText, setAiReceiptText] = useState('');
  const [parsingAi, setParsingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiDraft, setAiDraft] = useState<ParsedExpenseDraftDto | null>(null);
  const [draftItems, setDraftItems] = useState<CreateExpenseItemRequest[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const parsedTotal = round2(Number(totalAmount) || 0);

  const computedShares = useMemo<CreateExpenseShareRequest[]>(() => {
    if (splitType === 'EQUAL') {
      const equalMap = buildEqualShares(parsedTotal, selectedIds);
      return selectedIds.map((userId) => ({
        userId,
        shareAmount: round2(Number(equalMap[userId]) || 0),
      }));
    }
    if (splitType === 'EXACT') {
      return members
        .filter((m) => selectedIds.includes(m.id))
        .map((m) => ({
          userId: m.id,
          shareAmount: round2(Number(exactInputs[m.id]) || 0),
        }));
    }
    // PERCENTAGE
    const active = members.filter((m) => selectedIds.includes(m.id));
    let running = 0;
    return active.map((m, idx) => {
      if (idx === active.length - 1 && active.length > 0) {
        const pctSum = active.reduce((acc, item) => acc + (Number(percentInputs[item.id]) || 0), 0);
        if (Math.abs(pctSum - 100) < 0.05) {
          return { userId: m.id, shareAmount: round2(Math.max(0, parsedTotal - running)) };
        }
      }
      const share = round2((parsedTotal * (Number(percentInputs[m.id]) || 0)) / 100);
      running = round2(running + share);
      return { userId: m.id, shareAmount: share };
    });
  }, [splitType, parsedTotal, selectedIds, members, exactInputs, percentInputs]);

  const sharesSum = useMemo(
    () => round2(computedShares.reduce((sum, s) => sum + s.shareAmount, 0)),
    [computedShares]
  );

  const percentageSum = useMemo(
    () =>
      round2(
        members
          .filter((m) => selectedIds.includes(m.id))
          .reduce((sum, m) => sum + (Number(percentInputs[m.id]) || 0), 0)
      ),
    [members, selectedIds, percentInputs]
  );

  const isShareSumValid = parsedTotal > 0 && computedShares.length > 0 && Math.abs(sharesSum - parsedTotal) < 0.005;
  const isPercentValid = splitType !== 'PERCENTAGE' || Math.abs(percentageSum - 100) < 0.05;

  const toggleMember = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const applyAiDraftToForm = (draft: ParsedExpenseDraftDto) => {
    setAiDraft(draft);
    setMerchant(draft.merchant || '');
    setCategory(CATEGORIES.includes(draft.category) ? draft.category : 'GENERAL');
    setExpenseDate(draft.expenseDate || todayIsoDate());
    if (draft.paidByUserId && members.some((m) => m.id === draft.paidByUserId)) {
      setPaidByUserId(draft.paidByUserId);
    }
    setTotalAmount(draft.totalAmount > 0 ? draft.totalAmount.toFixed(2) : '');
    setTaxAmount((draft.taxAmount ?? 0).toFixed(2));
    setTipAmount((draft.tipAmount ?? 0).toFixed(2));
    setDraftItems(draft.items ?? []);

    if (draft.shares && draft.shares.length > 0) {
      setSplitType('EXACT');
      const ids = draft.shares.map((s) => s.userId);
      setSelectedIds(ids);
      const nextExact: Record<string, string> = Object.fromEntries(members.map((m) => [m.id, '0.00']));
      for (const s of draft.shares) {
        nextExact[s.userId] = Number(s.shareAmount).toFixed(2);
      }
      setExactInputs(nextExact);
    } else {
      setSplitType('EQUAL');
      setSelectedIds(members.map((m) => m.id));
    }
  };

  const handleGenerateAiDraft = async () => {
    setAiError(null);
    if (aiInputType === 'text' && !aiPrompt.trim()) {
      setAiError('Enter a description like "Rahul paid 1200 for dinner split equally with Amit".');
      return;
    }
    if (aiInputType === 'receipt' && !aiReceiptText.trim()) {
      setAiError('Paste raw receipt text before parsing.');
      return;
    }

    setParsingAi(true);
    try {
      const draft =
        aiInputType === 'text'
          ? await expensesApi.parseText(groupId, { prompt: aiPrompt.trim() })
          : await expensesApi.parseReceipt(groupId, { rawReceiptText: aiReceiptText.trim() });
      applyAiDraftToForm(draft);
    } catch (err) {
      setAiError(getErrorMessage(err));
    } finally {
      setParsingAi(false);
    }
  };

  const handleSubmitExpense = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!merchant.trim()) {
      setSubmitError('Merchant or expense title is required.');
      return;
    }
    if (!paidByUserId) {
      setSubmitError('Please select who paid.');
      return;
    }
    if (parsedTotal <= 0) {
      setSubmitError('Total amount must be greater than zero.');
      return;
    }
    if (!isPercentValid) {
      setSubmitError(`Percentages must add up to 100% (currently ${percentageSum.toFixed(2)}%).`);
      return;
    }
    if (!isShareSumValid) {
      setSubmitError(
        `Split shares (${formatCurrency(sharesSum, currency)}) must equal total amount (${formatCurrency(parsedTotal, currency)}).`
      );
      return;
    }

    setSubmitting(true);
    try {
      const created = await expensesApi.create(groupId, {
        merchant: merchant.trim(),
        category,
        expenseDate,
        paidByUserId,
        totalAmount: parsedTotal,
        taxAmount: round2(Number(taxAmount) || 0),
        tipAmount: round2(Number(tipAmount) || 0),
        source: mode === 'ai' && aiDraft ? aiDraft.source : 'MANUAL',
        items: mode === 'ai' && draftItems.length > 0 ? draftItems : undefined,
        shares: computedShares,
      });
      onCreated(created);
    } catch (err) {
      setSubmitError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const showForm = mode === 'manual' || aiDraft !== null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl my-8">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-lg font-bold text-white">Add Expense</h2>
            <p className="text-xs text-slate-400">
              Enter manually or let Spring AI draft from text or a receipt.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-950 p-1 border border-slate-800 mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('manual');
              setSubmitError(null);
            }}
            className={`rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'manual'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Manual Entry
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('ai');
              setSubmitError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'ai'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            AI Smart Add
          </button>
        </div>

        {/* AI Input Panel */}
        {mode === 'ai' && (
          <div className="mb-5 rounded-xl border border-indigo-500/20 bg-indigo-950/20 p-4">
            <div className="flex items-center gap-2 mb-3">
              <button
                type="button"
                onClick={() => setAiInputType('text')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  aiInputType === 'text'
                    ? 'bg-indigo-500/25 text-indigo-300 border border-indigo-500/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Wand2 className="h-3.5 w-3.5" />
                Natural Language
              </button>
              <button
                type="button"
                onClick={() => setAiInputType('receipt')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  aiInputType === 'receipt'
                    ? 'bg-indigo-500/25 text-indigo-300 border border-indigo-500/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                Receipt Text
              </button>
            </div>

            {aiInputType === 'text' ? (
              <textarea
                rows={3}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder='e.g. "Rahul paid 1200 for dinner split equally with Amit and Neha"'
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            ) : (
              <textarea
                rows={4}
                value={aiReceiptText}
                onChange={(e) => setAiReceiptText(e.target.value)}
                placeholder="Paste raw receipt text (merchant, line items, tax, tip, total)..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none font-mono"
              />
            )}

            {aiError && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{aiError}</span>
              </div>
            )}

            <div className="mt-3 flex items-center justify-between">
              <span className="text-[11px] text-slate-400">
                Nothing is saved until you review and confirm the draft below.
              </span>
              <button
                type="button"
                disabled={parsingAi}
                onClick={() => void handleGenerateAiDraft()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {parsingAi ? 'Parsing...' : aiDraft ? 'Re-parse Draft' : 'Generate Draft'}
              </button>
            </div>
          </div>
        )}

        {/* AI Draft Warnings Banner */}
        {mode === 'ai' && aiDraft && (
          <div className="mb-5 space-y-3">
            <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2 text-xs">
              <span className="text-slate-300 font-medium">
                AI Draft Ready ({aiDraft.source})
              </span>
              <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-indigo-300 font-semibold">
                {Math.round(aiDraft.confidence * 100)}% confidence
              </span>
            </div>

            {aiDraft.warnings.length > 0 && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-200">
                <div className="flex items-center gap-2 font-semibold text-amber-300 mb-1.5">
                  <AlertTriangle className="h-4 w-4" />
                  Review Warnings ({aiDraft.warnings.length})
                </div>
                <ul className="list-disc pl-5 space-y-1">
                  {aiDraft.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Editable Expense Form (Manual or AI Draft Confirmation) */}
        {showForm && (
          <form onSubmit={handleSubmitExpense} className="space-y-4">
            {submitError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Merchant / Title
                </label>
                <input
                  type="text"
                  value={merchant}
                  onChange={(e) => setMerchant(e.target.value)}
                  placeholder="Dinner at Spice Route"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Paid By</label>
                <select
                  value={paidByUserId}
                  onChange={(e) => setPaidByUserId(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Date</label>
                <input
                  type="date"
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Total ({currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={totalAmount}
                  onChange={(e) => setTotalAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Tax</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={taxAmount}
                  onChange={(e) => setTaxAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Tip</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={tipAmount}
                  onChange={(e) => setTipAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            {mode === 'ai' && draftItems.length > 0 && (
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-300">
                    Parsed Line Items ({draftItems.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setDraftItems([])}
                    className="text-[11px] text-slate-400 hover:text-rose-400 cursor-pointer"
                  >
                    Clear items
                  </button>
                </div>
                <div className="space-y-1.5 max-h-32 overflow-y-auto text-xs">
                  {draftItems.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between text-slate-300">
                      <span>
                        {item.name} × {item.quantity ?? 1}
                      </span>
                      <span className="font-medium">
                        {formatCurrency(item.totalPrice, currency)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Split Configuration */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <span className="text-xs font-semibold text-slate-200">Split Breakdown</span>
                <div className="flex items-center gap-1 rounded-lg bg-slate-900 p-0.5 border border-slate-800">
                  {(['EQUAL', 'EXACT', 'PERCENTAGE'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setSplitType(t)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        splitType === t
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 max-h-48 overflow-y-auto">
                {members.map((m) => {
                  const checked = selectedIds.includes(m.id);
                  const computed = computedShares.find((s) => s.userId === m.id);
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-800/80 bg-slate-900/50 px-3 py-2"
                    >
                      <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleMember(m.id)}
                          className="rounded border-slate-600 bg-slate-950 text-indigo-600"
                        />
                        <span>{m.name}</span>
                      </label>

                      {checked && splitType === 'EQUAL' && (
                        <span className="text-xs font-medium text-slate-300">
                          {formatCurrency(computed?.shareAmount ?? 0, currency)}
                        </span>
                      )}

                      {checked && splitType === 'EXACT' && (
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={exactInputs[m.id] ?? '0.00'}
                          onChange={(e) =>
                            setExactInputs((prev) => ({ ...prev, [m.id]: e.target.value }))
                          }
                          className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-right text-xs text-white focus:border-indigo-500 focus:outline-none"
                        />
                      )}

                      {checked && splitType === 'PERCENTAGE' && (
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            max="100"
                            value={percentInputs[m.id] ?? '0'}
                            onChange={(e) =>
                              setPercentInputs((prev) => ({ ...prev, [m.id]: e.target.value }))
                            }
                            className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-right text-xs text-white focus:border-indigo-500 focus:outline-none"
                          />
                          <span className="text-xs text-slate-400">%</span>
                          <span className="text-xs text-slate-400 w-20 text-right">
                            {formatCurrency(computed?.shareAmount ?? 0, currency)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mt-3 pt-2.5 border-t border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-400">
                  Shares Sum:{' '}
                  <strong className={isShareSumValid ? 'text-emerald-400' : 'text-rose-400'}>
                    {formatCurrency(sharesSum, currency)}
                  </strong>{' '}
                  / {formatCurrency(parsedTotal, currency)}
                </span>
                {splitType === 'PERCENTAGE' && (
                  <span className={isPercentValid ? 'text-emerald-400' : 'text-rose-400'}>
                    {percentageSum.toFixed(2)}% / 100%
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
              >
                <Check className="h-4 w-4" />
                {submitting
                  ? 'Saving...'
                  : mode === 'ai'
                    ? 'Confirm & Save Expense'
                    : 'Save Expense'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
