// The pond room's fixture data, shared by the web reference shots (tools/pond-room-web-shots.mjs) and the
// Defold lab (scripts/pond-lab.mjs), so both players draw the same panels from the same answers.
const ODDS = { tiers: { common: 0.6, uncommon: 0.3, rare: 0.07, legendary: 0.03 }, payouts: { common: 1.4, uncommon: 2.8, rare: 12, legendary: 24 } }

function day() { return new Date().toISOString().slice(0, 10) }

export const FIX = {
  state: (over = {}) => ({ pearls: 230, bait: { worm: 0, shrimp: 3, berry: 0, cupcake: 1 }, streak: 3, chain: { level: 0, pot: 0 }, lucky: 2, pity: 42,
    wageredToday: 20, moon: 'other', ownsNet: false, odds: ODDS, ...over }),
  bounties: () => ({ day: day(), bounties: [
    { id: 'b-catch', text: 'Catch 5 fish', progress: 5, target: 5, reward: 15, done: true, claimed: false },
    { id: 'b-shell', text: 'Land 2 shellfish', progress: 1, target: 2, reward: 20, done: false, claimed: false },
    { id: 'b-pearls', text: 'Earn 60 pearls from catches', progress: 60, target: 60, reward: 25, done: true, claimed: true },
  ] }),
  claim(b, state) {
    const bounties = { ...b, bounties: b.bounties.map((x) => (x.id === 'b-catch' ? { ...x, claimed: true } : x)) }
    return { bounties, state: { ...state, pearls: state.pearls + 15 } }
  },
  leaderboard(board, period, member) {
    const v = (n) => (board === 'rarest' ? [0.0004, 0.002, 0.005, 0.0125, 0.025][n] : board === 'haul' ? [940, 610, 402, 230, 88][n] : [182, 141, 96, 77, 40][n])
    const names = ['Lotte', 'Bram', 'Juno', 'Pim', 'Ada']
    const fish = [['blobfish', 'golden', 41.2], ['crab', 'moonlit', 30.4], ['puffer', 'shiny', 28.9], ['star-snapper', 'normal', 22.1], ['crab', 'normal', 17]]
    const rows = names.map((name, i) => ({ rank: i + 1, name, value: v(i), species: board === 'haul' ? null : fish[i][0], variant: board === 'haul' ? null : fish[i][1],
      sizeCm: board === 'haul' ? null : fish[i][2] }))
    const me = member ? { rank: 4, name: 'Pim', value: v(3), species: rows[3].species, variant: rows[3].variant, sizeCm: rows[3].sizeCm, above: rows.slice(1, 3) } : null
    return { rows, me, week: '2026-W48', period }
  },
  dex: { entries: { 'star-snapper': { normal: { count: 12, bestCm: 30.1 }, shiny: { count: 1, bestCm: 21 } }, crab: { normal: { count: 4, bestCm: 19 } },
    puffer: { shiny: { count: 1, bestCm: 26 } } }, totals: { found: 4, possible: 20 } },
  special: { day: day(), species: 'crab', variant: 'golden', pearls: 30 },
  feed: (recent = false) => [
    { id: 'f-1', name: 'Lotte', species: 'blobfish', variant: 'golden', sizeCm: 41.2, trophy: true, at: new Date(Date.now() - (recent ? 60_000 : 3_600_000)).toISOString() },
    { id: 'f-2', name: 'Bram', species: 'crab', variant: 'normal', sizeCm: 17.5, trophy: false, at: new Date(Date.now() - 7_200_000).toISOString() },
  ],
  photos: [{ id: 'p-1', url: '/api/media/p-1', at: '2026-11-28T09:00:00.000Z' }],
}
