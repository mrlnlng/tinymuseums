import type { PoolClient } from 'pg'

/** Holds the member's wallet row until the caller's transaction ends, and returns its balance. */
export async function lockWallet(client: PoolClient, memberId: string): Promise<number> {
  await client.query(`insert into wallets (member_id) values ($1) on conflict do nothing`, [memberId])
  const { rows } = await client.query<{ balance: number }>(
    `select balance from wallets where member_id = $1 for update`,
    [memberId],
  )
  return rows[0]?.balance ?? 0
}
