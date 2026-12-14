'use client';
 
import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuction } from '../../context/auction-context';
import { PlayerRole, RosterPlayer } from '../../lib/supabase/types';
import { getRoleBadgeStyles, formatCredits, formatManagerNames } from '../../lib/fantacalcio/calculator';
import {
  Users,
  Download,
  Search,
  Shield,
  Filter,
  Plus,
  Edit3,
  Trash2,
  RotateCcw,
  Snowflake,
  UserMinus,
  ArrowUpRight,
  ArrowDownLeft,
} from 'lucide-react';
import { EditRosterPlayerModal } from '../../components/auction/edit-roster-player-modal';
import { AddRosterPlayerModal } from '../../components/auction/add-roster-player-modal';
import { DeleteRosterPlayerModal } from '../../components/auction/delete-roster-player-modal';
import { SvincoloModal } from '../../components/auction/repair-modal';
import { RoseSkeleton } from '../../components/auction/skeletons';

export default function RosePage() {
  const router = useRouter();
  const { teams, roster, teamsStats, currentUser, selectedSeasonId, isLoadingData, isLoggedIn } = useAuction();

  useEffect(() => {
    if (!isLoadingData && !isLoggedIn) {
      router.replace('/login');
    }
  }, [isLoadingData, isLoggedIn, router]);

  const [selectedTeamId, setSelectedTeamId] = useState<string>('ALL');
  const [searchFilter, setSearchFilter] = useState('');
  const [sessionFilter, setSessionFilter] = useState<'ALL' | 'initial' | 'repair'>('ALL');

  // Modali di gestione calciatore
  const [editingPlayer, setEditingPlayer] = useState<RosterPlayer | null>(null);
  const [deletingPlayer, setDeletingPlayer] = useState<RosterPlayer | null>(null);
  const [svincoloPlayer, setSvincoloPlayer] = useState<RosterPlayer | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addPlayerTeamId, setAddPlayerTeamId] = useState<string | null>(null);

  const roles: PlayerRole[] = ['P', 'D', 'C', 'A'];

  // Funzione esporta riassunto rose in CSV
  const handleExportCSV = () => {
    let csvContent = 'data:text/csv;charset=utf-8,';
    csvContent += 'Squadra,Fantallenatore,Ruolo,Calciatore,Squadra Serie A,Prezzo FM\n';

    for (const item of roster) {
      if (selectedSeasonId && item.season_id && item.season_id !== selectedSeasonId) continue;
      const team = teams.find((t) => t.id === item.team_id);
      const teamName = team?.name || 'Sconosciuta';
      const manager = formatManagerNames(team) || team?.manager_name || '';
      csvContent += `"${teamName}","${manager}","${item.role}","${item.player_name}","${item.serie_a_team}",${item.price}\n`;
    }

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Rose_Fantacalcio_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const normalizedQuery = searchFilter.trim().toLowerCase();

  // Rosa completa della stagione (separando attivi e svincolati)
  const seasonAllRoster = useMemo(() => {
    return roster.filter((r) => !selectedSeasonId || !r.season_id || r.season_id === selectedSeasonId);
  }, [roster, selectedSeasonId]);

  const seasonRoster = useMemo(() => {
    return seasonAllRoster.filter((r) => !r.is_released);
  }, [seasonAllRoster]);

  const seasonReleasedRoster = useMemo(() => {
    return seasonAllRoster.filter((r) => r.is_released);
  }, [seasonAllRoster]);

  const matchesPlayerSearch = (r: RosterPlayer) => {
    if (!normalizedQuery) return true;
    return (
      r.player_name.toLowerCase().includes(normalizedQuery) ||
      r.serie_a_team.toLowerCase().includes(normalizedQuery)
    );
  };

  const matchesSession = (r: RosterPlayer) => {
    if (sessionFilter === 'ALL') return true;
    const sess = r.session === 'repair' ? 'repair' : 'initial';
    return sess === sessionFilter;
  };

  // Conteggi dinamici per filtro sessione (Estiva vs Gennaio)
  const sessionCounts = useMemo(() => {
    let all = 0;
    let initial = 0;
    let repair = 0;
    for (const r of seasonRoster) {
      if (selectedTeamId !== 'ALL' && r.team_id !== selectedTeamId) continue;
      if (!matchesPlayerSearch(r)) continue;
      all += 1;
      if (r.session === 'repair') repair += 1;
      else initial += 1;
    }
    return { ALL: all, initial, repair };
  }, [seasonRoster, selectedTeamId, normalizedQuery]);

  const teamMatchCounts = useMemo(() => {
    const map = new Map<string, { matched: number; total: number; repairCount: number; releasedCount: number }>();
    for (const t of teams) {
      map.set(t.id, { matched: 0, total: 0, repairCount: 0, releasedCount: 0 });
    }
    for (const r of seasonRoster) {
      const entry = map.get(r.team_id);
      if (!entry) continue;
      entry.total += 1;
      if (r.session === 'repair') entry.repairCount += 1;
      if (matchesPlayerSearch(r) && matchesSession(r)) {
        entry.matched += 1;
      }
    }
    for (const rel of seasonReleasedRoster) {
      const entry = map.get(rel.team_id);
      if (entry) entry.releasedCount += 1;
    }
    return map;
  }, [teams, seasonRoster, seasonReleasedRoster, normalizedQuery, sessionFilter]);

  const hasPlayerLevelFilter = Boolean(normalizedQuery) || sessionFilter !== 'ALL';

  const teamsMatchingSearchCount = useMemo(() => {
    if (!hasPlayerLevelFilter) return teams.length;
    return teams.filter((t) => (teamMatchCounts.get(t.id)?.matched || 0) > 0).length;
  }, [teams, teamMatchCounts, hasPlayerLevelFilter]);

  const displayedTeams = useMemo(() => {
    return (
      selectedTeamId === 'ALL' ? teams : teams.filter((t) => t.id === selectedTeamId)
    ).filter((team) => {
      if (!hasPlayerLevelFilter) return true;
      return (teamMatchCounts.get(team.id)?.matched || 0) > 0;
    });
  }, [teams, selectedTeamId, hasPlayerLevelFilter, teamMatchCounts]);

  const filteredPlayersCount = useMemo(() => {
    return displayedTeams.reduce(
      (sum, team) => sum + (teamMatchCounts.get(team.id)?.matched || 0),
      0
    );
  }, [displayedTeams, teamMatchCounts]);

  const hasActiveFilters =
    selectedTeamId !== 'ALL' || Boolean(normalizedQuery) || sessionFilter !== 'ALL';

  const resetFilters = () => {
    setSelectedTeamId('ALL');
    setSearchFilter('');
    setSessionFilter('ALL');
  };

  if (isLoadingData || !isLoggedIn) {
    return <RoseSkeleton />;
  }

  return (
    <div className="space-y-6">
      {/* Header Pagina */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2">
            <Users className="h-6 w-6 text-indigo-400" />
            Rose delle 10 Squadre
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
            Monitoraggio, aggiunta manuale e modifica dei calciatori e dei prezzi pagati
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <Link
            href="/mercato-gennaio"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/35 transition-colors"
          >
            <Snowflake className="h-3.5 w-3.5" />
            <span>Log Gennaio</span>
          </Link>

          {currentUser.isAdmin && (
            <button
              type="button"
              onClick={() => {
                setAddPlayerTeamId(selectedTeamId !== 'ALL' ? selectedTeamId : teams[0]?.id || null);
                setIsAddModalOpen(true);
              }}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-600/30 transition-colors"
            >
              <Plus className="h-4 w-4" />
              <span>Aggiungi Calciatore</span>
            </button>
          )}

          <button
            onClick={handleExportCSV}
            disabled={roster.length === 0}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 border border-slate-700 transition-colors"
          >
            <Download className="h-4 w-4 text-indigo-400" />
            <span>Esporta CSV</span>
          </button>
        </div>
      </div>

      {/* Filtri: Selettore Squadra e Ricerca Calciatore */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          {/* Barra di scorrimento orizzontale squadre */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none flex-1">
            <button
              onClick={() => setSelectedTeamId('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                selectedTeamId === 'ALL'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                  : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              Tutte le Rose ({hasPlayerLevelFilter ? `${teamsMatchingSearchCount}/${teams.length}` : teams.length})
            </button>

            {teams.map((t) => {
              const isSelected = selectedTeamId === t.id;
              const counts = teamMatchCounts.get(t.id) || {
                matched: 0,
                total: 0,
                repairCount: 0,
                releasedCount: 0,
              };
              const hasMatches = counts.matched > 0;
              return (
                <button
                  key={t.id}
                  onClick={() => setSelectedTeamId(t.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                      : hasPlayerLevelFilter && !hasMatches
                      ? 'bg-slate-900/50 border border-slate-800/60 text-slate-500 hover:text-slate-300'
                      : 'bg-slate-900 border border-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  <span>{t.name}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-semibold ${
                      isSelected
                        ? 'bg-black/25 text-white'
                        : hasPlayerLevelFilter && hasMatches
                        ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                        : 'bg-slate-950/80 text-slate-400 border border-slate-800'
                    }`}
                  >
                    {hasPlayerLevelFilter ? `${counts.matched}/${counts.total}` : counts.total}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Cerca nella rosa */}
          <div className="relative min-w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Cerca calciatore nella rosa..."
              className="w-full pl-8 pr-8 py-1.5 text-xs rounded-xl border border-slate-800 bg-slate-900 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
            {searchFilter && (
              <button
                type="button"
                onClick={() => setSearchFilter('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Riepilogo risultati filtrati sul totale + Filtro Sessione Estiva / Gennaio */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 rounded-2xl border border-slate-800/80 bg-[#0e1628]/80 text-xs">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-400">
            <Filter className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
            <span>
              Mostrati{' '}
              <strong className={hasActiveFilters ? 'text-indigo-300' : 'text-white'}>
                {filteredPlayersCount}
              </strong>{' '}
              su <strong className="text-slate-200">{seasonRoster.length}</strong> calciatori
            </span>
            <span className="text-slate-600">·</span>
            <span>
              <strong className={hasActiveFilters ? 'text-indigo-300' : 'text-white'}>
                {displayedTeams.length}
              </strong>{' '}
              su <strong className="text-slate-200">{teams.length}</strong> squadre
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filtro rapido Sessione (Estiva vs Gennaio) */}
            <div className="flex items-center gap-1 bg-slate-950/90 p-0.5 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setSessionFilter('ALL')}
                className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-all ${
                  sessionFilter === 'ALL'
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Tutti ({sessionCounts.ALL})
              </button>
              <button
                type="button"
                onClick={() => setSessionFilter('initial')}
                className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-all ${
                  sessionFilter === 'initial'
                    ? 'bg-amber-500/25 text-amber-200 border border-amber-500/40'
                    : 'text-slate-400 hover:text-amber-200'
                }`}
              >
                ☀️ Estiva ({sessionCounts.initial})
              </button>
              <button
                type="button"
                onClick={() => setSessionFilter('repair')}
                className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-all flex items-center gap-1 ${
                  sessionFilter === 'repair'
                    ? 'bg-sky-600 text-white shadow-sm shadow-sky-600/30'
                    : 'text-sky-400 hover:text-sky-300'
                }`}
              >
                <Snowflake className="h-3 w-3" />
                <span>Gennaio ({sessionCounts.repair})</span>
              </button>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
              >
                <RotateCcw className="h-3 w-3 text-slate-400" />
                <span>Resetta filtri</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Griglia Rose */}
      {displayedTeams.length === 0 ? (
        <div className="rounded-3xl border border-slate-800 bg-[#0e1628] p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-300">
            Nessun calciatore trovato con i filtri selezionati.
          </p>
          <p className="text-xs text-slate-500">
            Prova a cambiare la squadra o il testo cercato.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Resetta filtri</span>
            </button>
          )}
        </div>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {displayedTeams.map((team) => {
          const stats = teamsStats.find((s) => s.team.id === team.id);
          if (!stats) return null;

          const teamTotalRoster = seasonRoster.filter((r) => r.team_id === team.id);
          const teamReleased = seasonReleasedRoster.filter((r) => r.team_id === team.id);
          const teamRepairSignings = teamTotalRoster.filter((r) => r.session === 'repair');
          const teamRoster = teamTotalRoster.filter((r) => {
            return matchesPlayerSearch(r) && matchesSession(r);
          });

          return (
            <div
              key={team.id}
              className="rounded-3xl border border-slate-800 bg-[#0e1628] p-4 sm:p-5 shadow-xl flex flex-col justify-between"
            >
              <div>
                {/* Header Squadra */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3 mb-4">
                  <div>
                    <h2 className="text-lg font-black text-white flex items-center gap-2">
                      <span>{team.name}</span>
                      {currentUser.teamId === team.id && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                          La tua squadra
                        </span>
                      )}
                    </h2>
                    <div className="text-xs text-slate-400 mt-0.5">
                      Fantallenatori: <span className="text-slate-200 font-medium">{formatManagerNames(team)}</span>
                    </div>
                  </div>

                  {/* Actions & Crediti: Totali, Spesi, Rimanenti */}
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    {currentUser.isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setAddPlayerTeamId(team.id);
                          setIsAddModalOpen(true);
                        }}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 text-xs font-bold transition-colors shadow-sm"
                        title={`Aggiungi calciatore a ${team.name}`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Aggiungi</span>
                      </button>
                    )}

                    <div className="flex items-center gap-2 sm:gap-2.5 bg-slate-900/90 border border-slate-800 rounded-2xl px-3 py-1.5 shadow-inner">
                      <div className="text-center px-1">
                        <div className="text-[9px] uppercase tracking-wider font-semibold text-slate-400">Totali</div>
                        <div className="text-xs sm:text-sm font-bold text-slate-200">
                          {stats.totalAvailable} <span className="text-[9px] text-slate-500 font-normal">FM</span>
                        </div>
                      </div>
                      <div className="h-6 w-[1px] bg-slate-800" />
                      <div className="text-center px-1">
                        <div className="text-[9px] uppercase tracking-wider font-semibold text-slate-400">Spesi</div>
                        <div className="text-xs sm:text-sm font-bold text-rose-300">
                          {stats.spent} <span className="text-[9px] text-rose-400/60 font-normal">FM</span>
                        </div>
                      </div>
                      <div className="h-6 w-[1px] bg-slate-800" />
                      <div className="text-center px-1">
                        <div className="text-[9px] uppercase tracking-wider font-semibold text-slate-400">Rimanenti</div>
                        <div className="text-xs sm:text-sm font-black text-amber-400">
                          {stats.remaining} <span className="text-[9px] text-amber-500/70 font-normal">FM</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Statistiche Ripartizione Ruoli */}
                <div className="grid grid-cols-4 gap-2 mb-4">
                  {roles.map((r) => {
                    const badge = getRoleBadgeStyles(r);
                    const count = stats.roleCounts[r];
                    const max = stats.roleMax[r];
                    const spent = stats.roleSpent[r];

                    return (
                      <div
                        key={r}
                        className={`p-2 rounded-xl border text-center ${badge.bg} ${badge.border}`}
                      >
                        <div className={`text-xs font-black ${badge.text}`}>{r}</div>
                        <div className="text-xs font-bold text-white mt-0.5">
                          {count}/{max}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">{spent} FM</div>
                      </div>
                    );
                  })}
                </div>

                {/* Elenco Calciatori per Ruolo */}
                <div className="space-y-4">
                  {roles.map((role) => {
                    const rolePlayers = teamRoster.filter((p) => p.role === role);
                    const totalRolePlayers = teamTotalRoster.filter((p) => p.role === role).length;
                    const badge = getRoleBadgeStyles(role);

                    if (rolePlayers.length === 0 && hasPlayerLevelFilter) return null;

                    return (
                      <div key={role} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-bold text-slate-400 px-1">
                          <span className="flex items-center gap-1.5">
                            <span className={`h-2 w-2 rounded-full ${badge.dot}`} />
                            <span>
                              {badge.label} (
                              {hasPlayerLevelFilter
                                ? `${rolePlayers.length} su ${totalRolePlayers} · slot ${stats.roleCounts[role]}/${stats.roleMax[role]}`
                                : `${rolePlayers.length}/${stats.roleMax[role]}`}
                              )
                            </span>
                          </span>
                        </div>

                        {rolePlayers.length === 0 ? (
                          <div className="px-3 py-2 rounded-xl bg-slate-900/40 border border-slate-800/40 text-[11px] text-slate-500 italic">
                            Nessun {badge.label.toLowerCase()} in rosa
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {rolePlayers.map((p) => {
                              const isRepair = p.session === 'repair';
                              return (
                              <div
                                key={p.id}
                                className={`group flex items-center justify-between px-2.5 py-1.5 rounded-xl border text-xs transition-all ${
                                  isRepair
                                    ? 'bg-sky-950/45 border-sky-400/55 shadow-sm shadow-sky-950/50 ring-1 ring-sky-400/20 hover:border-sky-300/75'
                                    : 'bg-slate-900/90 border-slate-800/80 hover:border-slate-700'
                                }`}
                              >
                                <div className="min-w-0 pr-1 flex-1">
                                  <div className="font-semibold text-white truncate flex items-center gap-1.5">
                                    <span className="truncate">{p.player_name}</span>
                                    {isRepair && (
                                      <span className="inline-flex items-center gap-0.5 text-[9px] px-1.5 py-0.2 rounded-md bg-sky-500/25 text-sky-200 border border-sky-400/45 font-bold shrink-0">
                                        ❄️ Gennaio
                                      </span>
                                    )}
                                  </div>
                                  <div
                                    className={`text-[10px] truncate ${
                                      isRepair ? 'text-sky-200/75' : 'text-slate-400'
                                    }`}
                                  >
                                    {p.serie_a_team}
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <div className="font-extrabold text-amber-400">
                                    {p.price} FM
                                  </div>

                                  {currentUser.isAdmin && (
                                    <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100 transition-opacity">
                                      <button
                                        type="button"
                                        onClick={() => setEditingPlayer(p)}
                                        className="p-1 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-amber-500/15 transition-colors"
                                        title="Modifica calciatore o prezzo"
                                      >
                                        <Edit3 className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setSvincoloPlayer(p)}
                                        className="p-1 rounded-lg text-slate-400 hover:text-sky-300 hover:bg-sky-500/15 transition-colors"
                                        title="Svincola a Gennaio (recupero crediti e slot)"
                                      >
                                        <UserMinus className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setDeletingPlayer(p)}
                                        className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/15 transition-colors"
                                        title="Rimuovi dalla rosa (annulla acquisto)"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Riepilogo Movimenti Mercato di Gennaio della squadra */}
                {(teamRepairSignings.length > 0 || teamReleased.length > 0) && (
                  <div className="mt-4 rounded-2xl border border-sky-500/30 bg-sky-950/15 p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-sky-300 flex items-center gap-1.5">
                        <Snowflake className="h-3.5 w-3.5 text-sky-400" />
                        <span>Movimenti Gennaio</span>
                      </span>
                      <Link
                        href={`/mercato-gennaio?team=${encodeURIComponent(team.id)}`}
                        className="text-[11px] font-semibold text-sky-400 hover:text-sky-300 hover:underline"
                      >
                        Apri log completo →
                      </Link>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {teamReleased.length > 0 && (
                        <div className="rounded-xl bg-rose-950/20 border border-rose-500/25 p-2 space-y-1">
                          <div className="text-[10px] font-bold uppercase text-rose-300 flex items-center gap-1">
                            <ArrowUpRight className="h-3 w-3" />
                            <span>Dati via ({teamReleased.length})</span>
                          </div>
                          <div className="space-y-0.5">
                            {teamReleased.map((rel) => (
                              <div
                                key={rel.id}
                                className="flex items-center justify-between gap-1 text-[11px]"
                              >
                                <span className="text-rose-200/80 line-through truncate">
                                  [{rel.role}] {rel.player_name}
                                </span>
                                <span className="text-emerald-400 font-bold shrink-0">
                                  +{rel.refund_amount || 0} FM
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {teamRepairSignings.length > 0 && (
                        <div className="rounded-xl bg-sky-950/30 border border-sky-500/30 p-2 space-y-1">
                          <div className="text-[10px] font-bold uppercase text-sky-300 flex items-center gap-1">
                            <ArrowDownLeft className="h-3 w-3" />
                            <span>Acquistati ({teamRepairSignings.length})</span>
                          </div>
                          <div className="space-y-0.5">
                            {teamRepairSignings.map((acq) => (
                              <div
                                key={acq.id}
                                className="flex items-center justify-between gap-1 text-[11px]"
                              >
                                <span className="text-white font-medium truncate">
                                  [{acq.role}] {acq.player_name}
                                </span>
                                <span className="text-amber-400 font-bold shrink-0">
                                  -{acq.price} FM
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Footer Rosa */}
              <div className="mt-4 pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span>
                  {hasPlayerLevelFilter ? (
                    <>
                      Filtrati: <strong className="text-indigo-300">{teamRoster.length}</strong> su{' '}
                      <strong className="text-slate-200">{teamTotalRoster.length}</strong> ·{' '}
                    </>
                  ) : null}
                  Slot completati: {stats.playersCount}/
                  {stats.roleMax.P + stats.roleMax.D + stats.roleMax.C + stats.roleMax.A}
                </span>
                <span>Totale speso: <strong className="text-white">{stats.spent} FM</strong></span>
              </div>
            </div>
          );
        })}
      </div>
      )}

      {/* Modale Modifica Calciatore & Prezzo */}
      <EditRosterPlayerModal
        player={editingPlayer}
        onClose={() => setEditingPlayer(null)}
        onDeleteRequest={(p) => setDeletingPlayer(p)}
      />

      {/* Modale Aggiungi Calciatore */}
      <AddRosterPlayerModal
        isOpen={isAddModalOpen}
        initialTeamId={addPlayerTeamId}
        onClose={() => {
          setIsAddModalOpen(false);
          setAddPlayerTeamId(null);
        }}
      />

      {/* Modale Conferma Eliminazione Calciatore */}
      <DeleteRosterPlayerModal
        player={deletingPlayer}
        onClose={() => setDeletingPlayer(null)}
      />

      {/* Modale Svincolo Gennaio */}
      <SvincoloModal
        player={svincoloPlayer}
        onClose={() => setSvincoloPlayer(null)}
      />
    </div>
  );
}
