import { ApiClient } from "@/util/service/api/apiClient";

export interface WalletResponse {
  balance: number | string;
}

export interface WalletTopUpResponse {
  paymentId: number;
  paymentUrl: string;
  message?: string;
}

export interface WalletWithdrawResponse {
  id: number;
  amount: number | string;
  status: string;
  message?: string;
}

export function WalletAPI(client: ApiClient) {
  return {
    getWallet: () => client.get<WalletResponse>("/api/wallet"),

    topUp: (amount: number) =>
      client.post<WalletTopUpResponse>("/api/wallet/top-up", { amount }),

    withdraw: (data: { amount: number; iban: string }) =>
      client.post<WalletWithdrawResponse>("/api/wallet/withdraw", data),
  };
}
