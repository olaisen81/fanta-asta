'use client';

import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuction } from '../../context/auction-context';
import { PlayerRole, Player } from '../../lib/supabase/types';
import { getRoleBadgeStyles } from '../../lib/fantacalcio/calculator';
import { parsePlayerListFile } from '../../lib/fantacalcio/excel-parser';
import { ManualPlayerModal } from '../../components/auction/manual-player-modal';
import {
  BookOpen,
  Search,
  Upload,
  PlusCircle,
  CheckCircle2,
  Filter,
  Gavel,
  FileSpreadsheet,
  AlertCircle,
  Sparkles,
  RotateCcw,
} from 'lucide-react';
import Link from 'next/link';
import { ListoneSkeleton } from '../../components/auction/skeletons';

export default function ListonePage() {
  const router = useRouter();
  const {
    players,
    roster,
    teams,
    seasons,
    selectedSeasonId,
    currentUser,
    callPlayer,
    importPlayers,
    isLoadingData,
    isLoggedIn,
  } = useAuction();

  useEffect(() => {
    if (!isLoadingData && !isLoggedIn) {
      router.replace('/login');
    }
  }, [isLoadingData, isLoggedIn, router]);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedRole, setSelectedRole] = useState<PlayerRole | 'ALL'>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<'ALL' | 'FREE' | 'BOUGHT'>('ALL');
  const [selectedClub, setSelectedClub] = useState<string>('ALL');
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [importNotice, setImportNotice] = useState<{ count: number; error?: string } | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [localListoneInfo, setLocalListoneInfo] = useState<{
    fileName: string;
    totalParsed: number;
    players: any[];
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Determina la stagione attiva (is_current)
  const activeSeasonId = useMemo(() => {
    return seasons.find((s) => s.is_current)?.id || selectedSeasonId || '2026-2027';
  }, [seasons, selectedSeasonId]);

  const currentSeasonRoster = useMemo(() => {
    if (!activeSeasonId) return roster;
    return roster.filter((r) => r.season_id === activeSeasonId);
  }, [roster, activeSeasonId]);

  // Controlla la presenza del file Quotazioni locale nel progetto
  useEffect(() => {
    async function checkLocalListone() {
      try {
        const res = await fetch('/api/import-local-listone');
        const data = await res.json();
        if (data.success && data.players && data.players.length > 0) {
          setLocalListoneInfo(data);
        }
      } catch {
        // Ignora silenziosamente
      }
    }
    checkLocalListone();
  }, []);

  const handleImportLocalListone = async () => {
    if (!localListoneInfo) return;
    try {
      setIsImporting(true);
      setImportNotice(null);
      const importedCount = await importPlayers(localListoneInfo.players);
      setImportNotice({ count: importedCount });
    } catch (err: any) {
      setImportNotice({
        count: 0,
        error: err.message || 'Errore durante il caricamento del listone locale.',
      });
    } finally {
      setIsImporting(false);
    }
  };

  // Mappa dei calciatori acquistati (solo stagione corrente e non svincolati)
  const purchasedMap = useMemo(() => {
    const map = new Map<string, { teamName: string; price: number; session?: 'initial' | 'repair' }>();
    for (const r of currentSeasonRoster) {
      if (r.is_released) continue;
      const team = teams.find((t) => t.id === r.team_id);
      const teamName = team ? team.name : 'Squadra';
      const info = { teamName, price: r.price, session: r.session };
      if (r.player_id) map.set(r.player_id, info);
      map.set(r.player_name.toLowerCase().trim(), info);
    }
    return map;
  }, [currentSeasonRoster, teams]);

  // Mappa dei calciatori svincolati a gennaio nella stagione corrente
  const releasedMap = useMemo(() => {
    const map = new Map<string, { teamName: string; refund: number }>();
    for (const r of currentSeasonRoster) {
      if (!r.is_released) continue;
      const team = teams.find((t) => t.id === r.team_id);
      const teamName = team ? team.name : 'Squadra';
      const info = { teamName, refund: r.refund_amount || 0 };
      if (r.player_id) map.set(r.player_id, info);
      map.set(r.player_name.toLowerCase().trim(), info);
    }
    return map;
  }, [currentSeasonRoster, teams]);

  const isPlayerBought = useCallback(
    (player: Player) =>
      purchasedMap.has(player.id) || purchasedMap.has(player.name.toLowerCase().trim()),
    [purchasedMap]
  );

  // Conteggi complessivi sul listone caricato
  const globalCounts = useMemo(() => {
    let bought = 0;
    for (const p of players) {
      if (isPlayerBought(p)) bought += 1;
    }
    return {
      total: players.length,
      bought,
      free: players.length - bought,
    };
  }, [players, isPlayerBought]);

  // Lista di tutti i club unici di Serie A presenti nel listone
  const allClubs = useMemo(() => {
    const clubs = new Set<string>();
    players.forEach((p) => {
      if (p.team) clubs.add(p.team);
    });
    return Array.from(clubs).sort();
  }, [players]);

  // Gestione caricamento file Excel / CSV
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsImporting(true);
      setImportNotice(null);
      const result = await parsePlayerListFile(file);

      if (result.players.length === 0) {
        setImportNotice({
          count: 0,
          error: 'Nessun calciatore valido trovato nel file. Verifica il formato delle colonne (Ruolo, Nome, Squadra, Quotazione).',
        });
        return;
      }

      const importedCount = await importPlayers(result.players);
      setImportNotice({ count: importedCount });
    } catch (err: any) {
      setImportNotice({ count: 0, error: err.message || 'Errore nel parsing del file.' });
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const normalizedSearch = searchTerm.toLowerCase().trim();

  const matchesSearchTerm = useCallback(
    (player: Player) => {
      if (!normalizedSearch) return true;
      return (
        player.name.toLowerCase().includes(normalizedSearch) ||
        player.team.toLowerCase().includes(normalizedSearch)
      );
    },
    [normalizedSearch]
  );

  // Conteggi dinamici per Stato (rispettando ricerca, club e ruolo)
  const playersBeforeStatus = useMemo(() => {
    return players.filter((player) => {
      if (selectedRole !== 'ALL' && player.role !== selectedRole) return false;
      if (selectedClub !== 'ALL' && player.team !== selectedClub) return false;
      return matchesSearchTerm(player);
    });
  }, [players, selectedRole, selectedClub, matchesSearchTerm]);

  const statusCounts = useMemo(() => {
    let bought = 0;
    for (const p of playersBeforeStatus) {
      if (isPlayerBought(p)) bought += 1;
    }
    return {
      ALL: playersBeforeStatus.length,
      FREE: playersBeforeStatus.length - bought,
      BOUGHT: bought,
    };
  }, [playersBeforeStatus, isPlayerBought]);

  // Conteggi dinamici per Ruolo (rispettando ricerca, club e stato)
  const roleCounts = useMemo(() => {
    const counts: Record<'ALL' | PlayerRole, number> = {
      ALL: 0,
      P: 0,
      D: 0,
      C: 0,
      A: 0,
    };

    for (const player of players) {
      if (selectedClub !== 'ALL' && player.team !== selectedClub) continue;
      if (!matchesSearchTerm(player)) continue;
      const bought = isPlayerBought(player);
      if (selectedStatus === 'FREE' && bought) continue;
      if (selectedStatus === 'BOUGHT' && !bought) continue;

      counts.ALL += 1;
      counts[player.role] += 1;
    }

    return counts;
  }, [players, selectedClub, selectedStatus, matchesSearchTerm, isPlayerBought]);

  // Conteggi dinamici per Club (rispettando ricerca, ruolo e stato)
  const clubCounts = useMemo(() => {
    const map = new Map<string, number>();
    let total = 0;

    for (const player of players) {
      if (selectedRole !== 'ALL' && player.role !== selectedRole) continue;
      if (!matchesSearchTerm(player)) continue;
      const bought = isPlayerBought(player);
      if (selectedStatus === 'FREE' && bought) continue;
      if (selectedStatus === 'BOUGHT' && !bought) continue;

      total += 1;
      if (player.team) {
        map.set(player.team, (map.get(player.team) || 0) + 1);
      }
    }

    return { map, total };
  }, [players, selectedRole, selectedStatus, matchesSearchTerm, isPlayerBought]);

  // Filtraggio finale lista calciatori
  const filteredPlayers = useMemo(() => {
    if (selectedStatus === 'ALL') return playersBeforeStatus;
    return playersBeforeStatus.filter((player) => {
      const bought = isPlayerBought(player);
      return selectedStatus === 'FREE' ? !bought : bought;
    });
  }, [playersBeforeStatus, selectedStatus, isPlayerBought]);

  const filteredBreakdown = useMemo(() => {
    let bought = 0;
    for (const p of filteredPlayers) {
      if (isPlayerBought(p)) bought += 1;
    }
    return {
      bought,
      free: filteredPlayers.length - bought,
    };
  }, [filteredPlayers, isPlayerBought]);

  const hasActiveFilters = Boolean(
    normalizedSearch || selectedClub !== 'ALL' || selectedRole !== 'ALL' || selectedStatus !== 'ALL'
  );

  const resetFilters = () => {
    setSearchTerm('');
    setSelectedClub('ALL');
    setSelectedRole('ALL');
    setSelectedStatus('ALL');
  };

  if (isLoadingData || !isLoggedIn) {
    return <ListoneSkeleton />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-indigo-400" />
            Listone Calciatori Serie A
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
            {globalCounts.total} calciatori caricati · {globalCounts.bought} in rosa ·{' '}
            <span className="text-emerald-400 font-semibold">{globalCounts.free} svincolati / liberi</span>
          </p>
        </div>

        {/* Azioni Admin: Caricamento File & Aggiunta Manuale */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {currentUser.isAdmin && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileUpload}
                className="hidden"
                id="excel-file-input"
              />

              {localListoneInfo && (
                <button
                  onClick={handleImportLocalListone}
                  disabled={isImporting}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 transition-all"
                  title={`Importa il file locale ${localListoneInfo.fileName} (${localListoneInfo.totalParsed} calciatori)`}
                >
                  <Sparkles className="h-4 w-4 text-emerald-400" />
                  <span className="hidden sm:inline">Importa Listone Ufficiale ({localListoneInfo.totalParsed})</span>
                  <span className="sm:hidden">Quotazioni ({localListoneInfo.totalParsed})</span>
                </button>
              )}

              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={isImporting}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
                title="Carica file Excel o CSV delle quotazioni ufficiali Fantacalcio.it"
              >
                <FileSpreadsheet className="h-4 w-4 text-slate-400" />
                <span>{isImporting ? 'Caricamento...' : 'Carica File'}</span>
              </button>

              <button
                onClick={() => setIsManualModalOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/30 transition-transform active:scale-95"
              >
                <PlusCircle className="h-4 w-4" />
                <span>+ Calciatore Manuale</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Banner File Locale Rilevato nel Progetto */}
      {currentUser.isAdmin && localListoneInfo && !importNotice && (
        <div className="p-3 sm:p-4 rounded-2xl border border-indigo-500/30 bg-gradient-to-r from-indigo-950/40 via-slate-900/60 to-slate-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-lg animate-in fade-in-50">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-5 w-5 text-indigo-400 shrink-0" />
            <div>
              <p className="font-semibold text-white">
                Rilevato file listone ufficiale: <span className="text-indigo-300 font-mono">{localListoneInfo.fileName}</span>
              </p>
              <p className="text-slate-400 text-[11px] mt-0.5">
                Contiene {localListoneInfo.totalParsed} calciatori con ruoli, squadre e quotazioni aggiornate per la stagione 2026/2027.
              </p>
            </div>
          </div>
          <button
            onClick={handleImportLocalListone}
            disabled={isImporting}
            className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/30 transition-all active:scale-95 shrink-0"
          >
            <Sparkles className="h-4 w-4" />
            <span>{isImporting ? 'Importazione in corso...' : 'Importa come Listone'}</span>
          </button>
        </div>
      )}

      {/* Avviso Esito Importazione File */}
      {importNotice && (
        <div
          className={`p-3 rounded-2xl border text-xs flex items-center justify-between animate-in fade-in-50 ${
            importNotice.error
              ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
              : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {importNotice.error ? (
              <AlertCircle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>
              {importNotice.error ||
                `Importazione completata con successo! Aggiunti ${importNotice.count} nuovi calciatori.`}
            </span>
          </div>
          <button
            onClick={() => setImportNotice(null)}
            className="text-xs opacity-75 hover:opacity-100 ml-2"
          >
            ✕
          </button>
        </div>
      )}

      {/* Barra Filtri e Ricerca */}
      <div className="rounded-2xl border border-slate-800 bg-[#0e1628] p-3 sm:p-4 space-y-3 shadow-lg">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          {/* Ricerca Testo */}
          <div className="sm:col-span-7 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cerca per nome o club (es. Vlahovic, Inter)..."
              className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm rounded-xl border border-slate-700 bg-slate-900 text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs"
              >
                ✕
              </button>
            )}
          </div>

          {/* Filtro Squadra Club Serie A */}
          <div className="sm:col-span-5">
            <select
              value={selectedClub}
              onChange={(e) => setSelectedClub(e.target.value)}
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-700 bg-slate-900 text-white focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">Tutti i Club Serie A ({clubCounts.total})</option>
              {allClubs.map((club) => (
                <option key={club} value={club}>
                  {club} ({clubCounts.map.get(club) || 0})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Filtri Ruolo & Filtri Stato Calciatore */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-2 border-t border-slate-800/80">
          {/* Filtri Ruolo (P, D, C, A) */}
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
                        ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                        : `${badge?.bg} ${badge?.text} border ${badge?.border}`
                      : 'bg-slate-850 border border-slate-750 text-slate-300 hover:text-white'
                  }`}
                >
                  <span>{isAll ? 'Tutti i Ruoli' : `${r} - ${badge?.label}`}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-semibold ${
                      isSelected
                        ? 'bg-black/25 text-current'
                        : 'bg-slate-900/90 text-slate-400 border border-slate-700/70'
                    }`}
                  >
                    {roleCounts[r]}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Filtro Stato Svincolati / In Rosa */}
          <div className="flex items-center gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800 self-start sm:self-auto overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => setSelectedStatus('ALL')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 transition-all ${
                selectedStatus === 'ALL'
                  ? 'bg-slate-750 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <span>Tutti</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-950/70 border border-slate-700 text-slate-300">
                {statusCounts.ALL}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedStatus('FREE')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 transition-all ${
                selectedStatus === 'FREE'
                  ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30'
                  : 'text-emerald-400 hover:text-emerald-300'
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span>Svincolati / Liberi</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-950/60 border border-emerald-500/30 text-emerald-300">
                {statusCounts.FREE}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedStatus('BOUGHT')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 transition-all ${
                selectedStatus === 'BOUGHT'
                  ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
                  : 'text-indigo-400 hover:text-indigo-300'
              }`}
            >
              <CheckCircle2 className="h-3 w-3" />
              <span>In Rosa</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-indigo-950/60 border border-indigo-500/30 text-indigo-300">
                {statusCounts.BOUGHT}
              </span>
            </button>
          </div>
        </div>

        {/* Riepilogo risultati filtrati sul totale */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-800/80 text-xs">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-400">
            <Filter className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
            <span>
              Mostrati{' '}
              <strong className={hasActiveFilters ? 'text-indigo-300' : 'text-white'}>
                {filteredPlayers.length}
              </strong>{' '}
              su <strong className="text-slate-200">{globalCounts.total}</strong> calciatori
              {hasActiveFilters && globalCounts.total > 0 && (
                <span className="ml-1 text-slate-500">
                  ({Math.round((filteredPlayers.length / globalCounts.total) * 100)}%)
                </span>
              )}
            </span>
            {selectedStatus === 'ALL' && (
              <>
                <span className="text-slate-600">·</span>
                <span className="text-emerald-400/90 font-medium">
                  {filteredBreakdown.free} svincolati
                </span>
                <span className="text-slate-600">·</span>
                <span className="text-indigo-300/90 font-medium">
                  {filteredBreakdown.bought} in rosa
                </span>
              </>
            )}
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



      {/* Tabella Calciatori */}
      <div className="rounded-3xl border border-slate-800 bg-[#0e1628] overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-900/80 text-slate-400 font-bold uppercase text-[11px] tracking-wider">
                <th className="py-3.5 px-4">Ruolo</th>
                <th className="py-3.5 px-4">Calciatore</th>
                <th className="py-3.5 px-4">Club Serie A</th>
                <th className="py-3.5 px-4 text-center">Quotazione</th>
                <th className="py-3.5 px-4">Stato Asta</th>
                {currentUser.isAdmin && <th className="py-3.5 px-4 text-right">Azione</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredPlayers.length === 0 ? (
                <tr>
                  <td colSpan={currentUser.isAdmin ? 6 : 5} className="py-12 text-center text-slate-400">
                    <div className="space-y-3">
                      <p>Nessun calciatore corrisponde ai filtri selezionati.</p>
                      {hasActiveFilters && (
                        <button
                          type="button"
                          onClick={resetFilters}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Resetta filtri</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredPlayers.map((player) => {
                  const purchasedInfo =
                    purchasedMap.get(player.id) ||
                    purchasedMap.get(player.name.toLowerCase().trim());
                  const releasedInfo =
                    !purchasedInfo
                      ? releasedMap.get(player.id) ||
                        releasedMap.get(player.name.toLowerCase().trim())
                      : undefined;
                  const isPurchased = Boolean(purchasedInfo);
                  const isRepairPurchased = purchasedInfo?.session === 'repair';
                  const badge = getRoleBadgeStyles(player.role);

                  return (
                    <tr
                      key={player.id}
                      className={`transition-colors ${
                        isRepairPurchased
                          ? 'bg-sky-950/25 hover:bg-sky-950/35'
                          : isPurchased
                          ? 'opacity-60 bg-slate-900/30 hover:bg-slate-850/50'
                          : 'hover:bg-slate-850/50'
                      }`}
                    >
                      {/* Ruolo */}
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-lg font-black text-xs border ${badge.bg} ${badge.text} ${badge.border}`}
                        >
                          {player.role}
                        </span>
                      </td>

                      {/* Nome */}
                      <td className="py-3 px-4 font-bold text-white">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span>{player.name}</span>
                          {isRepairPurchased && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded-md bg-sky-500/25 text-sky-200 border border-sky-400/45 font-bold">
                              ❄️ Gennaio
                            </span>
                          )}
                          {player.is_custom && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                              Manuale
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Club */}
                      <td className="py-3 px-4 text-slate-300 font-medium">{player.team}</td>

                      {/* Quotazione Base */}
                      <td className="py-3 px-4 text-center font-bold text-amber-400">
                        {player.initial_price} FM
                      </td>

                      {/* Stato Asta */}
                      <td className="py-3 px-4">
                        {isPurchased ? (
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                              isRepairPurchased
                                ? 'bg-sky-500/20 text-sky-200 border-sky-400/45'
                                : 'bg-indigo-500/10 text-indigo-300 border-indigo-500/20'
                            }`}
                          >
                            <CheckCircle2
                              className={`h-3.5 w-3.5 ${
                                isRepairPurchased ? 'text-sky-300' : 'text-indigo-400'
                              }`}
                            />
                            <span>
                              {isRepairPurchased ? '❄️ ' : ''}
                              {purchasedInfo?.teamName} ({purchasedInfo?.price} FM)
                            </span>
                          </span>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                              <span>Svincolato</span>
                            </span>
                            {releasedInfo && (
                              <span className="text-[10px] px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/25 font-medium">
                                Ex {releasedInfo.teamName} (Gen.)
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Azione Admin */}
                      {currentUser.isAdmin && (
                        <td className="py-3 px-4 text-right">
                          {!isPurchased && (
                            <Link
                              href={`/?player=${encodeURIComponent(player.name)}`}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/30 transition-transform active:scale-95"
                            >
                              <PlusCircle className="h-3.5 w-3.5" />
                              <span>Assegna</span>
                            </Link>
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

      {/* Modale Inserimento Calciatore Manuale */}
      <ManualPlayerModal
        isOpen={isManualModalOpen}
        onClose={() => setIsManualModalOpen(false)}
        onPlayerCreated={(p) => {
          setSelectedRole(p.role);
          setSearchTerm(p.name);
        }}
      />
    </div>
  );
}
