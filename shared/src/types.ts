export interface UserDto {
  id: string;
  name: string;
  email: string;
  upiId?: string;
  createdAt: string;
}

export interface GroupDto {
  id: string;
  name: string;
  currency: string;
  memberCount: number;
  createdAt: string;
}

export interface LineItemDto {
  id?: string;
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  assignedUserIds: string[];
}

export interface ExpenseDto {
  id: string;
  groupId: string;
  paidByUserId: string;
  merchant: string;
  category: string;
  totalAmount: number;
  taxAmount: number;
  tipAmount: number;
  expenseDate: string;
  source: string;
  items: LineItemDto[];
}

export interface BalanceDto {
  userId: string;
  userName: string;
  netBalance: number;
}

export interface SettlementDto {
  id?: string;
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  amount: number;
  upiDeepLink?: string;
  status: string;
}

export interface HealthResponse {
  status: string;
  service: string;
  timestamp: string;
}
