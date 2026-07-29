import { ApiResponse, ApiBackendError } from "../types";

// Adjust baseUrl over time if needed. Optionally use Vite/NextJS env vars.
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

class ApiError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.code = code;
  }
}

/**
 * Internal fetch wrapper that adds Authorization headers and standardizes errors.
 */
async function fetchWrapper<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  const url = `${API_BASE_URL}${endpoint}`;
  
  const headers = new Headers(options.headers || {});
  headers.set("Content-Type", "application/json");

  // Attach token
  const token = typeof window !== "undefined" ? localStorage.getItem("jwt_token") : null;
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const config: RequestInit = {
    ...options,
    headers,
  };

  try {
    const res = await fetch(url, config);

    // Global 401 handler
    if (res.status === 401) {
      if (typeof window !== "undefined") {
        localStorage.removeItem("jwt_token");
        // Optionally dispatch event to trigger UI logout
        window.dispatchEvent(new Event("unauthorized"));
      }
    }

    let parsed: any;
    try {
      parsed = await res.json();
    } catch (e) {
      if (!res.ok) {
        throw new ApiError(`HTTP Error ${res.status}`);
      }
      return { success: true, data: undefined as unknown as T };
    }

    // Backend returned a well-formed error
    if (parsed && typeof parsed.success === "boolean" && !parsed.success) {
      return {
        success: false,
        error: parsed.error || "Unknown error occurred",
        code: parsed.code,
      };
    }

    // HTTP Error without a standard backend payload
    if (!res.ok) {
      return {
        success: false,
        error: parsed?.error || parsed?.message || `HTTP Error ${res.status}`,
        code: parsed?.code,
      };
    }

    // Success response wrapper
    // Some endpoints may return `{ success: true, ...data }` and others may just return data
    // We try to normalize to `{ success: true, data }`
    if (parsed && typeof parsed.success === "boolean" && parsed.success) {
      const { success, ...restData } = parsed;
      // If there's exactly one key left (e.g. { success: true, activity: { ... } }), 
      // or multiple keys, just return restData. The service layer can refine this.
      return { success: true, data: restData as T };
    }

    // Fallback if backend doesn't provide { success: true }
    return { success: true, data: parsed as T };
  } catch (error: any) {
    return {
      success: false,
      error: error.message || "Network request failed",
      code: error.code || "NETWORK_ERROR",
    };
  }
}

export const apiClient = {
  get: <T>(endpoint: string, options?: Omit<RequestInit, "method">) =>
    fetchWrapper<T>(endpoint, { ...options, method: "GET" }),
    
  post: <T>(endpoint: string, body?: any, options?: Omit<RequestInit, "method" | "body">) =>
    fetchWrapper<T>(endpoint, {
      ...options,
      method: "POST",
      body: body ? JSON.stringify(body) : undefined,
    }),
    
  put: <T>(endpoint: string, body?: any, options?: Omit<RequestInit, "method" | "body">) =>
    fetchWrapper<T>(endpoint, {
      ...options,
      method: "PUT",
      body: body ? JSON.stringify(body) : undefined,
    }),
    
  delete: <T>(endpoint: string, body?: any, options?: Omit<RequestInit, "method" | "body">) =>
    fetchWrapper<T>(endpoint, {
      ...options,
      method: "DELETE",
      body: body ? JSON.stringify(body) : undefined,
    }),
};
