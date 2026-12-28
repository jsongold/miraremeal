import "server-only";
import type { Address } from "./address-fields";
import { db } from "./db";

export async function getAddress(userId: string): Promise<Address | null> {
  const [row] = await db()<Address[]>`
    select name, postal_code, address, building, phone from delivery_addresses where user_id = ${userId}`;
  return row ? { ...row } : null;
}

/** Only members can save an address */
export async function saveAddress(userId: string, address: Address): Promise<boolean> {
  const { name, postalCode, address: line, building, phone } = address;
  const rows = await db()`
    insert into delivery_addresses (user_id, name, postal_code, address, building, phone)
    select id, ${name}, ${postalCode}, ${line}, ${building}, ${phone} from profiles
    where id = ${userId} and email is not null
    on conflict (user_id) do update set name = excluded.name, postal_code = excluded.postal_code,
      address = excluded.address, building = excluded.building, phone = excluded.phone, updated_at = now()
    returning user_id`;
  return rows.length > 0;
}
