import { readFile } from "node:fs/promises";

// Loads or removes the sample shops through the batch API, a few items at a time. Both can be run again.
//   pnpm samples load | remove [http://localhost:3000]     BATCH_SECRET is needed anywhere but in local development

const SIZE = 20;
const [action, site = "http://localhost:3000"] = process.argv.slice(2);
const data: Record<"shops" | "dishes" | "plans", { id: string }[]> = JSON.parse(await readFile(new URL("samples.json", import.meta.url), "utf8"));

async function send(method: string, path: string, body: unknown): Promise<string[]> {
  const response = await fetch(`${site}/api/v1/batch/${path}`, {
    method, body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.BATCH_SECRET ?? ""}` },
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  const { added, removed } = await response.json() as { added?: string[]; removed?: string[] };
  return added ?? removed ?? [];
}

if (action === "load") {
  for (const kind of ["shops", "dishes", "plans"] as const) {
    let added = 0;
    for (let i = 0; i < data[kind].length; i += SIZE) added += (await send("POST", kind, { [kind]: data[kind].slice(i, i + SIZE) })).length;
    console.log(`${kind}: ${added} added, ${data[kind].length - added} already there`);
  }
} else if (action === "remove") {
  const removed = await send("DELETE", "shops", { ids: data.shops.map((s) => s.id) });
  console.log(`shops: ${removed.length} removed, with their dishes, plans and orders`);
} else {
  throw new Error("Say load or remove");
}
