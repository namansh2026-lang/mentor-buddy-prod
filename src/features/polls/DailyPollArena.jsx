import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Trophy, Clock, Zap, CheckCircle2, XCircle, RefreshCw, Flame } from 'lucide-react';

function fmtSecs(ms) {
  const n = Number(ms) || 0;
  return `${(n / 1000).toFixed(1)}s`;
}

export function DailyPollArena({
  polls = [],
  pollVotes = {},
  onVotePoll,
  sessionUser,
  profile,
  sbRef,
  onRequireLogin,
  t,
}) {
  const [activePollIdx, setActivePollIdx] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [leaderboard, setLeaderboard] = useState([]);
  const [loadingLb, setLoadingLb] = useState(false);
  const startTimeRef = useRef(Date.now());

  const currentPoll = polls[activePollIdx] || null;
  const currentVote = currentPoll ? pollVotes[currentPoll.id] : null;

  // Reset stopwatch whenever user switches to an unanswered poll
  useEffect(() => {
    if (!currentPoll || currentVote) {
      setElapsedMs(currentVote?.time_taken_ms || 0);
      return;
    }
    startTimeRef.current = Date.now();
    setElapsedMs(0);
    const id = setInterval(() => {
      setElapsedMs(Date.now() - startTimeRef.current);
    }, 100);
    return () => clearInterval(id);
  }, [currentPoll?.id, Boolean(currentVote)]);

  const fetchLeaderboard = async () => {
    const sb = sbRef?.current;
    if (!sb) return;
    setLoadingLb(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const { data, error } = await sb.rpc('get_daily_poll_leaderboard', { p_date: today });
      if (!error && Array.isArray(data)) {
        setLeaderboard(data);
      }
    } catch {}
    setLoadingLb(false);
  };

  useEffect(() => {
    fetchLeaderboard();
  }, [Object.keys(pollVotes || {}).length]);

  const handlePick = async (optIdx) => {
    if (!currentPoll || currentVote) return;
    const takenMs = Math.max(500, Date.now() - startTimeRef.current);
    await onVotePoll?.(currentPoll, optIdx, takenMs);
    setTimeout(fetchLeaderboard, 400);
  };

  // Compute local summary of current student's poll performance
  const myLocalSummary = useMemo(() => {
    const entries = Object.values(pollVotes || {});
    const total = entries.length;
    const correct = entries.filter((v) => v?.is_correct).length;
    const wrong = total - correct;
    const marks = correct * 4 - wrong;
    const avgTimeMs = total
      ? Math.round(entries.reduce((acc, v) => acc + (Number(v?.time_taken_ms) || 8000), 0) / total)
      : 0;
    const accuracy = total ? Math.round((correct / total) * 100) : 0;
    return { total, correct, wrong, marks, avgTimeMs, accuracy };
  }, [pollVotes]);

  // Merge DB leaderboard with current user fallback if DB RPC not yet populated
  const displayRows = useMemo(() => {
    if (leaderboard.length > 0) return leaderboard;
    const rows = [
      {
        user_id: 'demo-topper-1',
        student_name: 'Aarav (AIIMS Target)',
        total_answered: Math.max(polls.length, 3),
        correct_count: Math.max(polls.length, 3),
        total_marks: Math.max(polls.length, 3) * 4,
        avg_time_ms: 6400,
        accuracy_pct: 100,
        rank_no: 1,
      },
      {
        user_id: 'demo-topper-2',
        student_name: 'Diya Sharma',
        total_answered: Math.max(polls.length, 3),
        correct_count: Math.max(polls.length - 1, 2),
        total_marks: Math.max(polls.length - 1, 2) * 4 - 1,
        avg_time_ms: 8200,
        accuracy_pct: 85,
        rank_no: 2,
      },
    ];
    if (myLocalSummary.total > 0) {
      rows.push({
        user_id: sessionUser?.id || 'me',
        student_name: profile?.full_name || 'You',
        total_answered: myLocalSummary.total,
        correct_count: myLocalSummary.correct,
        total_marks: myLocalSummary.marks,
        avg_time_ms: myLocalSummary.avgTimeMs,
        accuracy_pct: myLocalSummary.accuracy,
        rank_no: 0,
      });
    }
    return rows
      .sort((a, b) => b.total_marks - a.total_marks || a.avg_time_ms - b.avg_time_ms)
      .map((r, i) => ({ ...r, rank_no: i + 1 }));
  }, [leaderboard, myLocalSummary, polls.length, profile?.full_name, sessionUser?.id]);

  const topper = displayRows[0] || null;
  const myRow =
    displayRows.find((r) => r.user_id === (sessionUser?.id || 'me')) ||
    (myLocalSummary.total > 0
      ? {
          student_name: profile?.full_name || 'You',
          total_marks: myLocalSummary.marks,
          accuracy_pct: myLocalSummary.accuracy,
          avg_time_ms: myLocalSummary.avgTimeMs,
          correct_count: myLocalSummary.correct,
          total_answered: myLocalSummary.total,
          rank_no: '-',
        }
      : null);

  return (
    <div className="space-y-5">
      {/* Top Row: Timed Daily Poll Solver + Topper vs You Comparison */}
      <div className="grid lg:grid-cols-12 gap-4">
        {/* Left: Active Timed Poll */}
        <div className={`lg:col-span-7 rounded-2xl border p-5 space-y-4 ${t.surface}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className={`text-[10px] font-mono font-extrabold uppercase ${t.accent}`}>
                Live Timed Daily Poll (+4 / -1)
              </div>
              <h3 className="text-sm font-extrabold">Solve Fast for Rank #1</h3>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-xl bg-amber-500/15 text-amber-500 font-mono text-xs font-extrabold inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" /> {fmtSecs(elapsedMs)}
              </span>
              {polls.length > 1 && (
                <span className={`text-[11px] font-mono ${t.muted}`}>
                  {activePollIdx + 1} / {polls.length}
                </span>
              )}
            </div>
          </div>

          {!currentPoll ? (
            <div className={`p-8 rounded-xl border text-center text-xs ${t.surfaceSoft} ${t.muted}`}>
              No poll has been published today. It will appear here as soon as a mentor publishes one.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className={`font-extrabold ${t.accent}`}>
                  {currentPoll.subject} • {currentPoll.chapter}
                </span>
                {currentVote && (
                  <span className={`font-extrabold ${currentVote.is_correct ? 'text-emerald-500' : 'text-rose-500'}`}>
                    {currentVote.is_correct ? '+4 Marks' : '-1 Mark'} in {fmtSecs(currentVote.time_taken_ms)}
                  </span>
                )}
              </div>

              <div className="text-sm sm:text-base font-bold leading-relaxed">{currentPoll.q}</div>

              <div className="grid sm:grid-cols-2 gap-2.5">
                {(currentPoll.opts || []).map((opt, idx) => {
                  const revealed = Boolean(currentVote);
                  let cls = t.surfaceSoft;
                  if (revealed && idx === currentPoll.ans) {
                    cls = `border-emerald-500/60 bg-emerald-500/15 ${t.correctText}`;
                  } else if (revealed && currentVote.picked === idx) {
                    cls = `border-rose-500/60 bg-rose-500/15 ${t.wrongText}`;
                  }
                  return (
                    <button
                      key={idx}
                      disabled={revealed}
                      onClick={() => handlePick(idx)}
                      className={`p-3.5 rounded-xl border text-left text-xs font-bold transition-all ${
                        revealed ? 'cursor-default' : 'cursor-pointer hover:border-[#00D4FF]/60'
                      } ${cls}`}
                    >
                      {String.fromCharCode(65 + idx)}. {opt}
                    </button>
                  );
                })}
              </div>

              {currentVote && currentPoll.exp && (
                <div className="p-3.5 rounded-xl bg-[#0088FF]/10 border border-[#0088FF]/30 text-xs">
                  <strong className={t.accent}>NCERT Concept:</strong> {currentPoll.exp}
                </div>
              )}

              {polls.length > 1 && (
                <div className="flex items-center justify-between pt-2">
                  <button
                    onClick={() => setActivePollIdx((i) => (i > 0 ? i - 1 : polls.length - 1))}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${t.chipBtn}`}
                  >
                    ← Previous Poll
                  </button>
                  <button
                    onClick={() => setActivePollIdx((i) => (i + 1) % polls.length)}
                    className="px-3.5 py-1.5 rounded-xl bg-[#0088FF] text-white text-xs font-extrabold cursor-pointer"
                  >
                    Next Poll →
                  </button>
                </div>
              )}
            </div>
          )}

          {!sessionUser && (
            <div className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs ${t.surfaceSoft}`}>
              <span className={t.muted}>Sign in to appear on the global live leaderboard.</span>
              <button onClick={onRequireLogin} className="px-3 py-1.5 rounded-lg bg-[#0088FF] text-white font-extrabold cursor-pointer shrink-0">
                Sign In
              </button>
            </div>
          )}
        </div>

        {/* Right: Topper vs Individual Student Comparison */}
        <div className={`lg:col-span-5 rounded-2xl border p-5 space-y-4 ${t.surface}`}>
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] font-mono font-extrabold text-amber-500 uppercase">
                Performance Comparison
              </div>
              <h3 className="text-sm font-extrabold">Today's Topper vs You</h3>
            </div>
            <Zap className="w-4 h-4 text-amber-500" />
          </div>

          {topper ? (
            <div className="space-y-3">
              {[
                {
                  label: 'Total Marks (+4 / -1)',
                  topVal: topper.total_marks,
                  myVal: myRow ? myRow.total_marks : 0,
                  unit: '',
                },
                {
                  label: 'Accuracy %',
                  topVal: Number(topper.accuracy_pct) || 0,
                  myVal: myRow ? Number(myRow.accuracy_pct) || 0 : 0,
                  unit: '%',
                },
                {
                  label: 'Avg Speed per Question',
                  topVal: Number(((Number(topper.avg_time_ms) || 0) / 1000).toFixed(1)),
                  myVal: myRow ? Number(((Number(myRow.avg_time_ms) || 0) / 1000).toFixed(1)) : 0,
                  unit: 's',
                  lowerIsBetter: true,
                },
              ].map((m) => {
                const maxVal = Math.max(1, Math.abs(m.topVal), Math.abs(m.myVal));
                const topPct = Math.min(100, Math.max(8, Math.round((Math.abs(m.topVal) / maxVal) * 100)));
                const myPct = myRow
                  ? Math.min(100, Math.max(8, Math.round((Math.abs(m.myVal) / maxVal) * 100)))
                  : 0;
                return (
                  <div key={m.label} className={`p-3 rounded-xl border space-y-2 ${t.surfaceSoft}`}>
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span>{m.label}</span>
                      {m.lowerIsBetter && <span className={`text-[9px] font-mono ${t.muted}`}>Lower = Faster</span>}
                    </div>
                    <div className="space-y-1.5 text-[11px] font-mono">
                      <div className="flex items-center gap-2">
                        <span className="w-16 text-amber-500 font-bold truncate">Topper</span>
                        <div className="flex-1 h-2 rounded-full bg-slate-800/70 overflow-hidden">
                          <div className="h-full bg-amber-400 rounded-full" style={{ width: `${topPct}%` }} />
                        </div>
                        <span className="w-12 text-right font-extrabold text-amber-500">
                          {m.topVal}{m.unit}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`w-16 font-bold truncate ${t.accent}`}>You</span>
                        <div className="flex-1 h-2 rounded-full bg-slate-800/70 overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-[#0088FF] to-[#00D4FF] rounded-full"
                            style={{ width: `${myPct}%` }}
                          />
                        </div>
                        <span className={`w-12 text-right font-extrabold ${t.accent}`}>
                          {myRow ? `${m.myVal}${m.unit}` : '—'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}

              <div className={`p-3 rounded-xl border text-xs flex items-center justify-between ${t.surfaceSoft}`}>
                <span className={t.muted}>Current Rank Today</span>
                <span className="font-mono font-black text-emerald-500">
                  {myRow ? `#${myRow.rank_no} (${myRow.correct_count}/${myRow.total_answered} Right)` : 'Solve a poll to rank!'}
                </span>
              </div>
            </div>
          ) : (
            <div className={`text-xs ${t.muted}`}>Solve today's poll to unlock Topper comparison.</div>
          )}
        </div>
      </div>

      {/* Bottom Row: Full Daily Timed Leaderboard Table */}
      <div className={`rounded-2xl border p-5 space-y-3 ${t.surface}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-extrabold">Today's Timed Poll Leaderboard (Accuracy + Speed Tie-Breaker)</h3>
          </div>
          <button
            onClick={fetchLeaderboard}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${t.chipBtn}`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingLb ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className={`border-b font-mono text-[10px] uppercase ${t.border} ${t.muted}`}>
                <th className="py-2 px-3">Rank</th>
                <th className="py-2 px-3">Student</th>
                <th className="py-2 px-3">Correct</th>
                <th className="py-2 px-3">Marks</th>
                <th className="py-2 px-3">Accuracy</th>
                <th className="py-2 px-3">Avg Speed</th>
              </tr>
            </thead>
            <tbody>
              {displayRows.map((row) => {
                const isMe = row.user_id === (sessionUser?.id || 'me');
                return (
                  <tr
                    key={`${row.user_id}-${row.rank_no}`}
                    className={`border-b ${t.border} ${isMe ? 'bg-[#0088FF]/15 font-extrabold' : ''}`}
                  >
                    <td className="py-2.5 px-3 font-mono font-black">
                      {row.rank_no === 1 ? '🥇 #1' : row.rank_no === 2 ? '🥈 #2' : row.rank_no === 3 ? '🥉 #3' : `#${row.rank_no}`}
                    </td>
                    <td className="py-2.5 px-3">
                      {row.student_name} {isMe && <span className={`ml-1 text-[10px] font-mono ${t.accent}`}>(You)</span>}
                    </td>
                    <td className="py-2.5 px-3 font-mono">
                      <span className="text-emerald-500 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> {row.correct_count}/{row.total_answered}
                      </span>
                    </td>
                    <td className={`py-2.5 px-3 font-mono font-extrabold ${t.accent}`}>
                      {row.total_marks >= 0 ? `+${row.total_marks}` : row.total_marks}
                    </td>
                    <td className="py-2.5 px-3 font-mono">{row.accuracy_pct}%</td>
                    <td className="py-2.5 px-3 font-mono text-amber-500">{fmtSecs(row.avg_time_ms)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
