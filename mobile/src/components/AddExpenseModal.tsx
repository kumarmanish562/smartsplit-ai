import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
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
  visible: boolean;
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
  const totalCents = Math.round(total * 100);
  const baseCents = Math.floor(totalCents / participantIds.length);
  let remainderCents = totalCents - baseCents * participantIds.length;
  for (const id of participantIds) {
    const extra = remainderCents > 0 ? 1 : 0;
    if (remainderCents > 0) remainderCents -= 1;
    result[id] = ((baseCents + extra) / 100).toFixed(2);
  }
  return result;
}

export function AddExpenseModal({
  visible,
  groupId,
  currency,
  members,
  currentUserId,
  onClose,
  onCreated,
}: AddExpenseModalProps) {
  const [mode, setMode] = useState<EntryMode>('manual');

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

  const isShareSumValid =
    parsedTotal > 0 && computedShares.length > 0 && Math.abs(sharesSum - parsedTotal) < 0.005;
  const isPercentValid = splitType !== 'PERCENTAGE' || Math.abs(percentageSum - 100) < 0.05;

  const toggleMember = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const applyAiDraft = (draft: ParsedExpenseDraftDto) => {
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
      setSelectedIds(draft.shares.map((s) => s.userId));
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

  const handleParseAi = async () => {
    setAiError(null);
    if (aiInputType === 'text' && !aiPrompt.trim()) {
      setAiError('Enter a natural language expense description.');
      return;
    }
    if (aiInputType === 'receipt' && !aiReceiptText.trim()) {
      setAiError('Paste raw receipt text to parse.');
      return;
    }

    setParsingAi(true);
    try {
      const draft =
        aiInputType === 'text'
          ? await expensesApi.parseText(groupId, { prompt: aiPrompt.trim() })
          : await expensesApi.parseReceipt(groupId, { rawReceiptText: aiReceiptText.trim() });
      applyAiDraft(draft);
    } catch (err) {
      setAiError(getErrorMessage(err));
    } finally {
      setParsingAi(false);
    }
  };

  const handleSave = async () => {
    setSubmitError(null);
    if (!merchant.trim()) {
      setSubmitError('Merchant or title is required.');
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
        `Shares (${formatCurrency(sharesSum, currency)}) must equal total (${formatCurrency(parsedTotal, currency)}).`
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
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Add Expense</Text>
          <TouchableOpacity onPress={onClose}>
            <Text style={styles.closeText}>Close</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.modeRow}>
            <TouchableOpacity
              style={[styles.modeBtn, mode === 'manual' && styles.modeBtnActive]}
              onPress={() => {
                setMode('manual');
                setSubmitError(null);
              }}
            >
              <Text style={[styles.modeText, mode === 'manual' && styles.modeTextActive]}>
                Manual
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modeBtn, mode === 'ai' && styles.modeBtnActive]}
              onPress={() => {
                setMode('ai');
                setSubmitError(null);
              }}
            >
              <Text style={[styles.modeText, mode === 'ai' && styles.modeTextActive]}>
                ✨ AI Smart Add
              </Text>
            </TouchableOpacity>
          </View>

          {mode === 'ai' && (
            <View style={styles.aiBox}>
              <View style={styles.aiSubRow}>
                <TouchableOpacity
                  style={[styles.chip, aiInputType === 'text' && styles.chipActive]}
                  onPress={() => setAiInputType('text')}
                >
                  <Text style={styles.chipText}>Natural Language</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.chip, aiInputType === 'receipt' && styles.chipActive]}
                  onPress={() => setAiInputType('receipt')}
                >
                  <Text style={styles.chipText}>Receipt Text</Text>
                </TouchableOpacity>
              </View>

              <TextInput
                style={styles.textArea}
                multiline
                numberOfLines={aiInputType === 'text' ? 3 : 5}
                value={aiInputType === 'text' ? aiPrompt : aiReceiptText}
                onChangeText={aiInputType === 'text' ? setAiPrompt : setAiReceiptText}
                placeholder={
                  aiInputType === 'text'
                    ? 'e.g. Rahul paid 1200 for dinner split equally with Amit'
                    : 'Paste raw receipt text...'
                }
                placeholderTextColor="#64748b"
              />

              {aiError && (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{aiError}</Text>
                </View>
              )}

              <TouchableOpacity
                style={[styles.aiButton, parsingAi && styles.disabled]}
                onPress={() => void handleParseAi()}
                disabled={parsingAi}
              >
                {parsingAi ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.aiButtonText}>
                    {aiDraft ? 'Re-parse Draft' : 'Generate Draft'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          )}

          {mode === 'ai' && aiDraft && (
            <View style={styles.draftMeta}>
              <Text style={styles.draftMetaText}>
                Draft ({aiDraft.source}) · {Math.round(aiDraft.confidence * 100)}% confidence
              </Text>
              {aiDraft.warnings.length > 0 && (
                <View style={styles.warningBox}>
                  <Text style={styles.warningTitle}>
                    Review Warnings ({aiDraft.warnings.length})
                  </Text>
                  {aiDraft.warnings.map((w, idx) => (
                    <Text key={idx} style={styles.warningItem}>
                      • {w}
                    </Text>
                  ))}
                </View>
              )}
            </View>
          )}

          {showForm && (
            <View style={styles.form}>
              {submitError && (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{submitError}</Text>
                </View>
              )}

              <Text style={styles.label}>Merchant / Title</Text>
              <TextInput
                style={styles.input}
                value={merchant}
                onChangeText={setMerchant}
                placeholder="Dinner"
                placeholderTextColor="#64748b"
              />

              <Text style={styles.label}>Category</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
                {CATEGORIES.map((cat) => (
                  <TouchableOpacity
                    key={cat}
                    style={[styles.chip, category === cat && styles.chipActive]}
                    onPress={() => setCategory(cat)}
                  >
                    <Text style={styles.chipText}>{cat}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Text style={styles.label}>Paid By</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
                {members.map((m) => (
                  <TouchableOpacity
                    key={m.id}
                    style={[styles.chip, paidByUserId === m.id && styles.chipActive]}
                    onPress={() => setPaidByUserId(m.id)}
                  >
                    <Text style={styles.chipText}>{m.name}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <View style={styles.row3}>
                <View style={styles.col}>
                  <Text style={styles.label}>Total ({currency})</Text>
                  <TextInput
                    style={styles.input}
                    value={totalAmount}
                    onChangeText={setTotalAmount}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    placeholderTextColor="#64748b"
                  />
                </View>
                <View style={styles.col}>
                  <Text style={styles.label}>Tax</Text>
                  <TextInput
                    style={styles.input}
                    value={taxAmount}
                    onChangeText={setTaxAmount}
                    keyboardType="decimal-pad"
                  />
                </View>
                <View style={styles.col}>
                  <Text style={styles.label}>Tip</Text>
                  <TextInput
                    style={styles.input}
                    value={tipAmount}
                    onChangeText={setTipAmount}
                    keyboardType="decimal-pad"
                  />
                </View>
              </View>

              <Text style={styles.label}>Date (YYYY-MM-DD)</Text>
              <TextInput
                style={styles.input}
                value={expenseDate}
                onChangeText={setExpenseDate}
                placeholder="2026-12-31"
                placeholderTextColor="#64748b"
              />

              <Text style={styles.label}>Split Type</Text>
              <View style={styles.modeRow}>
                {(['EQUAL', 'EXACT', 'PERCENTAGE'] as const).map((t) => (
                  <TouchableOpacity
                    key={t}
                    style={[styles.modeBtn, splitType === t && styles.modeBtnActive]}
                    onPress={() => setSplitType(t)}
                  >
                    <Text style={[styles.modeText, splitType === t && styles.modeTextActive]}>
                      {t}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {members.map((m) => {
                const checked = selectedIds.includes(m.id);
                const computed = computedShares.find((s) => s.userId === m.id);
                return (
                  <View key={m.id} style={styles.shareRow}>
                    <TouchableOpacity
                      style={styles.memberToggle}
                      onPress={() => toggleMember(m.id)}
                    >
                      <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
                        {checked && <Text style={styles.checkmark}>✓</Text>}
                      </View>
                      <Text style={styles.memberName}>{m.name}</Text>
                    </TouchableOpacity>

                    {checked && splitType === 'EQUAL' && (
                      <Text style={styles.shareAmt}>
                        {formatCurrency(computed?.shareAmount ?? 0, currency)}
                      </Text>
                    )}

                    {checked && splitType === 'EXACT' && (
                      <TextInput
                        style={styles.shareInput}
                        value={exactInputs[m.id] ?? '0.00'}
                        onChangeText={(val) =>
                          setExactInputs((prev) => ({ ...prev, [m.id]: val }))
                        }
                        keyboardType="decimal-pad"
                      />
                    )}

                    {checked && splitType === 'PERCENTAGE' && (
                      <View style={styles.pctRow}>
                        <TextInput
                          style={styles.shareInput}
                          value={percentInputs[m.id] ?? '0'}
                          onChangeText={(val) =>
                            setPercentInputs((prev) => ({ ...prev, [m.id]: val }))
                          }
                          keyboardType="decimal-pad"
                        />
                        <Text style={styles.pctLabel}>%</Text>
                      </View>
                    )}
                  </View>
                );
              })}

              <Text style={[styles.sumText, isShareSumValid ? styles.sumOk : styles.sumBad]}>
                Shares: {formatCurrency(sharesSum, currency)} / {formatCurrency(parsedTotal, currency)}
                {splitType === 'PERCENTAGE' ? ` (${percentageSum.toFixed(1)}%)` : ''}
              </Text>

              <TouchableOpacity
                style={[styles.saveButton, submitting && styles.disabled]}
                onPress={() => void handleSave()}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.saveButtonText}>
                    {mode === 'ai' ? 'Confirm & Save Expense' : 'Save Expense'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020617' },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: { fontSize: 18, fontWeight: '700', color: '#f8fafc' },
  closeText: { color: '#818cf8', fontSize: 15, fontWeight: '600' },
  scroll: { padding: 16, paddingBottom: 40 },
  modeRow: {
    flexDirection: 'row',
    backgroundColor: '#0f172a',
    borderRadius: 10,
    padding: 4,
    marginBottom: 14,
    gap: 4,
  },
  modeBtn: { flex: 1, paddingVertical: 9, borderRadius: 8, alignItems: 'center' },
  modeBtnActive: { backgroundColor: '#4f46e5' },
  modeText: { color: '#94a3b8', fontSize: 12, fontWeight: '600' },
  modeTextActive: { color: '#fff' },
  aiBox: {
    backgroundColor: '#0f172a',
    borderColor: 'rgba(99, 102, 241, 0.35)',
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
  },
  aiSubRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#1e293b',
    marginRight: 8,
  },
  chipActive: { backgroundColor: '#4f46e5' },
  chipText: { color: '#f8fafc', fontSize: 12, fontWeight: '600' },
  chipScroll: { marginBottom: 12 },
  textArea: {
    backgroundColor: '#020617',
    borderColor: '#334155',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    color: '#f8fafc',
    fontSize: 14,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  aiButton: {
    backgroundColor: '#4f46e5',
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 10,
  },
  aiButtonText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  draftMeta: { marginBottom: 14 },
  draftMetaText: { color: '#a5b4fc', fontSize: 12, fontWeight: '600', marginBottom: 8 },
  warningBox: {
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderColor: 'rgba(245, 158, 11, 0.45)',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
  warningTitle: { color: '#fcd34d', fontWeight: '700', fontSize: 13, marginBottom: 4 },
  warningItem: { color: '#fde68a', fontSize: 12, marginTop: 2 },
  form: { gap: 4 },
  label: { color: '#cbd5e1', fontSize: 12, fontWeight: '600', marginBottom: 6 },
  input: {
    backgroundColor: '#0f172a',
    borderColor: '#334155',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#f8fafc',
    fontSize: 14,
    marginBottom: 12,
  },
  row3: { flexDirection: 'row', gap: 8 },
  col: { flex: 1 },
  shareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0f172a',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  memberToggle: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#64748b',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: '#4f46e5', borderColor: '#4f46e5' },
  checkmark: { color: '#fff', fontSize: 12, fontWeight: '700' },
  memberName: { color: '#f8fafc', fontSize: 14 },
  shareAmt: { color: '#cbd5e1', fontSize: 13, fontWeight: '600' },
  shareInput: {
    backgroundColor: '#020617',
    borderColor: '#334155',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    color: '#f8fafc',
    width: 86,
    textAlign: 'right',
    fontSize: 13,
  },
  pctRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  pctLabel: { color: '#94a3b8', fontSize: 13 },
  sumText: { fontSize: 13, fontWeight: '700', marginVertical: 10 },
  sumOk: { color: '#34d399' },
  sumBad: { color: '#fb7185' },
  saveButton: {
    backgroundColor: '#4f46e5',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 6,
  },
  saveButtonText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  errorBox: {
    backgroundColor: 'rgba(244, 63, 94, 0.12)',
    borderColor: 'rgba(244, 63, 94, 0.4)',
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  errorText: { color: '#fda4af', fontSize: 13 },
  disabled: { opacity: 0.6 },
});
