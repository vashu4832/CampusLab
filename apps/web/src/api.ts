export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
let renewing: Promise<Response> | undefined;
function request(path: string, method: string, data?: unknown) {
  return fetch("/api" + path, {
    method,
    credentials: "same-origin",
    headers: {
      "X-CampusLab": "1",
      ...(data ? { "Content-Type": "application/json" } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
  });
}
export async function api<T>(
  path: string,
  method = "GET",
  data?: unknown,
): Promise<T> {
  let response = await request(path, method, data);
  if (response.status === 401 && !path.startsWith("/auth/")) {
    renewing ??= request("/auth/refresh", "POST").finally(() => {
      renewing = undefined;
    });
    if ((await renewing).ok) response = await request(path, method, data);
    else window.dispatchEvent(new Event("session-ended"));
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ApiError(response.status, body.error ?? "Request failed");
  }
  return response.status === 204 ? (undefined as T) : response.json();
}
export type Unit = {
  id: string;
  kind: string;
  name: string;
  code: string;
  parentId: string | null;
};
export type Member = {
  id: string;
  roleName: string;
  active: boolean;
  account: { name: string; email: string };
};
export type Membership = {
  institution: { id: string; name: string };
  roleName: string;
  role: { permissions: { permission: string }[] };
};
export type Profile = {
  name: string;
  email: string;
  memberships: Membership[];
};
