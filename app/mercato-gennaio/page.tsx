'use client';

import React, { useState, useMemo, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Snowflake,
  ArrowDownLeft,
  ArrowUpRight,
  Users,
  ListOrdered,
  Search,
  Filter,
  RotateCcw,
  Download,
  Calendar,
  Coins,
  Undo2,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  ArrowRight,
} from 'lucide-react';
import { useAuction } from '../../context/auction-context';
import { PlayerRole } from '../../lib/supabase/types';
import { getRoleBadgeStyles, formatManagerNames } from '../../lib/fantacalcio/calculator';
import {
  buildRepairTransactions,
  buildTeamRepairSummaries,
  formatRepairDateTime,
  exportRepairLogCSV,
  RepairTransactionType,
} from '../../lib/fantacalcio/repair-log';
import { StoricoSkeleton } from '../../components/auction/skeletons';

function MercatoGennaioContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialSeasonParam = searchParams.get('season');
  const initialTeamParam = searchParams.get('team');

  const {
    seasons,
    teams,
    roster,
    currentUser,
    isLoadingData,
    isLoggedIn,
    restoreReleasedPlayer,
  } = useAuction();

  useEffect(() => {
    if (!isLoadingData && !isLoggedIn) {
      router.replace('/login');
    }
  }, [isLoadingData, isLoggedIn, router]);

  const availableSeasons = useMemo(() => {
    return [...seasons].sort((a, b) => b.id.localeCompare(a.id));
  }, [seasons]);

  const currentActiveSeason = useMemo(() => {
    return seasons.find((s) => s.is_current) || availableSeasons[0];
  }, [seasons, availableSeasons]);

  const [selectedSeasonId, setSelectedSeasonId] = useState<string>(() => {
    return (
      initialSeasonParam ||
      seasons.find((s) => s.is_current)?.id ||
      seasons[0]?.id ||
      '2026-2027'
    );
  });

  useEffect(() => {
    if (initialSeasonParam && availableSeasons.some((s) => s.id === initialSeasonParam)) {
      setSelectedSeasonId(initialSeasonParam);
    } else if (
      availableSeasons.length > 0 &&
      !availableSeasons.some((s) => s.id === selectedSeasonId)
    ) {
      setSelectedSeasonId(currentActiveSeason?.id || availableSeasons[0].id);
    }
  }, [availableSeasons, selectedSeasonId, currentActiveSeason, initialSeasonParam]);

  const [viewMode, setViewMode] = useState<'byTeam' | 'timeline'>('byTeam');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTeamId, setSelectedTeamId] = useState<string>(initialTeamParam || 'ALL');
  const [selectedType, setSelectedType] = useState<'ALL' | RepairTransactionType>('ALL');
  const [selectedRole, setSelectedRole] = useState<'ALL' | PlayerRole>('ALL');
  const [showInactiveTeams, setShowInactiveTeams] = useState(false);

  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (initialTeamParam) {
      setSelectedTeamId(initialTeamParam);
    }
  }, [initialTeamParam]);

  // Rosa della stagione selezionata
  const seasonRoster = useMemo(() => {
    const isCurrentActive = currentActiveSeason?.id === selectedSeasonId;
    return roster.filter(
      (r) =>
        r.season_id === selectedSeasonId ||
        (!r.season_id && (isCurrentActive || selectedSeasonId === '2026-2027'))
    );
  }, [roster, selectedSeasonId, currentActiveSeason]);

  // Squadre della stagione selezionata
  const seasonTeams = useMemo(() => {
    const directTeams = teams.filter((t) => t.season_id === selectedSeasonId);
    if (directTeams.length > 0) return directTeams;

    if (currentActiveSeason?.id === selectedSeasonId || selectedSeasonId === '2026-2027') {
      return teams;
    }

    const uniqueTeamIds = Array.from(new Set(seasonRoster.map((r) => r.team_id)));
    if (uniqueTeamIds.length > 0) {
      return uniqueTeamIds.map((tid, idx) => {
        const match = teams.find((t) => t.id === tid);
        if (match) return match;
        const cleanName =
          tid.replace(/^team-[^_]+_?/, '').replace(/_/g, ' ').trim() || `Squadra ${idx + 1}`;
        return {
          id: tid,
          league_id: '00000000-0000-0000-0000-000000000001',
          season_id: selectedSeasonId,
          name: cleanName,
          manager_name: cleanName,
          initial_budget: 500,
          order_index: idx + 1,
        };
      });
    }

    return teams;
  }, [teams, seasonRoster, selectedSeasonId, currentActiveSeason]);

  // Tutti i movimenti di Gennaio della stagione
  const allTransactions = useMemo(() => {
    return buildRepairTransactions(seasonRoster, seasonTeams, selectedSeasonId);
  }, [seasonRoster, seasonTeams, selectedSeasonId]);

  // Riepilogo globale KPI
  const kpis = useMemo(() => {
    let inCount = 0;
    let outCount = 0;
    let totalSpent = 0;
    let totalRefunded = 0;
    const activeTeamIds = new Set<string>();

    for (const tx of allTransactions) {
      activeTeamIds.add(tx.teamId);
      if (tx.type === 'in') {
        inCount += 1;
        totalSpent += tx.price;
      } else {
        outCount += 1;
        totalRefunded += tx.refundAmount;
      }
    }

    return {
      totalMovements: allTransactions.length,
      inCount,
      outCount,
      totalSpent,
      totalRefunded,
      activeTeamsCount: activeTeamIds.size,
    };
  }, [allTransactions]);

  const normalizedSearch = searchTerm.toLowerCase().trim();

  const matchesSearch = (tx: (typeof allTransactions)[number]) => {
    if (!normalizedSearch) return true;
    return (
      tx.playerName.toLowerCase().includes(normalizedSearch) ||
      tx.serieATeam.toLowerCase().includes(normalizedSearch) ||
      tx.teamName.toLowerCase().includes(normalizedSearch) ||
      tx.managerNames.toLowerCase().includes(normalizedSearch)
    );
  };

  // Conteggi dinamici per Tipo Movimento (rispettando ricerca, squadra, ruolo)
  const typeCounts = useMemo(() => {
    let all = 0;
    let inCount = 0;
    let outCount = 0;
    for (const tx of allTransactions) {
      if (selectedTeamId !== 'ALL' && tx.teamId !== selectedTeamId) continue;
      if (selectedRole !== 'ALL' && tx.role !== selectedRole) continue;
      if (!matchesSearch(tx)) continue;
      all += 1;
      if (tx.type === 'in') inCount += 1;
      else outCount += 1;
    }
    return { ALL: all, in: inCount, out: outCount };
  }, [allTransactions, selectedTeamId, selectedRole, normalizedSearch]);

  // Conteggi dinamici per Ruolo (rispettando ricerca, squadra, tipo)
  const roleCounts = useMemo(() => {
    const counts: Record<'ALL' | PlayerRole, number> = { ALL: 0, P: 0, D: 0, C: 0, A: 0 };
    for (const tx of allTransactions) {
      if (selectedTeamId !== 'ALL' && tx.teamId !== selectedTeamId) continue;
      if (selectedType !== 'ALL' && tx.type !== selectedType) continue;
      if (!matchesSearch(tx)) continue;
      counts.ALL += 1;
      counts[tx.role] += 1;
    }
    return counts;
  }, [allTransactions, selectedTeamId, selectedType, normalizedSearch]);

  // Conteggi dinamici per Squadra (rispettando ricerca, tipo, ruolo)
  const teamCounts = useMemo(() => {
    const map = new Map<string, number>();
    let total = 0;
    for (const tx of allTransactions) {
      if (selectedType !== 'ALL' && tx.type !== selectedType) continue;
      if (selectedRole !== 'ALL' && tx.role !== selectedRole) continue;
      if (!matchesSearch(tx)) continue;
      total += 1;
      map.set(tx.teamId, (map.get(tx.teamId) || 0) + 1);
    }
    return { map, total };
  }, [allTransactions, selectedType, selectedRole, normalizedSearch]);

  // Transazioni filtrate finali
  const filteredTransactions = useMemo(() => {
    return allTransactions.filter((tx) => {
      if (selectedTeamId !== 'ALL' && tx.teamId !== selectedTeamId) return false;
      if (selectedType !== 'ALL' && tx.type !== selectedType) return false;
      if (selectedRole !== 'ALL' && tx.role !== selectedRole) return false;
      return matchesSearch(tx);
    });
  }, [allTransactions, selectedTeamId, selectedType, selectedRole, normalizedSearch]);

  const filteredSummary = useMemo(() => {
    let inCount = 0;
    let outCount = 0;
    let spent = 0;
    let refunded = 0;
    for (const tx of filteredTransactions) {
      if (tx.type === 'in') {
        inCount += 1;
        spent += tx.price;
      } else {
        outCount += 1;
        refunded += tx.refundAmount;
      }
    }
    return { inCount, outCount, spent, refunded };
  }, [filteredTransactions]);

  // Riepilogo per squadra basato sui filtri attivi
  const teamSummaries = useMemo(() => {
    const baseSummaries = buildTeamRepairSummaries(seasonRoster, seasonTeams, selectedSeasonId);
    const filteredIds = new Set(filteredTransactions.map((t) => t.id));

    return baseSummaries
      .filter((s) => selectedTeamId === 'ALL' || s.team.id === selectedTeamId)
      .map((s) => {
        const filteredTx = s.transactions.filter((t) => filteredIds.has(t.id));
        const filteredIn = filteredTx.filter((t) => t.type === 'in');
        const filteredOut = filteredTx.filter((t) => t.type === 'out');
        const totalSpent = filteredIn.reduce((acc, t) => acc + t.price, 0);
        const totalRefunded = filteredOut.reduce((acc, t) => acc + t.refundAmount, 0);

        const roleMovements = (['P', 'D', 'C', 'A'] as PlayerRole[]).map((role) => ({
          role,
          in: filteredIn.filter((t) => t.role === role),
          out: filteredOut.filter((t) => t.role === role),
        }));

        return {
          ...s,
          acquired: filteredIn,
          released: filteredOut,
          transactions: filteredTx,
          totalSpent,
          totalRefunded,
          netCreditsDelta: totalRefunded - totalSpent,
          roleMovements,
          totalUnfilteredMovements: s.transactions.length,
        };
      })
      .filter((s) => {
        if (selectedTeamId !== 'ALL') return true;
        if (showInactiveTeams && !normalizedSearch && selectedRole === 'ALL' && selectedType === 'ALL') {
          return true;
        }
        return s.transactions.length > 0;
      });
  }, [
    seasonRoster,
    seasonTeams,
    selectedSeasonId,
    filteredTransactions,
    selectedTeamId,
    showInactiveTeams,
    normalizedSearch,
    selectedRole,
    selectedType,
  ]);

  const hasActiveFilters = Boolean(
    normalizedSearch ||
      selectedTeamId !== 'ALL' ||
      selectedType !== 'ALL' ||
      selectedRole !== 'ALL'
  );

  const resetFilters = () => {
    setSearchTerm('');
    setSelectedTeamId('ALL');
    setSelectedType('ALL');
    setSelectedRole('ALL');
  };

  const handleRestorePlayer = async (rosterPlayerId: string, playerName: string) => {
    try {
      setRestoringId(rosterPlayerId);
      setFeedbackMsg(null);
      const res = await restoreReleasedPlayer(rosterPlayerId);
      if (!res.success) {
        setFeedbackMsg({
          type: 'error',
          text: res.error || `Impossibile ripristinare ${playerName}.`,
        });
      } else {
        setFeedbackMsg({
          type: 'success',
          text: `Svincolo annullato: "${playerName}" è stato ripristinato nella rosa attiva.`,
        });
        setTimeout(() => setFeedbackMsg(null), 4000);
      }
    } finally {
      setRestoringId(null);
    }
  };

  if (isLoadingData || !isLoggedIn) {
    return <StoricoSkeleton />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500/20 text-sky-400 border border-sky-500/35 shadow-lg shadow-sky-950/50 shrink-0">
            <Snowflake className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2 flex-wrap">
              <span>Mercato di Gennaio · Log Movimenti</span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/35">
                Riparazione
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Storico completo di chi è stato ceduto / svincolato e chi è stato acquistato da ogni
              squadra durante il mercato invernale
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          {currentUser.isAdmin && (
            <Link
              href="/"
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow-lg shadow-sky-600/25 transition-colors"
            >
              <Snowflake className="h-4 w-4" />
              <span>Vai ad Assegna Rose</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => exportRepairLogCSV(filteredTransactions, selectedSeasonId)}
            disabled={filteredTransactions.length === 0}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold disabled:opacity-40 transition-colors"
          >
            <Download className="h-4 w-4 text-sky-400" />
            <span>Esporta Log CSV ({filteredTransactions.length})</span>
          </button>
        </div>
      </div>

      {/* Feedback Ripristino Svincolo */}
      {feedbackMsg && (
        <div
          className={`p-3 rounded-2xl border text-xs flex items-center justify-between gap-2 animate-in fade-in-50 ${
            feedbackMsg.type === 'error'
              ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
              : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedbackMsg.type === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>{feedbackMsg.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackMsg(null)}
            className="opacity-75 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      {/* Barra Stagione & Switcher Vista */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider shrink-0 flex items-center gap-1 mr-1">
            <Calendar className="h-3.5 w-3.5 text-sky-400" />
            Stagione:
          </span>
          {availableSeasons.map((s) => {
            const isSelected = selectedSeasonId === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setSelectedSeasonId(s.id);
                  setSelectedTeamId('ALL');
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all border ${
                  isSelected
                    ? 'bg-sky-500 text-slate-950 border-sky-400 shadow-md shadow-sky-500/20 font-black'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:text-white'
                }`}
              >
                <span>{s.name}</span>
                {s.is_current && (
                  <span
                    className={`ml-1.5 text-[9px] px-1.5 py-0.5 rounded-full font-semibold ${
                      isSelected
                        ? 'bg-slate-950/20 text-slate-950'
                        : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    }`}
                  >
                    In corso
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Switcher Vista */}
        <div className="flex items-center gap-1 self-end sm:self-auto bg-slate-950 p-1 rounded-xl border border-slate-800 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('byTeam')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 ${
              viewMode === 'byTeam'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Per Squadra (Uscite vs Entrate)</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('timeline')}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 ${
              viewMode === 'timeline'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ListOrdered className="h-3.5 w-3.5" />
            <span>Log Cronologico</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-[#0e1628] border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Snowflake className="h-3.5 w-3.5 text-sky-400" />
            <span>Movimenti Totali</span>
          </div>
          <div className="text-2xl font-black text-white mt-1">
            {kpis.totalMovements}
            <span className="text-xs font-normal text-slate-400 ml-1.5">transazioni</span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-sky-950/25 border border-sky-500/30">
          <div className="text-xs text-sky-300 flex items-center gap-1.5">
            <ArrowDownLeft className="h-3.5 w-3.5 text-sky-400" />
            <span>Acquistati a Gennaio (IN)</span>
          </div>
          <div className="text-2xl font-black text-sky-300 mt-1 flex items-baseline gap-2">
            <span>{kpis.inCount}</span>
            <span className="text-xs font-bold text-amber-400">-{kpis.totalSpent} FM</span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-rose-950/20 border border-rose-500/30">
          <div className="text-xs text-rose-300 flex items-center gap-1.5">
            <ArrowUpRight className="h-3.5 w-3.5 text-rose-400" />
            <span>Dati via / Svincolati (OUT)</span>
          </div>
          <div className="text-2xl font-black text-rose-300 mt-1 flex items-baseline gap-2">
            <span>{kpis.outCount}</span>
            <span className="text-xs font-bold text-emerald-400">+{kpis.totalRefunded} FM</span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-[#0e1628] border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Coins className="h-3.5 w-3.5 text-amber-400" />
            <span>Squadre Attive</span>
          </div>
          <div className="text-2xl font-black text-white mt-1">
            {kpis.activeTeamsCount}
            <span className="text-xs font-normal text-slate-400 ml-1">
              / {seasonTeams.length} squadre
            </span>
          </div>
        </div>
      </div>

      {/* Barra Filtri Avanzati */}
      <div className="rounded-2xl border border-slate-800 bg-[#0e1628] p-3 sm:p-4 space-y-3 shadow-lg">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          {/* Ricerca Testo */}
          <div className="sm:col-span-6 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cerca calciatore, club Serie A o fantallenatore..."
              className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm rounded-xl border border-slate-700 bg-slate-900 text-white placeholder-slate-400 focus:outline-none focus:border-sky-500"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs"
              >
                ✕
              </button>
            )}
          </div>

          {/* Filtro Squadra */}
          <div className="sm:col-span-6">
            <select
              value={selectedTeamId}
              onChange={(e) => setSelectedTeamId(e.target.value)}
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-700 bg-slate-900 text-white focus:outline-none focus:border-sky-500"
            >
              <option value="ALL">
                Tutte le squadre ({seasonTeams.length} · {teamCounts.total} movimenti)
              </option>
              {seasonTeams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({formatManagerNames(t)}) — {teamCounts.map.get(t.id) || 0} mov.
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Filtri Ruolo & Tipo Movimento */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-2 border-t border-slate-800/80">
          {/* Ruoli */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 scrollbar-none">
            {(['ALL', 'P', 'D', 'C', 'A'] as const).map((r) => {
              const isAll = r === 'ALL';
              const isSelected = selectedRole === r;
              const badge = isAll ? null : getRoleBadgeStyles(r as PlayerRole);
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => setSelectedRole(r)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                    isSelected
                      ? isAll
                        ? 'bg-sky-600 text-white shadow-md shadow-sky-600/30'
                        : `${badge?.bg} ${badge?.text} border ${badge?.border}`
                      : 'bg-slate-900 border border-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  <span>{isAll ? 'Tutti i Ruoli' : `${r} - ${badge?.label}`}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-semibold ${
                      isSelected
                        ? 'bg-black/25 text-current'
                        : 'bg-slate-950 text-slate-400 border border-slate-800'
                    }`}
                  >
                    {roleCounts[r]}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Tipo Movimento */}
          <div className="flex items-center gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800 self-start sm:self-auto overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => setSelectedType('ALL')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 transition-all ${
                selectedType === 'ALL'
                  ? 'bg-slate-700 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <span>Tutti</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-950/70 border border-slate-700 text-slate-300">
                {typeCounts.ALL}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedType('in')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 transition-all ${
                selectedType === 'in'
                  ? 'bg-sky-600 text-white shadow-sm shadow-sky-600/30'
                  : 'text-sky-400 hover:text-sky-300'
              }`}
            >
              <ArrowDownLeft className="h-3.5 w-3.5" />
              <span>Acquistati (IN)</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-sky-950/70 border border-sky-500/30 text-sky-300">
                {typeCounts.in}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedType('out')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 transition-all ${
                selectedType === 'out'
                  ? 'bg-rose-600 text-white shadow-sm shadow-rose-600/30'
                  : 'text-rose-400 hover:text-rose-300'
              }`}
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              <span>Svincolati (OUT)</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-rose-950/70 border border-rose-500/30 text-rose-300">
                {typeCounts.out}
              </span>
            </button>
          </div>
        </div>

        {/* Barra riepilogo filtrati sul totale */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-800/80 text-xs">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-400">
            <Filter className="h-3.5 w-3.5 text-sky-400 shrink-0" />
            <span>
              Mostrati{' '}
              <strong className={hasActiveFilters ? 'text-sky-300' : 'text-white'}>
                {filteredTransactions.length}
              </strong>{' '}
              su <strong className="text-slate-200">{allTransactions.length}</strong> movimenti
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-sky-400 font-medium">
              {filteredSummary.inCount} acquistati (-{filteredSummary.spent} FM)
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-rose-400 font-medium">
              {filteredSummary.outCount} svincolati (+{filteredSummary.refunded} FM)
            </span>
          </div>

          <div className="flex items-center gap-2">
            {viewMode === 'byTeam' && selectedTeamId === 'ALL' && !hasActiveFilters && (
              <button
                type="button"
                onClick={() => setShowInactiveTeams((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 transition-colors"
              >
                {showInactiveTeams ? (
                  <>
                    <EyeOff className="h-3 w-3 text-slate-400" />
                    <span>Nascondi squadre senza movimenti</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-3 w-3 text-slate-400" />
                    <span>Mostra tutte le {seasonTeams.length} squadre</span>
                  </>
                )}
              </button>
            )}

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

      {/* Empty State Globale */}
      {allTransactions.length === 0 ? (
        <div className="rounded-3xl border border-slate-800 bg-[#0e1628] p-12 text-center space-y-4">
          <div className="mx-auto h-14 w-14 rounded-2xl bg-sky-500/15 text-sky-400 border border-sky-500/30 flex items-center justify-center">
            <Snowflake className="h-7 w-7" />
          </div>
          <h3 className="font-extrabold text-base text-white">
            Nessun movimento registrato per il Mercato di Gennaio ({selectedSeasonId})
          </h3>
          <p className="text-xs text-slate-400 max-w-lg mx-auto leading-relaxed">
            Appena svincoli un calciatore da una squadra oppure assegni un nuovo acquisto con la
            sessione <strong className="text-sky-300">❄️ Riparazione (Gennaio)</strong> attiva, ogni
            movimento apparirà automaticamente in questo registro e il giocatore rimarrà evidenziato
            in rosa.
          </p>
          {currentUser.isAdmin && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow-lg shadow-sky-600/25 transition-colors"
              >
                <span>Apri Assegna Rose</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/rose"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition-colors"
              >
                <span>Vai alle Rose per svincolare</span>
              </Link>
            </div>
          )}
        </div>
      ) : viewMode === 'byTeam' ? (
        /* VISTA 1: CONFRONTO PER SQUADRA (DATI VIA vs ACQUISTATI) */
        teamSummaries.length === 0 ? (
          <div className="rounded-3xl border border-slate-800 bg-[#0e1628] p-10 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-300">
              Nessuna squadra corrisponde ai filtri selezionati.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Resetta filtri</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {teamSummaries.map((summary) => {
              const hasAnyMovements = summary.transactions.length > 0;
              return (
                <div
                  key={summary.team.id}
                  className={`rounded-3xl border p-4 sm:p-5 space-y-4 shadow-xl transition-colors ${
                    hasAnyMovements
                      ? 'border-sky-500/30 bg-[#0e1628]'
                      : 'border-slate-800/70 bg-[#0e1628]/60 opacity-75'
                  }`}
                >
                  {/* Header Squadra */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-800 pb-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-base sm:text-lg font-black text-white">
                          {summary.team.name}
                        </h2>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30">
                          {summary.released.length} usciti
                        </span>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/35">
                          {summary.acquired.length} entrati
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {formatManagerNames(summary.team)}
                        {summary.bonusCredits > 0 && (
                          <span className="ml-2 text-sky-400 font-semibold">
                            · Bonus gennaio +{summary.bonusCredits} FM
                          </span>
                        )}
                      </p>
                    </div>

                    {/* Bilancio Crediti Gennaio */}
                    <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-800 rounded-2xl px-3 py-1.5 text-xs shrink-0 self-start sm:self-auto">
                      <div className="text-center px-1">
                        <div className="text-[9px] uppercase text-slate-400 font-semibold">
                          Rimborsi
                        </div>
                        <div className="font-bold text-emerald-400">+{summary.totalRefunded} FM</div>
                      </div>
                      <div className="h-6 w-[1px] bg-slate-800" />
                      <div className="text-center px-1">
                        <div className="text-[9px] uppercase text-slate-400 font-semibold">
                          Spesa Gen.
                        </div>
                        <div className="font-bold text-amber-400">-{summary.totalSpent} FM</div>
                      </div>
                      <div className="h-6 w-[1px] bg-slate-800" />
                      <div className="text-center px-1">
                        <div className="text-[9px] uppercase text-slate-400 font-semibold">
                          Saldo
                        </div>
                        <div
                          className={`font-black ${
                            summary.netCreditsDelta > 0
                              ? 'text-emerald-400'
                              : summary.netCreditsDelta < 0
                              ? 'text-rose-400'
                              : 'text-slate-300'
                          }`}
                        >
                          {summary.netCreditsDelta > 0
                            ? `+${summary.netCreditsDelta}`
                            : summary.netCreditsDelta}{' '}
                          FM
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Bilancio rapido per ruolo (P, D, C, A) */}
                  {hasAnyMovements && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {summary.roleMovements.map((rm) => {
                        if (rm.in.length === 0 && rm.out.length === 0) return null;
                        const b = getRoleBadgeStyles(rm.role);
                        return (
                          <div
                            key={rm.role}
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[11px] font-bold border ${b.bg} ${b.text} ${b.border}`}
                          >
                            <span>{rm.role}</span>
                            <span className="text-rose-300">-{rm.out.length}</span>
                            <span className="opacity-50">/</span>
                            <span className="text-sky-300">+{rm.in.length}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Confronto affiancato: DATI VIA (OUT) vs ACQUISTATI (IN) */}
                  {!hasAnyMovements ? (
                    <div className="py-5 text-center text-xs text-slate-500 italic bg-slate-900/40 rounded-2xl border border-slate-800/60">
                      Nessun movimento registrato nel mercato di gennaio.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {/* Colonna Sinistra: Dati via / Svincolati (OUT) */}
                      <div className="rounded-2xl border border-rose-500/25 bg-rose-950/10 p-3 space-y-2">
                        <div className="flex items-center justify-between border-b border-rose-500/20 pb-1.5">
                          <span className="text-xs font-extrabold text-rose-300 flex items-center gap-1.5">
                            <ArrowUpRight className="h-3.5 w-3.5 text-rose-400" />
                            <span>Dati via / Svincolati ({summary.released.length})</span>
                          </span>
                          <span className="text-[11px] font-bold text-emerald-400">
                            +{summary.totalRefunded} FM
                          </span>
                        </div>

                        {summary.released.length === 0 ? (
                          <div className="py-4 text-center text-[11px] text-slate-500 italic">
                            Nessun calciatore svincolato
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {summary.released.map((tx) => {
                              const badge = getRoleBadgeStyles(tx.role);
                              return (
                                <div
                                  key={tx.id}
                                  className="p-2 rounded-xl bg-slate-950/75 border border-rose-900/40 flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className={`h-6 w-6 rounded-lg font-black text-[10px] flex items-center justify-center border shrink-0 ${badge.bg} ${badge.text} ${badge.border}`}
                                    >
                                      {tx.role}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="font-bold text-rose-200 line-through truncate">
                                        {tx.playerName}
                                      </div>
                                      <div className="text-[10px] text-slate-400 truncate">
                                        {tx.serieATeam} · Pagato {tx.price} FM ·{' '}
                                        {formatRepairDateTime(tx.timestamp)}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <span className="font-extrabold text-emerald-400 text-xs">
                                      +{tx.refundAmount} FM
                                    </span>
                                    {currentUser.isAdmin &&
                                      selectedSeasonId === currentActiveSeason?.id && (
                                        <button
                                          type="button"
                                          disabled={restoringId === tx.rosterPlayerId}
                                          onClick={() =>
                                            handleRestorePlayer(tx.rosterPlayerId, tx.playerName)
                                          }
                                          className="p-1 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-amber-500/15 transition-colors disabled:opacity-40"
                                          title="Annulla svincolo e ripristina in rosa"
                                        >
                                          <Undo2 className="h-3.5 w-3.5" />
                                        </button>
                                      )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Colonna Destra: Acquistati a Gennaio (IN) */}
                      <div className="rounded-2xl border border-sky-500/35 bg-sky-950/20 p-3 space-y-2">
                        <div className="flex items-center justify-between border-b border-sky-500/25 pb-1.5">
                          <span className="text-xs font-extrabold text-sky-300 flex items-center gap-1.5">
                            <ArrowDownLeft className="h-3.5 w-3.5 text-sky-400" />
                            <span>Acquistati a Gennaio ({summary.acquired.length})</span>
                          </span>
                          <span className="text-[11px] font-bold text-amber-400">
                            -{summary.totalSpent} FM
                          </span>
                        </div>

                        {summary.acquired.length === 0 ? (
                          <div className="py-4 text-center text-[11px] text-slate-500 italic">
                            Nessun acquisto registrato
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {summary.acquired.map((tx) => {
                              const badge = getRoleBadgeStyles(tx.role);
                              return (
                                <div
                                  key={tx.id}
                                  className="p-2 rounded-xl bg-sky-950/40 border border-sky-500/40 flex items-center justify-between gap-2 text-xs shadow-sm"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className={`h-6 w-6 rounded-lg font-black text-[10px] flex items-center justify-center border shrink-0 ${badge.bg} ${badge.text} ${badge.border}`}
                                    >
                                      {tx.role}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="font-bold text-white truncate flex items-center gap-1.5">
                                        <span className="truncate">{tx.playerName}</span>
                                        {tx.isCurrentlyReleased && (
                                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 shrink-0">
                                            Poi svincolato
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[10px] text-sky-200/75 truncate">
                                        {tx.serieATeam} · {formatRepairDateTime(tx.timestamp)}
                                      </div>
                                    </div>
                                  </div>

                                  <span className="font-black text-amber-400 text-xs shrink-0">
                                    -{tx.price} FM
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* VISTA 2: LOG CRONOLOGICO COMPLETO */
        <div className="rounded-3xl border border-slate-800 bg-[#0e1628] overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/80 text-slate-400 font-bold uppercase text-[11px] tracking-wider">
                  <th className="py-3.5 px-4">Data / Ora</th>
                  <th className="py-3.5 px-4">Movimento</th>
                  <th className="py-3.5 px-4">Squadra</th>
                  <th className="py-3.5 px-4">Ruolo</th>
                  <th className="py-3.5 px-4">Calciatore</th>
                  <th className="py-3.5 px-4 text-right">Impatto Budget</th>
                  {currentUser.isAdmin && selectedSeasonId === currentActiveSeason?.id && (
                    <th className="py-3.5 px-4 text-right">Azione</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredTransactions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={
                        currentUser.isAdmin && selectedSeasonId === currentActiveSeason?.id ? 7 : 6
                      }
                      className="py-12 text-center text-slate-400"
                    >
                      <div className="space-y-3">
                        <p>Nessun movimento corrisponde ai filtri selezionati.</p>
                        {hasActiveFilters && (
                          <button
                            type="button"
                            onClick={resetFilters}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Resetta filtri</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map((tx) => {
                    const badge = getRoleBadgeStyles(tx.role);
                    const isPurchase = tx.type === 'in';
                    return (
                      <tr
                        key={tx.id}
                        className={`transition-colors ${
                          isPurchase
                            ? 'bg-sky-950/15 hover:bg-sky-950/25'
                            : 'bg-rose-950/10 hover:bg-rose-950/20'
                        }`}
                      >
                        <td className="py-3 px-4 text-xs text-slate-400 whitespace-nowrap">
                          {formatRepairDateTime(tx.timestamp)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {isPurchase ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/35">
                              <ArrowDownLeft className="h-3.5 w-3.5" />
                              <span>❄️ Acquistato</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-500/15 text-rose-300 border border-rose-500/30">
                              <ArrowUpRight className="h-3.5 w-3.5" />
                              <span>Svincolato</span>
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-white text-xs sm:text-sm">
                            {tx.teamName}
                          </div>
                          {tx.managerNames && (
                            <div className="text-[10px] text-slate-400">{tx.managerNames}</div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg font-black text-xs border ${badge.bg} ${badge.text} ${badge.border}`}
                          >
                            {tx.role}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div
                            className={`font-bold ${
                              isPurchase ? 'text-white' : 'text-rose-200 line-through'
                            }`}
                          >
                            {tx.playerName}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {tx.serieATeam}
                            {!isPurchase && (
                              <span className="ml-1.5 text-slate-500">
                                (pagato {tx.price} FM)
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {isPurchase ? (
                            <span className="font-black text-amber-400">-{tx.price} FM</span>
                          ) : (
                            <span className="font-black text-emerald-400">
                              +{tx.refundAmount} FM
                            </span>
                          )}
                        </td>
                        {currentUser.isAdmin && selectedSeasonId === currentActiveSeason?.id && (
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {!isPurchase && (
                              <button
                                type="button"
                                disabled={restoringId === tx.rosterPlayerId}
                                onClick={() =>
                                  handleRestorePlayer(tx.rosterPlayerId, tx.playerName)
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-amber-500/20 text-slate-300 hover:text-amber-300 border border-slate-700 hover:border-amber-500/40 transition-colors disabled:opacity-40"
                                title="Annulla svincolo e ripristina il calciatore in rosa"
                              >
                                <Undo2 className="h-3 w-3" />
                                <span>Ripristina</span>
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function MercatoGennaioPage() {
  return (
    <Suspense fallback={<StoricoSkeleton />}>
      <MercatoGennaioContent />
    </Suspense>
  );
}
