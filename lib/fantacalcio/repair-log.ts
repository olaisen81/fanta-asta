import { AuctionSessionType, PlayerRole, RosterPlayer, Team } from '../supabase/types';
import { formatManagerNames } from './calculator';

export type RepairTransactionType = 'in' | 'out';

export interface RepairTransaction {
  id: string;
  rosterPlayerId: string;
  type: RepairTransactionType;
  teamId: string;
  teamName: string;
  managerNames: string;
  playerName: string;
  role: PlayerRole;
  serieATeam: string;
  price: number;
  refundAmount: number;
  creditsDelta: number; // -price per 'in', +refundAmount per 'out'
  timestamp: string;
  seasonId: string;
  wasBoughtInRepair?: boolean;
  isCurrentlyReleased?: boolean;
  originalSession?: AuctionSessionType;
}

export interface TeamRoleMovement {
  role: PlayerRole;
  in: RepairTransaction[];
  out: RepairTransaction[];
}

export interface TeamRepairSummary {
  team: Team;
  acquired: RepairTransaction[];
  released: RepairTransaction[];
  transactions: RepairTransaction[];
  totalSpent: number;
  totalRefunded: number;
  netCreditsDelta: number; // totalRefunded - totalSpent
  bonusCredits: number;
  roleMovements: TeamRoleMovement[];
}

const ROLES: PlayerRole[] = ['P', 'D', 'C', 'A'];

function resolveTeamInfo(teamId: string, teamsMap: Map<string, Team>) {
  const team = teamsMap.get(teamId);
  if (team) {
    return {
      teamName: team.name,
      managerNames: formatManagerNames(team) || team.manager_name || '',
    };
  }
  const fallbackName =
    teamId.replace(/^team-[^_]+_?/, '').replace(/_/g, ' ').trim() || 'Squadra';
  return {
    teamName: fallbackName,
    managerNames: '',
  };
}

function getSafeTimestampMs(iso?: string | null): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

/**
 * Estrae il log cronologico completo delle transazioni del Mercato di Gennaio (Riparazione)
 * a partire dai record della rosa della stagione selezionata:
 * - type 'in': calciatore acquistato in sessione 'repair'
 * - type 'out': calciatore svincolato / ceduto (is_released === true)
 */
export function buildRepairTransactions(
  seasonRoster: RosterPlayer[],
  teams: Team[],
  fallbackSeasonId: string = '2026-2027'
): RepairTransaction[] {
  const teamsMap = new Map<string, Team>();
  for (const t of teams) {
    teamsMap.set(t.id, t);
  }

  const transactions: RepairTransaction[] = [];

  for (const r of seasonRoster) {
    const { teamName, managerNames } = resolveTeamInfo(r.team_id, teamsMap);
    const seasonId = r.season_id || fallbackSeasonId;

    if (r.session === 'repair') {
      transactions.push({
        id: `${r.id}-in`,
        rosterPlayerId: r.id,
        type: 'in',
        teamId: r.team_id,
        teamName,
        managerNames,
        playerName: r.player_name,
        role: r.role,
        serieATeam: r.serie_a_team,
        price: r.price,
        refundAmount: 0,
        creditsDelta: -r.price,
        timestamp: r.purchased_at,
        seasonId,
        isCurrentlyReleased: Boolean(r.is_released),
        originalSession: r.session,
      });
    }

    if (r.is_released) {
      const refund = r.refund_amount || 0;
      transactions.push({
        id: `${r.id}-out`,
        rosterPlayerId: r.id,
        type: 'out',
        teamId: r.team_id,
        teamName,
        managerNames,
        playerName: r.player_name,
        role: r.role,
        serieATeam: r.serie_a_team,
        price: r.price,
        refundAmount: refund,
        creditsDelta: refund,
        timestamp: r.released_at || r.purchased_at,
        seasonId,
        wasBoughtInRepair: r.session === 'repair',
        originalSession: r.session,
      });
    }
  }

  // Ordina dal movimento più recente al più vecchio
  transactions.sort((a, b) => {
    const diff = getSafeTimestampMs(b.timestamp) - getSafeTimestampMs(a.timestamp);
    if (diff !== 0) return diff;
    // A parità di timestamp, mostra prima gli acquisti ('in') e poi gli svincoli ('out')
    if (a.type !== b.type) return a.type === 'in' ? -1 : 1;
    return a.playerName.localeCompare(b.playerName);
  });

  return transactions;
}

/**
 * Aggrega i movimenti del Mercato di Gennaio per singola squadra,
 * separando chiaramente calciatori ceduti/svincolati (OUT) e acquistati (IN)
 * con saldo crediti e dettaglio per ruolo.
 */
export function buildTeamRepairSummaries(
  seasonRoster: RosterPlayer[],
  teams: Team[],
  fallbackSeasonId: string = '2026-2027'
): TeamRepairSummary[] {
  const transactions = buildRepairTransactions(seasonRoster, teams, fallbackSeasonId);
  const byTeam = new Map<string, RepairTransaction[]>();

  for (const tx of transactions) {
    const list = byTeam.get(tx.teamId) || [];
    list.push(tx);
    byTeam.set(tx.teamId, list);
  }

  return teams.map((team) => {
    const teamTx = byTeam.get(team.id) || [];
    const acquired = teamTx.filter((t) => t.type === 'in');
    const released = teamTx.filter((t) => t.type === 'out');

    const totalSpent = acquired.reduce((sum, t) => sum + t.price, 0);
    const totalRefunded = released.reduce((sum, t) => sum + t.refundAmount, 0);
    const netCreditsDelta = totalRefunded - totalSpent;

    const roleMovements: TeamRoleMovement[] = ROLES.map((role) => ({
      role,
      in: acquired.filter((t) => t.role === role),
      out: released.filter((t) => t.role === role),
    }));

    return {
      team,
      acquired,
      released,
      transactions: teamTx,
      totalSpent,
      totalRefunded,
      netCreditsDelta,
      bonusCredits: team.bonus_credits || 0,
      roleMovements,
    };
  });
}

/**
 * Formatta un timestamp ISO in formato leggibile italiano (es. "14 dic, 20:15")
 */
export function formatRepairDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('it-IT', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString('it-IT');
  }
}

/**
 * Esporta il log delle transazioni del Mercato di Gennaio in formato CSV
 */
export function exportRepairLogCSV(
  transactions: RepairTransaction[],
  seasonId: string
): void {
  const rows: string[][] = [
    [
      'Data/Ora',
      'Stagione',
      'Squadra',
      'Fantallenatore',
      'Movimento',
      'Ruolo',
      'Calciatore',
      'Club Serie A',
      'Prezzo FM',
      'Rimborso FM',
      'Impatto Budget FM',
    ],
  ];

  for (const tx of transactions) {
    rows.push([
      `"${formatRepairDateTime(tx.timestamp)}"`,
      seasonId,
      `"${tx.teamName}"`,
      `"${tx.managerNames}"`,
      tx.type === 'in' ? 'Acquisto Gennaio (IN)' : 'Svincolo / Cessione (OUT)',
      tx.role,
      `"${tx.playerName}"`,
      `"${tx.serieATeam}"`,
      String(tx.price),
      String(tx.refundAmount),
      tx.creditsDelta >= 0 ? `+${tx.creditsDelta}` : String(tx.creditsDelta),
    ]);
  }

  const csvContent =
    'data:text/csv;charset=utf-8,' + rows.map((row) => row.join(',')).join('\n');
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `Log_Mercato_Gennaio_${seasonId}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
