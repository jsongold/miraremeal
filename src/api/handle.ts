import "server-only";
import { isProgram, readSession } from "@/lib/auth";
import { isOperator } from "@/lib/operator";
import { getShopOf } from "@/lib/shop";
import { type Access, invalid, notFound, Refused, type Route } from "./route";
import { routes } from "./routes";

const ROOT = "/api/v1";
const MAX_BODY = 100_000;

const table = Object.entries(routes).map(([key, route]) => {
  const [method, path] = key.split(" ") as [string, string];
  return { method, parts: path.split("/"), route: route as Route };
});

/** The only way in. Answers any request to the API, from a browser, an app or a page of our own */
export async function handle(request: Request): Promise<Response> {
  try {
    const url = new URL(request.url);
    const parts = url.pathname.slice(ROOT.length).split("/");
    const found = table.find((t) => t.method === request.method && t.parts.length === parts.length
      && t.parts.every((part, i) => (part.startsWith(":") ? parts[i] !== "" : part === parts[i])));
    if (!found) throw notFound();
    if (request.method !== "GET") checkOrigin(request);
    const params = Object.fromEntries(found.parts.flatMap((part, i) => (part.startsWith(":") ? [[part.slice(1), decode(parts[i]!)]] : [])));
    const who = await authorize(request, found.route.access);
    const body = request.method === "GET" ? {} : await readBody(request, found.route.maxBody);
    // The types of who fit the access of the route, which the table cannot express
    return answer(200, (await found.route.run({ params, query: url.searchParams, body, ...who } as never)) ?? null);
  } catch (error) {
    if (error instanceof Refused) return answer(error.status, { error: { code: error.code, ...error.details } });
    console.error(error);
    return answer(500, { error: { code: "failed" } });
  }
}

const answer = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

function decode(text: string): string {
  try { return decodeURIComponent(text); } catch { throw invalid(); }
}

/** A browser sends its cookies along with a request from any site, and always says which site that is */
function checkOrigin({ headers }: Request): void {
  const origin = headers.get("origin");
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  if (origin !== null && (!URL.canParse(origin) || new URL(origin).host !== host)) throw new Refused(403, "origin");
}

async function authorize(request: Request, access: Access) {
  const nobody = { user: null, shop: null, passedSecondStep: false };
  if (access === "anyone") return nobody;
  if (access === "batch") {
    if (!isProgram(request.headers.get("authorization"))) throw new Refused(401, "key");
    return nobody;
  }
  const session = await readSession(request.headers.get("cookie") ?? "");
  if (access === "visitor") return { ...nobody, ...session };
  if (!session || (access !== "user" && !session.user.email)) throw new Refused(401, "login");
  if (access !== "shop" && access !== "operator") return { ...session, shop: null };
  const providerId = access === "shop" ? await getShopOf(session.user.id) : null;
  if (access === "shop" ? !providerId : !(await isOperator(session.user.id))) throw new Refused(403, access === "shop" ? "notShop" : "notOperator");
  if (!session.passedSecondStep) throw new Refused(403, "secondStep");
  return { ...session, shop: providerId && { userId: session.user.id, providerId } };
}

async function readBody(request: Request, max = MAX_BODY): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > max) throw invalid();
  if (text === "") return {};
  let body: unknown;
  try { body = JSON.parse(text); } catch { throw invalid(); }
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw invalid();
  return body as Record<string, unknown>;
}
