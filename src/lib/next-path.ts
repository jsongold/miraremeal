import { isId } from "./ids";

/** A page of this app to return to, or null. The value comes from an address anyone can write, so it must not lead to another site */
export const pagePath = (value: unknown): string | null =>
  typeof value === "string" && value.length <= 1000 && /^\/(?![/\\])[^\u0000-\u001f]*$/.test(value) ? value : null;

/** The login that comes back to the page someone wanted */
export const loginPath = (next: string) => `/login?next=${encodeURIComponent(next)}`;
export const verifyPath = (next: string) => `/admin/verify?next=${encodeURIComponent(next)}`;

/** Where the login leads: to the order review, or back to the page */
export const afterLogin = ({ plan, next }: { plan?: unknown; next?: unknown }) => (isId(plan) ? `/checkout/${plan}` : (pagePath(next) ?? "/me"));
