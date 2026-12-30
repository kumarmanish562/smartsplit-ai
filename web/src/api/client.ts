import type {
  AddMemberRequest,
  ApiErrorResponse,
  AuthResponse,
  CreateExpenseRequest,
  CreateGroupRequest,
  CreateSettlementRequest,
  ExpenseDto,
  GroupBalancesResponse,
  GroupDetailDto,
  GroupDto,
  GroupMemberDto,
  LoginRequest,
  ParsedExpenseDraftDto,
  ParseExpenseTextRequest,
  ParseReceiptTextRequest,
  RegisterRequest,
  SettlementDto,
  UserDto,
} from '../types/api';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) || 'http://localhost:8080';
const TOKEN_STORAGE_KEY = 'smartsplit_token';

export class ApiError extends Error {
  readonly status: number;
  readonly isNetworkError: boolean;

  constructor(message: string, status = 0, isNetworkError = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.isNetworkError = isNetworkError;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { skipAuthRedirect?: boolean } = {}
): Promise<T> {
  const { skipAuthRedirect, headers: customHeaders, ...fetchOptions } = options;
  const token = getStoredToken();

  const headers = new Headers(customHeaders);
  if (!headers.has('Content-Type') && fetchOptions.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...fetchOptions,
      headers,
    });
  } catch {
    throw new ApiError(
      'Unable to reach SmartSplit backend. Please verify the API server is running.',
      0,
      true
    );
  }

  if (response.status === 401 && !skipAuthRedirect) {
    setStoredToken(null);
    unauthorizedHandler?.();
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const errorBody = (await response.json()) as Partial<ApiErrorResponse>;
      if (errorBody.message) {
        message = errorBody.message;
      } else if (errorBody.error) {
        message = errorBody.error;
      }
    } catch {
      // Keep default message when response body is not JSON
    }
    throw new ApiError(message, response.status, false);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function getErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 502 || err.status === 503) {
      return `AI service unavailable (${err.status}): ${err.message}`;
    }
    return err.message;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return 'An unexpected error occurred.';
}

export const authApi = {
  login: (payload: LoginRequest) =>
    request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRedirect: true,
    }),

  register: (payload: RegisterRequest) =>
    request<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRedirect: true,
    }),

  me: () => request<UserDto>('/api/auth/me'),

  health: () =>
    request<{ status: string; service: string; timestamp: string }>('/api/health', {
      skipAuthRedirect: true,
    }),
};

export const groupsApi = {
  list: () => request<GroupDto[]>('/api/groups'),

  create: (payload: CreateGroupRequest) =>
    request<GroupDto>('/api/groups', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getDetail: (groupId: string) => request<GroupDetailDto>(`/api/groups/${groupId}`),

  addMember: (groupId: string, payload: AddMemberRequest) =>
    request<GroupMemberDto>(`/api/groups/${groupId}/members`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export const expensesApi = {
  list: (groupId: string) => request<ExpenseDto[]>(`/api/groups/${groupId}/expenses`),

  create: (groupId: string, payload: CreateExpenseRequest) =>
    request<ExpenseDto>(`/api/groups/${groupId}/expenses`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  remove: (groupId: string, expenseId: string) =>
    request<void>(`/api/groups/${groupId}/expenses/${expenseId}`, {
      method: 'DELETE',
    }),

  parseText: (groupId: string, payload: ParseExpenseTextRequest) =>
    request<ParsedExpenseDraftDto>(`/api/groups/${groupId}/expenses/ai/parse-text`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  parseReceipt: (groupId: string, payload: ParseReceiptTextRequest) =>
    request<ParsedExpenseDraftDto>(`/api/groups/${groupId}/expenses/ai/parse-receipt`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export const balancesApi = {
  getBalances: (groupId: string) =>
    request<GroupBalancesResponse>(`/api/groups/${groupId}/balances`),

  recordSettlement: (groupId: string, payload: CreateSettlementRequest) =>
    request<SettlementDto>(`/api/groups/${groupId}/settlements`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
