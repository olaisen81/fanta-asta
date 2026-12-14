'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  X,
  Shield,
  Users,
  Coins,
  UserMinus,
  Plus,
  Edit3,
  Trash2,
  Snowflake,
  ArrowDownLeft,
  ArrowUpRight,
  Undo2,
} from 'lucide-react';
import { Team, RosterPlayer, PlayerRole } from '../../lib/supabase/types';
import { getRoleBadgeStyles, formatCredits, formatManagerNames } from '../../lib/fantacalcio/calculator';
import { useAuction } from '../../context/auction-context';
import { SvincoloModal } from './repair-modal';
import { EditRosterPlayerModal } from './edit-roster-player-modal';
import { AddRosterPlayerModal } from './add-roster-player-modal';
import { DeleteRosterPlayerModal } from './delete-roster-player-modal';

interface TeamRosterModalProps {
  teamId: string | null;
  onClose: () => void;
}

export function TeamRosterModal({ teamId, onClose }: TeamRosterModalProps) {
  const {
    teams,
    roster,
    seasons,
    selectedSeasonId,
    teamsStats,
    currentUser,
    restoreReleasedPlayer,
  } = useAuction();
  const [svincoloTarget, setSvincoloTarget] = useState<RosterPlayer | null>(null);
  const [editingPlayer, setEditingPlayer] = useState<RosterPlayer | null>(null);
  const [deletingPlayer, setDeletingPlayer] = useState<RosterPlayer | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  if (!teamId) return null;

  const team = teams.find((t) => t.id === teamId);
  const stats = teamsStats.find((s) => s.team.id === teamId);
  if (!team || !stats) return null;

  const activeSeasonId =
    seasons.find((s) => s.is_current)?.id || selectedSeasonId || '2026-2027';

  const teamRoster = roster.filter(
    (r) =>
      r.team_id === teamId &&
      (!r.season_id || r.season_id === activeSeasonId)
  );
  const releasedPlayers = teamRoster.filter((r) => r.is_released);
  const repairAcquiredPlayers = teamRoster.filter(
    (r) => r.session === 'repair' && !r.is_released
  );

  const handleRestoreReleased = async (rosterPlayerId: string) => {
    try {
      setRestoringId(rosterPlayerId);
      setRestoreError(null);
      const res = await restoreReleasedPlayer(rosterPlayerId);
      if (!res.success && res.error) {
        setRestoreError(res.error);
      }
    } finally {
      setRestoringId(null);
    }
  };

  const roles: PlayerRole[] = ['P', 'D', 'C', 'A'];

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-in fade-in-50">
        <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl border border-slate-700 bg-[#0f172a] shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-800 p-4 sm:p-5 bg-slate-900/80">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg sm:text-xl font-black text-white">{team.name}</h2>
                <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-medium">
                  {formatManagerNames(team)}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 sm:gap-3 text-xs text-slate-400">
                <span className="text-amber-400 font-bold">{stats.remaining} FM residui</span>
                <span>·</span>
                <span className="text-slate-300">{stats.spent} FM spesi</span>
                {stats.refunds > 0 && (
                  <>
                    <span>·</span>
                    <span className="text-emerald-400 font-semibold">+{stats.refunds} FM rimborsi</span>
                  </>
                )}
                {stats.bonusCredits > 0 && (
                  <>
                    <span>·</span>
                    <span className="text-sky-400 font-semibold">+{stats.bonusCredits} FM bonus</span>
                  </>
                )}
                <span>·</span>
                <span>
                  {stats.playersCount}/{stats.roleMax.P + stats.roleMax.D + stats.roleMax.C + stats.roleMax.A} slot (Max bid: {stats.maxBid} FM)
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {currentUser.isAdmin && (
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 text-xs font-bold transition-colors"
                  title={`Aggiungi un calciatore a ${team.name}`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Aggiungi</span>
                </button>
              )}

              <button
                onClick={onClose}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Content con ruoli */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {roles.map((role) => {
              const activeRolePlayers = teamRoster.filter((r) => r.role === role && !r.is_released);
              const badge = getRoleBadgeStyles(role);
              const maxSlot = stats.roleMax[role];
              const currentCount = activeRolePlayers.length;
              const spentInRole = stats.roleSpent[role];

              return (
                <div
                  key={role}
                  className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-3 sm:p-4"
                >
                  <div className="flex items-center justify-between border-b border-slate-800/80 pb-2 mb-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-6 w-6 rounded-lg font-black text-xs flex items-center justify-center border ${badge.bg} ${badge.text} ${badge.border}`}
                      >
                        {role}
                      </span>
                      <span className="font-bold text-sm text-white">{badge.label}</span>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                        {currentCount} / {maxSlot}
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-slate-400">
                      Spesa: <span className="text-amber-400 font-bold">{spentInRole} FM</span>
                    </span>
                  </div>

                  {activeRolePlayers.length === 0 ? (
                    <div className="py-2 text-center text-xs text-slate-500 italic">
                      Nessun {badge.label.toLowerCase()} in rosa
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {activeRolePlayers.map((p) => {
                        const isRepair = p.session === 'repair';
                        return (
                        <div
                          key={p.id}
                          className={`flex items-center justify-between p-2 rounded-xl border text-xs transition-all ${
                            isRepair
                              ? 'bg-sky-950/45 border-sky-400/55 shadow-sm shadow-sky-950/50 ring-1 ring-sky-400/20 hover:border-sky-300/75'
                              : 'bg-slate-950/80 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <div className="min-w-0 pr-2 flex-1">
                            <div className="font-bold text-white truncate flex items-center gap-1.5">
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

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-extrabold text-amber-400 text-sm">
                              {p.price} FM
                            </span>
                            {currentUser.isAdmin && (
                              <div className="flex items-center gap-1">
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
                                  onClick={() => setDeletingPlayer(p)}
                                  className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/15 transition-colors"
                                  title="Rimuovi dalla rosa"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSvincoloTarget(p)}
                                  className="p-1 rounded-lg text-slate-400 hover:text-sky-300 hover:bg-sky-500/15 transition-colors"
                                  title="Svincola calciatore a gennaio (recupero crediti e slot)"
                                >
                                  <UserMinus className="h-3.5 w-3.5" />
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

            {/* Riepilogo Movimenti Mercato di Gennaio (Usciti vs Entrati) */}
            {(releasedPlayers.length > 0 || repairAcquiredPlayers.length > 0) && (
              <div className="rounded-2xl border border-sky-500/35 bg-sky-950/15 p-3 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-500/25 pb-2">
                  <div className="flex items-center gap-2">
                    <Snowflake className="h-4 w-4 text-sky-400" />
                    <span className="font-bold text-xs text-sky-200">
                      Log Mercato di Gennaio ({releasedPlayers.length} usciti ·{' '}
                      {repairAcquiredPlayers.length} entrati)
                    </span>
                  </div>
                  <Link
                    href={`/mercato-gennaio?team=${encodeURIComponent(team.id)}`}
                    onClick={onClose}
                    className="text-[11px] font-semibold text-sky-400 hover:text-sky-300 hover:underline"
                  >
                    Apri log completo →
                  </Link>
                </div>

                {restoreError && (
                  <div className="p-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-[11px] text-rose-300">
                    {restoreError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Svincolati / Ceduti */}
                  <div className="rounded-xl border border-rose-500/25 bg-rose-950/15 p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-rose-300 flex items-center gap-1">
                        <ArrowUpRight className="h-3.5 w-3.5" />
                        Dati via ({releasedPlayers.length})
                      </span>
                      <span className="text-emerald-400">+{stats.refunds} FM</span>
                    </div>

                    {releasedPlayers.length === 0 ? (
                      <div className="text-[11px] text-slate-500 italic py-1">
                        Nessuno svincolo
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {releasedPlayers.map((p) => {
                          const badge = getRoleBadgeStyles(p.role);
                          return (
                            <div
                              key={p.id}
                              className="flex items-center justify-between gap-1.5 p-2 rounded-lg bg-slate-950/70 border border-rose-950/50 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`h-5 w-5 rounded font-bold text-[10px] flex items-center justify-center border shrink-0 ${badge.bg} ${badge.text} ${badge.border}`}
                                >
                                  {p.role}
                                </span>
                                <div className="min-w-0">
                                  <div className="font-medium text-rose-200 line-through truncate">
                                    {p.player_name}
                                  </div>
                                  <div className="text-[10px] text-slate-400">
                                    Pagato {p.price} FM · Rimborso{' '}
                                    <span className="text-emerald-400 font-semibold">
                                      +{p.refund_amount || 0} FM
                                    </span>
                                  </div>
                                </div>
                              </div>

                              {currentUser.isAdmin && (
                                <button
                                  type="button"
                                  disabled={restoringId === p.id}
                                  onClick={() => handleRestoreReleased(p.id)}
                                  className="p-1 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-amber-500/15 transition-colors shrink-0 disabled:opacity-40"
                                  title="Annulla svincolo e ripristina in rosa"
                                >
                                  <Undo2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Acquistati a Gennaio */}
                  <div className="rounded-xl border border-sky-500/35 bg-sky-950/25 p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-sky-300 flex items-center gap-1">
                        <ArrowDownLeft className="h-3.5 w-3.5" />
                        Acquistati ({repairAcquiredPlayers.length})
                      </span>
                      <span className="text-amber-400">
                        -{repairAcquiredPlayers.reduce((sum, p) => sum + p.price, 0)} FM
                      </span>
                    </div>

                    {repairAcquiredPlayers.length === 0 ? (
                      <div className="text-[11px] text-slate-500 italic py-1">
                        Nessun acquisto a gennaio
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {repairAcquiredPlayers.map((p) => {
                          const badge = getRoleBadgeStyles(p.role);
                          return (
                            <div
                              key={p.id}
                              className="flex items-center justify-between gap-1.5 p-2 rounded-lg bg-sky-950/45 border border-sky-500/35 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`h-5 w-5 rounded font-bold text-[10px] flex items-center justify-center border shrink-0 ${badge.bg} ${badge.text} ${badge.border}`}
                                >
                                  {p.role}
                                </span>
                                <div className="min-w-0">
                                  <div className="font-bold text-white truncate">
                                    {p.player_name}
                                  </div>
                                  <div className="text-[10px] text-sky-200/75 truncate">
                                    {p.serie_a_team}
                                  </div>
                                </div>
                              </div>
                              <span className="font-extrabold text-amber-400 shrink-0">
                                -{p.price} FM
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="border-t border-slate-800 p-3 bg-slate-900/90 text-right">
            <button
              onClick={onClose}
              className="px-4 py-1.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200"
            >
              Chiudi
            </button>
          </div>
        </div>
      </div>

      {/* Svincolo Modal */}
      {svincoloTarget && (
        <SvincoloModal
          player={svincoloTarget}
          onClose={() => setSvincoloTarget(null)}
        />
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
        initialTeamId={teamId}
        onClose={() => setIsAddModalOpen(false)}
      />

      {/* Modale Conferma Eliminazione Calciatore */}
      <DeleteRosterPlayerModal
        player={deletingPlayer}
        onClose={() => setDeletingPlayer(null)}
      />
    </>
  );
}

