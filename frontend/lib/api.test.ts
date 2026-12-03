import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiGetAllPages, apiRequest, AUTH_API, registerAccessTokenRefreshListener } from "@/lib/api";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Core API transport", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("rejects a request before network access when no access token is supplied", async () => {
    await expect(apiRequest("/api/v1/income", "")).rejects.toMatchObject({
      name: "ApiError",
      status: 401,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends bearer authorization and returns a successful JSON response", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: "income-1" }));

    await expect(apiRequest("/api/v1/income", "access-token")).resolves.toEqual({ id: "income-1" });

    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(options.credentials).toBe("include");
    expect(options.cache).toBe("no-store");
    expect(new Headers(options.headers).get("Authorization")).toBe("Bearer access-token");
    expect(new Headers(options.headers).get("Accept")).toBe("application/json");
  });

  it("obtains CSRF and attaches the backend-provided header for mutations", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ token: "csrf-value", headerName: "X-XSRF-TOKEN" }))
      .mockResolvedValueOnce(jsonResponse({ id: "income-2" }, 201));

    await apiRequest("/api/v1/income", "access-token", {
      method: "POST",
      body: JSON.stringify({ amount: 12.5 }),
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, options] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe("/api/v1/income");
    expect(new Headers(options.headers).get("X-XSRF-TOKEN")).toBe("csrf-value");
    expect(new Headers(options.headers).get("Content-Type")).toBe("application/json");
    expect(options.method).toBe("POST");
  });

  it("returns undefined for a successful 204 response", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ token: "csrf-value", headerName: "X-XSRF-TOKEN" }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(apiRequest("/api/v1/income/1", "access-token", { method: "DELETE" })).resolves.toBeUndefined();
  });

  it("converts Problem Detail responses into typed ApiError instances", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({
      title: "Invalid request",
      detail: "Amount must be positive.",
      status: 400,
    }, 400));

    await expect(apiRequest("/api/v1/income", "access-token")).rejects.toMatchObject({
      name: "ApiError",
      message: "Amount must be positive.",
      status: 400,
      title: "Invalid request",
    });
  });

  it("uses a safe fallback message when an error response has no JSON body", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 403 }));
    await expect(apiRequest("/api/v1/income", "access-token")).rejects.toThrow(/permission/i);
  });

  it("rejects CSRF responses that omit the token or header name", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ token: "", headerName: "" }));
    await expect(apiRequest(AUTH_API.logout, "access-token", { method: "POST" })).rejects.toThrow(/invalid CSRF/i);
  });

  it("rotates an expired access token, validates the user, and retries the original request once", async () => {
    const updatedSession = {
      accessToken: "rotated-access-token",
      tokenType: "Bearer",
      expiresInSeconds: 900,
      userId: "user-123",
      email: "customer@example.test",
    };
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ detail: "Expired" }, 401))
      .mockResolvedValueOnce(jsonResponse({ token: "csrf-value", headerName: "X-XSRF-TOKEN" }))
      .mockResolvedValueOnce(jsonResponse(updatedSession))
      .mockResolvedValueOnce(jsonResponse({ userId: "user-123" }))
      .mockResolvedValueOnce(jsonResponse({ content: [] }));

    const listener = vi.fn();
    const unregister = registerAccessTokenRefreshListener(listener);
    try {
      await expect(apiRequest("/api/v1/income", "expired-access-token")).resolves.toEqual({ content: [] });
      expect(fetchMock).toHaveBeenCalledTimes(5);
      const retryOptions = fetchMock.mock.calls[4][1] as RequestInit;
      expect(new Headers(retryOptions.headers).get("Authorization")).toBe("Bearer rotated-access-token");
      expect(listener).toHaveBeenCalledWith(updatedSession);
    } finally {
      unregister();
    }
  });

  it("does not attempt refresh for authentication endpoints", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ detail: "Invalid credentials" }, 401));
    await expect(apiRequest(AUTH_API.login, "access-token")).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("coalesces concurrent 401 responses into one refresh-token rotation", async () => {
    const session = {
      accessToken: "shared-rotated-token",
      tokenType: "Bearer",
      expiresInSeconds: 900,
      userId: "shared-user",
      email: "shared@example.test",
    };
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/csrf")) {
        return jsonResponse({ token: "csrf", headerName: "X-XSRF-TOKEN" });
      }
      if (url.endsWith("/api/v1/auth/refresh")) return jsonResponse(session);
      if (url.endsWith("/api/v1/auth/me")) return jsonResponse({ userId: "shared-user" });
      if (url.endsWith("/api/v1/income")) {
        const token = new Headers(init?.headers).get("Authorization");
        return token === "Bearer shared-rotated-token"
          ? jsonResponse({ ok: true })
          : jsonResponse({ detail: "Expired" }, 401);
      }
      return jsonResponse({}, 404);
    });

    const [first, second] = await Promise.all([
      apiRequest("/api/v1/income", "expired-token"),
      apiRequest("/api/v1/income", "expired-token"),
    ]);

    expect(first).toEqual({ ok: true });
    expect(second).toEqual({ ok: true });
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/api/v1/auth/refresh"))).toHaveLength(1);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/api/v1/auth/csrf"))).toHaveLength(1);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/api/v1/auth/me"))).toHaveLength(1);
  });
});

describe("apiGetAllPages", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("validates page size before making a request", async () => {
    await expect(apiGetAllPages("/api/v1/income", "token", 0)).rejects.toThrow(/between 1 and 500/i);
    await expect(apiGetAllPages("/api/v1/income", "token", 501)).rejects.toThrow(/between 1 and 500/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("loads pages sequentially and reconciles the final record count", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({
        content: [{ id: "a" }], totalElements: 2, totalPages: 2, number: 0,
        size: 1, first: true, last: false, numberOfElements: 1, empty: false,
      }))
      .mockResolvedValueOnce(jsonResponse({
        content: [{ id: "b" }], totalElements: 2, totalPages: 2, number: 1,
        size: 1, first: false, last: true, numberOfElements: 1, empty: false,
      }));

    await expect(apiGetAllPages("/api/v1/income?sort=date,desc", "token", 1))
      .resolves.toEqual([{ id: "a" }, { id: "b" }]);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain("page=0");
    expect(String(fetchMock.mock.calls[1][0])).toContain("page=1");
    expect(String(fetchMock.mock.calls[0][0])).toContain("sort=id%2Casc");
  });

  it("fails visibly when pagination metadata is inconsistent", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({
      content: [{ id: "a" }], totalElements: 2, totalPages: 1, number: 0,
      size: 10, first: true, last: true, numberOfElements: 1, empty: false,
    }));

    await expect(apiGetAllPages("/api/v1/income", "token")).rejects.toThrow(/changed while it was loading/i);
  });

  it("rejects implausibly large page counts instead of issuing unbounded requests", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({
      content: [], totalElements: 1, totalPages: 1001, number: 0,
      size: 100, first: true, last: false, numberOfElements: 0, empty: true,
    }));

    await expect(apiGetAllPages("/api/v1/income", "token")).rejects.toThrow(/too large to load all at once/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
