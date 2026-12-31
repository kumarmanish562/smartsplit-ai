import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { getErrorMessage, groupsApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { GroupDto } from '../types/api';
import { formatCurrency } from '../utils/format';

interface GroupsDashboardScreenProps {
  onSelectGroup: (groupId: string) => void;
}

export function GroupsDashboardScreen({ onSelectGroup }: GroupsDashboardScreenProps) {
  const { user, logout } = useAuth();
  const [groups, setGroups] = useState<GroupDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const fetchGroups = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const data = await groupsApi.list();
      setGroups(data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchGroups(false);
  }, [fetchGroups]);

  const handleCreateGroup = async () => {
    setCreateError(null);
    if (!groupName.trim()) {
      setCreateError('Group name is required.');
      return;
    }

    setCreating(true);
    try {
      const created = await groupsApi.create({
        name: groupName.trim(),
        currency: currency.trim().toUpperCase() || 'INR',
      });
      setGroups((prev) => [created, ...prev]);
      setGroupName('');
      setCurrency('INR');
      setShowCreate(false);
    } catch (err) {
      setCreateError(getErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>SmartSplit AI</Text>
          <Text style={styles.subtitle}>Hi, {user?.name ?? 'User'}</Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity style={styles.newButton} onPress={() => setShowCreate(true)}>
            <Text style={styles.newButtonText}>+ Group</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.logoutButton} onPress={() => void logout()}>
            <Text style={styles.logoutText}>Logout</Text>
          </TouchableOpacity>
        </View>
      </View>

      {error && (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => void fetchGroups(false)}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color="#6366f1" />
        </View>
      ) : (
        <FlatList
          data={groups}
          keyExtractor={(item) => item.id}
          contentContainerStyle={groups.length === 0 ? styles.emptyContainer : styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void fetchGroups(true)}
              tintColor="#6366f1"
            />
          }
          ListEmptyComponent={
            !error ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyTitle}>No groups yet</Text>
                <Text style={styles.emptySubtitle}>
                  Create a group to split bills and settle up with UPI.
                </Text>
              </View>
            ) : undefined
          }
          renderItem={({ item }) => {
            const isPos = item.netBalance > 0;
            const isNeg = item.netBalance < 0;
            return (
              <TouchableOpacity style={styles.card} onPress={() => onSelectGroup(item.id)}>
                <View style={styles.cardTop}>
                  <Text style={styles.groupName}>{item.name}</Text>
                  <Text style={styles.currencyBadge}>{item.currency}</Text>
                </View>
                <Text style={styles.memberCount}>
                  {item.memberCount} {item.memberCount === 1 ? 'member' : 'members'}
                </Text>
                <View style={styles.cardBottom}>
                  <Text
                    style={[
                      styles.balanceText,
                      isPos ? styles.posText : isNeg ? styles.negText : styles.neutralText,
                    ]}
                  >
                    {isPos
                      ? `Owed ${formatCurrency(item.netBalance, item.currency)}`
                      : isNeg
                        ? `You owe ${formatCurrency(Math.abs(item.netBalance), item.currency)}`
                        : 'Settled up'}
                  </Text>
                  <Text style={styles.openText}>Open →</Text>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}

      <Modal visible={showCreate} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Create Group</Text>

            {createError && (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{createError}</Text>
              </View>
            )}

            <Text style={styles.label}>Group Name</Text>
            <TextInput
              style={styles.input}
              value={groupName}
              onChangeText={setGroupName}
              placeholder="Goa Trip"
              placeholderTextColor="#64748b"
            />

            <Text style={styles.label}>Currency (3-letter code)</Text>
            <TextInput
              style={styles.input}
              value={currency}
              onChangeText={setCurrency}
              placeholder="INR"
              placeholderTextColor="#64748b"
              autoCapitalize="characters"
              maxLength={3}
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setShowCreate(false)}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveButton, creating && styles.disabled]}
                onPress={() => void handleCreateGroup()}
                disabled={creating}
              >
                <Text style={styles.saveText}>{creating ? 'Creating...' : 'Create'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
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
  title: { fontSize: 20, fontWeight: '700', color: '#f8fafc' },
  subtitle: { fontSize: 12, color: '#94a3b8', marginTop: 2 },
  headerActions: { flexDirection: 'row', gap: 8 },
  newButton: {
    backgroundColor: '#4f46e5',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  newButtonText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  logoutButton: {
    backgroundColor: '#0f172a',
    borderColor: '#334155',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  logoutText: { color: '#cbd5e1', fontSize: 13 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listContent: { padding: 16, gap: 12 },
  emptyContainer: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  emptyBox: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#334155',
    borderRadius: 14,
    padding: 28,
    alignItems: 'center',
  },
  emptyTitle: { color: '#f8fafc', fontSize: 16, fontWeight: '600' },
  emptySubtitle: { color: '#94a3b8', fontSize: 13, marginTop: 6, textAlign: 'center' },
  card: {
    backgroundColor: '#0f172a',
    borderColor: '#1e293b',
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  groupName: { fontSize: 17, fontWeight: '700', color: '#f8fafc' },
  currencyBadge: {
    backgroundColor: '#1e293b',
    color: '#cbd5e1',
    fontSize: 11,
    fontWeight: '600',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  memberCount: { color: '#94a3b8', fontSize: 12, marginTop: 4 },
  cardBottom: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#1e293b',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  balanceText: { fontSize: 14, fontWeight: '700' },
  posText: { color: '#34d399' },
  negText: { color: '#fb7185' },
  neutralText: { color: '#94a3b8' },
  openText: { color: '#818cf8', fontSize: 13, fontWeight: '600' },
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.85)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#0f172a',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1e293b',
    padding: 20,
  },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#f8fafc', marginBottom: 14 },
  label: { color: '#cbd5e1', fontSize: 12, fontWeight: '600', marginBottom: 6 },
  input: {
    backgroundColor: '#020617',
    borderColor: '#334155',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#f8fafc',
    fontSize: 14,
    marginBottom: 14,
  },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 6 },
  cancelButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  cancelText: { color: '#cbd5e1', fontWeight: '600' },
  saveButton: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#4f46e5',
  },
  saveText: { color: '#fff', fontWeight: '700' },
  disabled: { opacity: 0.6 },
});
