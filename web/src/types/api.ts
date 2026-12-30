export interface UserDto {
  id: string;
  name: string;
  email: string;
  upiId?: string | null;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: UserDto;
}

export interface RegisterRequest {
  name: string;
  email: string;
  password: string;
  upiId?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface GroupDto {
  id: string;
  name: string;
  currency: string;
  memberCount: number;
  netBalance: number;
  createdAt: string;
}

export interface GroupMemberDto {
  id: string;
  name: string;
  email: string;
  upiId?: string | null;
  role: string;
}

export interface GroupDetailDto {
  id: string;
  name: string;
  currency: string;
  memberCount: number;
  createdAt: string;
  members: GroupMemberDto[];
}

export interface CreateGroupRequest {
  name: string;
  currency?: string;
}

export interface AddMemberRequest {
  email: string;
}

export interface CreateExpenseItemRequest {
  name: string;
  quantity?: number;
  unitPrice: number;
  totalPrice: number;
}

export interface CreateExpenseShareRequest {
  userId: string;
  shareAmount: number;
  expenseItemId?: string | null;
}

export interface CreateExpenseRequest {
  merchant: string;
  category?: string;
  expenseDate: string;
  paidByUserId: string;
  totalAmount: number;
  taxAmount?: number;
  tipAmount?: number;
  receiptUrl?: string;
  source?: string;
  items?: CreateExpenseItemRequest[];
  shares: CreateExpenseShareRequest[];
}

export interface ExpenseItemDto {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface ExpenseShareDto {
  id: string;
  userId: string;
  userName: string;
  expenseItemId?: string | null;
  shareAmount: number;
}

export interface ExpenseDto {
  id: string;
  groupId: string;
  paidByUserId: string;
  paidByUserName: string;
  merchant: string;
  category: string;
  totalAmount: number;
  taxAmount: number;
  tipAmount: number;
  expenseDate: string;
  receiptUrl?: string | null;
  source: string;
  createdAt: string;
  items: ExpenseItemDto[];
  shares: ExpenseShareDto[];
}

export interface BalanceDto {
  userId: string;
  userName: string;
  netBalance: number;
}

export interface SettlementSuggestionDto {
  fromUserId: string;
  fromUserName: string;
  fromUpiId?: string | null;
  toUserId: string;
  toUserName: string;
  toUpiId?: string | null;
  amount: number;
  upiDeepLink: string;
}

export interface GroupBalancesResponse {
  balances: BalanceDto[];
  suggestedSettlements: SettlementSuggestionDto[];
}

export interface CreateSettlementRequest {
  fromUserId: string;
  toUserId: string;
  amount: number;
  upiRef?: string;
}

export interface SettlementDto {
  id: string;
  groupId: string;
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  amount: number;
  upiRef?: string | null;
  status: string;
  createdAt: string;
}

export interface ParseExpenseTextRequest {
  prompt: string;
}

export interface ParseReceiptTextRequest {
  rawReceiptText: string;
}

export interface ParsedExpenseDraftDto {
  merchant: string;
  category: string;
  expenseDate: string;
  paidByUserId: string | null;
  splitType: string;
  currency: string;
  totalAmount: number;
  taxAmount: number;
  tipAmount: number;
  source: string;
  items: CreateExpenseItemRequest[];
  shares: CreateExpenseShareRequest[];
  warnings: string[];
  confidence: number;
}

export interface ApiErrorResponse {
  timestamp: string;
  status: number;
  error: string;
  message: string;
  path: string;
}
