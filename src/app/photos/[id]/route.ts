import { db } from "@/lib/db";
import { isId } from "@/lib/ids";

/** A picture uploaded by a shop. An ID always has the same picture, so it can be kept forever */
export async function GET(_request: Request, { params }: RouteContext<"/photos/[id]">) {
  const { id } = await params;
  const [photo] = isId(id) ? await db()<{ type: string; bytes: Uint8Array<ArrayBuffer> }[]>`select type, bytes from photos where id = ${id}` : [];
  if (!photo) return new Response(null, { status: 404 });
  return new Response(photo.bytes, {
    headers: { "Content-Type": photo.type, "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
