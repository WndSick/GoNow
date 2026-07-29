import { apiClient } from "../lib/apiClient";
import { User } from "../types";

export const authService = {
  login: (data: { email: string; password?: string; name?: string }) => {
    return apiClient.post<{ token: string; user: User }>("/auth/login", data);
  },
  signup: (data: { name: string; email: string; password?: string }) => {
    return apiClient.post<{ token: string; user: User }>("/auth/signup", data);
  },
  me: () => {
    return apiClient.get<{ user: User }>("/auth/me");
  }
};
