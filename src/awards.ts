import type { AwardsCard, NightStats, Player } from './types';

function topId(map: Record<string, number>, players: Player[]): string | null {
  let best: string | null = null;
  let score = -1;
  for (const player of players) {
    const value = map[player.id] ?? 0;
    if (value > score) {
      score = value;
      best = player.id;
    }
  }
  return score > 0 ? best : players[0]?.id ?? null;
}

function winner(players: Player[], id: string | null, title: string, detail: string) {
  const player = players.find((item) => item.id === id) ?? players[0];
  return {
    title,
    playerId: player?.id ?? null,
    name: player?.name ?? 'Nobody yet',
    avatar: player?.avatar ?? '🎲',
    detail,
  };
}

export function buildAwards(players: Player[], scores: Record<string, number>, night: NightStats): AwardsCard {
  const liarId = topId(night.fools, players);
  const detectiveId = topId(night.truths, players);
  const susId = topId(night.susVotes, players);
  const comedyMap: Record<string, number> = {};
  for (const player of players) {
    comedyMap[player.id] = (night.fools[player.id] ?? 0) + (night.hotWins[player.id] ?? 0) + (scores[player.id] ?? 0) / 100;
  }
  const comedyId = topId(comedyMap, players);
  const ranked = players
    .slice()
    .sort((a, b) => (scores[b.id] ?? 0) - (scores[a.id] ?? 0))
    .map((player) => ({
      id: player.id,
      name: player.name,
      avatar: player.avatar,
      score: scores[player.id] ?? 0,
    }));

  return {
    bestLiar: winner(players, liarId, 'Best Liar', `${night.fools[liarId ?? ''] ?? 0} people bought the bit`),
    sharpestDetective: winner(players, detectiveId, 'Sharpest Detective', `${night.truths[detectiveId ?? ''] ?? 0} truths spotted`),
    mostSus: winner(players, susId, 'Most Sus', `${night.susVotes[susId ?? ''] ?? 0} accusatory votes`),
    comedyMvp: winner(players, comedyId, 'Comedy MVP', 'Carried the night'),
    scores: ranked,
  };
}

export function recapText(awards: AwardsCard, code: string): string {
  const lines = [
    `RoomDrop Night Recap · ${code}`,
    `Best Liar: ${awards.bestLiar.avatar} ${awards.bestLiar.name}`,
    `Sharpest Detective: ${awards.sharpestDetective.avatar} ${awards.sharpestDetective.name}`,
    `Most Sus: ${awards.mostSus.avatar} ${awards.mostSus.name}`,
    `Comedy MVP: ${awards.comedyMvp.avatar} ${awards.comedyMvp.name}`,
    '',
    ...awards.scores.map((row, index) => `${index + 1}. ${row.avatar} ${row.name} — ${row.score}`),
  ];
  return lines.join('\n');
}
