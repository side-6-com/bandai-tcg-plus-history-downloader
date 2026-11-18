/**
 * A brief summary of a finished download: record, win rate and finishes.
 *
 * This deliberately re-implements a small subset of the Go report
 * (side-6 `parser/bandaihistory`) so the extension can show something useful
 * without that tool. The rules mirror it exactly (which rounds count, how a
 * result is derived, what counts as a finish); a parity test compares this
 * output with the Go report on the fixtures. The Go report stays the full,
 * authoritative one.
 */

type Json = Record<string, unknown>;

export interface RecordCounts {
  wins: number;
  losses: number;
  draws: number;
  total: number;
  /** 0–100, two decimals, or null when nothing was counted. */
  winRate: number | null;
}

export interface HistorySummary {
  /** Events listed in the manifest. */
  eventsDownloaded: number;
  /** Events with at least one counted match; every other figure covers these. */
  eventsWithMatches: number;
  /** `YYYY-MM-DD` of the earliest and latest event with matches. */
  firstEventDate: string | null;
  lastEventDate: string | null;
  matches: RecordCounts;
  games: RecordCounts;
  finishes: {
    firstPlace: number;
    topQuarter: number;
    /** Events whose rank and field size are both known. */
    topQuarterOf: number;
    bestRank: number | null;
  };
  /**
   * The best finish with its field size: lowest rank, and among equal ranks the
   * largest known field (a win in a bigger event is the better result).
   */
  bestFinish: { rank: number; participants: number | null } | null;
  /** Rounds left out of the record: byes, team events, special or unclear results. */
  excludedRounds: number;
}

type Result = "win" | "loss" | "draw" | null;
type Exclusion = "team" | "bye" | "ambiguous" | "special";

interface Round {
  result: Result;
  exclusion: Exclusion | null;
  wins: number | null;
  losses: number | null;
  draws: number | null;
}

function obj(value: unknown): Json | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
}

function parse(files: ReadonlyMap<string, string>, path: string | undefined): Json | null {
  if (!path) return null;
  const text = files.get(path);
  if (text === undefined) return null;
  try {
    return obj(JSON.parse(text));
  } catch {
    return null;
  }
}

function nonNegative(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

function positive(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
}

function bool(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

/** `round_no` arrives as a string such as "3". */
function roundNumber(value: unknown): number | null {
  if (typeof value === "number") return positive(value);
  if (typeof value === "string" && /^[1-9]\d*$/.test(value)) return Number(value);
  return null;
}

function deriveResult(
  wins: number | null,
  losses: number | null,
  draws: number | null,
  isWin: boolean | null,
): Result {
  if (wins === null || losses === null || draws === null) {
    return isWin === true ? "win" : null;
  }
  let result: Result;
  if (wins > losses) result = "win";
  else if (wins < losses) result = "loss";
  else if (draws > 0) result = "draw";
  else return null; // equal games with no draw is not a recorded result
  if (isWin !== null) {
    if (isWin && result !== "win") return null;
    if (!isWin && result === "win") return null;
  }
  return result;
}

function normalizeRound(raw: Json, teamCount: number): { number: number; round: Round } | null {
  const number = roundNumber(raw.round_no);
  if (number === null) return null;
  const wins = nonNegative(raw.win_count);
  const losses = nonNegative(raw.lose_count);
  const draws = nonNegative(raw.draw_count);
  const result = deriveResult(wins, losses, draws, bool(raw.is_win));
  const opponents = Array.isArray(raw.opponent_users) ? raw.opponent_users.length : 0;
  const hidden = bool(raw.is_user_data_hidden) === true;
  let exclusion: Exclusion | null;
  if (teamCount > 1) exclusion = "team";
  else if (opponents === 0 && hidden) exclusion = "ambiguous";
  else if (opponents === 0) exclusion = "bye";
  else if (opponents > 1) exclusion = "ambiguous";
  else if (
    bool(raw.is_both_win) === true ||
    bool(raw.is_both_lose) === true ||
    bool(raw.is_win_ascendance) === true
  ) {
    exclusion = "special";
  } else if (result === null) exclusion = "ambiguous";
  else exclusion = null;
  return { number, round: { result, exclusion, wins, losses, draws } };
}

/** Rank is only attributable when the history names exactly one user. */
function historyRank(user: unknown): number | null {
  if (Array.isArray(user)) {
    return user.length === 1 ? positive(obj(user[0])?.rank) : null;
  }
  return positive(obj(user)?.rank);
}

function minKnownPositive(...values: unknown[]): number | null {
  const known = values.map(positive).filter((v): v is number => v !== null);
  return known.length === 0 ? null : Math.min(...known);
}

function percent(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  const value = Math.round((numerator / denominator) * 100 * 100) / 100;
  return Math.max(0, Math.min(100, value));
}

function counts(wins: number, losses: number, draws: number, total: number): RecordCounts {
  return { wins, losses, draws, total, winRate: percent(wins, total) };
}

/**
 * Summarizes a download. Only artifacts the manifest marks complete are read,
 * like the Go parser. Returns null when there is no readable manifest.
 */
export function summarizeHistory(files: ReadonlyMap<string, string>): HistorySummary | null {
  const manifest = parse(files, "manifest.json");
  const listed = manifest && Array.isArray(manifest.events) ? manifest.events : null;
  if (!listed) return null;

  let matchWins = 0,
    matchLosses = 0,
    matchDraws = 0;
  let gameWins = 0,
    gameLosses = 0,
    gameDraws = 0,
    games = 0;
  let firstPlace = 0,
    topQuarter = 0,
    topQuarterOf = 0;
  let bestRank: number | null = null;
  let bestFinish: { rank: number; participants: number | null } | null = null;
  let excluded = 0;
  let withMatches = 0;
  let first: string | null = null;
  let last: string | null = null;

  for (const raw of listed) {
    const entry = obj(raw);
    if (!entry) continue;
    const detail =
      entry.detailComplete === true ? obj(parse(files, entry.detailRaw as string)?.success) : null;
    const history =
      entry.historyComplete === true
        ? obj(parse(files, entry.historyRaw as string)?.success)
        : null;
    if (!history) continue;

    const detailEvent = obj(detail?.event);
    const historyEvent = obj(history.event);
    const teamCount = positive(detailEvent?.team_count) ?? positive(historyEvent?.team_count) ?? 0;
    const participants = minKnownPositive(
      detailEvent?.count_applicants,
      detailEvent?.max_join_count,
    );

    const seen = new Set<number>();
    const rounds: Round[] = [];
    for (const rawRound of Array.isArray(history.rounds) ? history.rounds : []) {
      const normalized = normalizeRound(obj(rawRound) ?? {}, teamCount);
      if (!normalized || seen.has(normalized.number)) continue;
      seen.add(normalized.number);
      rounds.push(normalized.round);
    }

    // Exclusions cover every parsed round; the record only the matched events.
    excluded += rounds.filter((r) => r.exclusion !== null).length;
    const counted = rounds.filter((r) => r.exclusion === null);
    const result = (kind: Result) => counted.filter((r) => r.result === kind).length;
    const wins = result("win"),
      losses = result("loss"),
      draws = result("draw");
    if (wins + losses + draws === 0) continue; // not a matched event

    withMatches++;
    matchWins += wins;
    matchLosses += losses;
    matchDraws += draws;
    for (const round of counted) {
      if (round.wins === null || round.losses === null || round.draws === null) continue;
      games += round.wins + round.losses + round.draws;
      gameWins += round.wins;
      gameLosses += round.losses;
      gameDraws += round.draws;
    }

    const rank = historyRank(history.user);
    if (rank !== null) {
      if (rank === 1) firstPlace++;
      if (bestRank === null || rank < bestRank) bestRank = rank;
      if (
        bestFinish === null ||
        rank < bestFinish.rank ||
        (rank === bestFinish.rank && (participants ?? 0) > (bestFinish.participants ?? 0))
      ) {
        bestFinish = { rank, participants };
      }
      if (participants !== null && participants > 1 && rank <= participants) {
        topQuarterOf++;
        if (rank * 4 <= participants) topQuarter++;
      }
    }

    const day =
      typeof detailEvent?.start_datetime === "string"
        ? (detailEvent.start_datetime.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null)
        : null;
    if (day) {
      if (first === null || day < first) first = day;
      if (last === null || day > last) last = day;
    }
  }

  return {
    eventsDownloaded: listed.length,
    eventsWithMatches: withMatches,
    firstEventDate: first,
    lastEventDate: last,
    matches: counts(matchWins, matchLosses, matchDraws, matchWins + matchLosses + matchDraws),
    games: counts(gameWins, gameLosses, gameDraws, games),
    finishes: { firstPlace, topQuarter, topQuarterOf, bestRank },
    bestFinish,
    excludedRounds: excluded,
  };
}

/** `5-1` or, when there are draws, `5-1-1` (the Go report's format). */
export function formatRecord(record: Pick<RecordCounts, "wins" | "losses" | "draws">): string {
  const base = `${record.wins}-${record.losses}`;
  return record.draws > 0 ? `${base}-${record.draws}` : base;
}
