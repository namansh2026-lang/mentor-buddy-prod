import React, { useState, useMemo } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Flame, CheckCircle2, XCircle, Clock } from 'lucide-react';

function toIsoDate(d) {
  const dt = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function AcademicCalendar({
  solvedMap = {},
  pollVotes = {},
  checkins = [],
  dbDailyLogs = [],
  studySecs = 0,
  t,
}) {
  const todayIso = toIsoDate(new Date());
  const [viewMonth, setViewMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDate, setSelectedDate] = useState(todayIso);

  // Merge DB daily_study_logs + local solvedMap + pollVotes + checkins by YYYY-MM-DD
  const dayMap = useMemo(() => {
    const map = {};
    const ensure = (iso) => {
      if (!iso) return null;
      if (!map[iso]) {
        map[iso] = {
          date: iso,
          total: 0,
          correct: 0,
          wrong: 0,
          bio: 0,
          chem: 0,
          phy: 0,
          studySecs: 0,
          notes: [],
        };
      }
      return map[iso];
    };

    // 1. Seed from Supabase daily_study_logs
    (dbDailyLogs || []).forEach((row) => {
      const d = ensure(String(row.study_date || '').slice(0, 10));
      if (!d) return;
      d.total = Math.max(d.total, Number(row.total_solved) || 0);
      d.correct = Math.max(d.correct, Number(row.correct_count) || 0);
      d.wrong = Math.max(d.wrong, Number(row.wrong_count) || 0);
      d.bio = Math.max(d.bio, Number(row.bio_solved) || 0);
      d.chem = Math.max(d.chem, Number(row.chem_solved) || 0);
      d.phy = Math.max(d.phy, Number(row.phy_solved) || 0);
      d.studySecs = Math.max(d.studySecs, Number(row.study_seconds) || 0);
      if (row.daily_note) d.notes.push(row.daily_note);
    });

    // 2. Count local Q-Bank / PYQ solved items grouped by date
    const localCounts = {};
    Object.values(solvedMap || {}).forEach((item) => {
      const iso = toIsoDate(item?.at || Date.now());
      if (!iso) return;
      if (!localCounts[iso]) localCounts[iso] = { total: 0, correct: 0, wrong: 0, bio: 0, chem: 0, phy: 0 };
      localCounts[iso].total += 1;
      if (item.correct) localCounts[iso].correct += 1;
      else localCounts[iso].wrong += 1;
      const sub = String(item.subject || '').toLowerCase();
      if (sub.includes('bio')) localCounts[iso].bio += 1;
      else if (sub.includes('chem')) localCounts[iso].chem += 1;
      else if (sub.includes('phy')) localCounts[iso].phy += 1;
    });

    // 3. Add Daily Poll attempts grouped by date
    Object.values(pollVotes || {}).forEach((v) => {
      const iso = toIsoDate(v?.at || Date.now());
      if (!iso) return;
      if (!localCounts[iso]) localCounts[iso] = { total: 0, correct: 0, wrong: 0, bio: 0, chem: 0, phy: 0 };
      localCounts[iso].total += 1;
      if (v.is_correct) localCounts[iso].correct += 1;
      else localCounts[iso].wrong += 1;
      const sub = String(v.subject || '').toLowerCase();
      if (sub.includes('bio')) localCounts[iso].bio += 1;
      else if (sub.includes('chem')) localCounts[iso].chem += 1;
      else if (sub.includes('phy')) localCounts[iso].phy += 1;
    });

    Object.entries(localCounts).forEach(([iso, lc]) => {
      const d = ensure(iso);
      if (!d) return;
      d.total = Math.max(d.total, lc.total);
      d.correct = Math.max(d.correct, lc.correct);
      d.wrong = Math.max(d.wrong, lc.wrong);
      d.bio = Math.max(d.bio, lc.bio);
      d.chem = Math.max(d.chem, lc.chem);
      d.phy = Math.max(d.phy, lc.phy);
    });

    // 4. Add Daily Check-ins
    (checkins || []).forEach((c) => {
      const iso = c.isoDate || toIsoDate(c.id || Date.now());
      const d = ensure(iso);
      if (!d) return;
      d.total = Math.max(d.total, Number(c.qsDone) || 0);
      d.studySecs = Math.max(d.studySecs, (Number(c.hours) || 0) * 3600);
      if (c.note && !d.notes.includes(c.note)) d.notes.push(c.note);
    });

    // Add live study seconds to today
    const td = ensure(todayIso);
    if (td && studySecs > td.studySecs) td.studySecs = studySecs;

    return map;
  }, [solvedMap, pollVotes, checkins, dbDailyLogs, studySecs, todayIso]);

  // Calendar grid cells for current month
  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewMonth.year, viewMonth.month, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(viewMonth.year, viewMonth.month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < startWeekday; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${viewMonth.year}-${String(viewMonth.month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({ day, iso, stats: dayMap[iso] || null });
    }
    return cells;
  }, [viewMonth, dayMap]);

  const activeDayStats = dayMap[selectedDate] || {
    date: selectedDate,
    total: 0,
    correct: 0,
    wrong: 0,
    bio: 0,
    chem: 0,
    phy: 0,
    studySecs: 0,
    notes: [],
  };

  const netScore = activeDayStats.correct * 4 - activeDayStats.wrong;
  const accuracy = activeDayStats.total
    ? Math.round((activeDayStats.correct / activeDayStats.total) * 100)
    : 0;

  const shiftMonth = (delta) => {
    setViewMonth((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const handleDateJumpInput = (val) => {
    if (!val) return;
    setSelectedDate(val);
    const parts = val.split('-');
    if (parts.length === 3) {
      setViewMonth({ year: Number(parts[0]), month: Number(parts[1]) - 1 });
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-5">
      {/* Left: Monthly Interactive Calendar Heatmap */}
      <div className={`lg:col-span-7 rounded-2xl border p-5 space-y-4 ${t.surface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className={`text-[10px] font-mono font-extrabold uppercase ${t.accent}`}>
              Academic Tracker & Date Jump
            </div>
            <h3 className="text-sm font-extrabold flex items-center gap-1.5">
              <CalendarIcon className="w-4 h-4 text-[#00D4FF]" />
              {MONTHS[viewMonth.month]} {viewMonth.year}
            </h3>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => handleDateJumpInput(e.target.value)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-mono border ${t.input}`}
              title="Jump directly to any date"
            />
            <button onClick={() => shiftMonth(-1)} className={`p-2 rounded-xl cursor-pointer ${t.chipBtn}`}>
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                const now = new Date();
                setViewMonth({ year: now.getFullYear(), month: now.getMonth() });
                setSelectedDate(todayIso);
              }}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold cursor-pointer ${t.chipBtn}`}
            >
              Today
            </button>
            <button onClick={() => shiftMonth(1)} className={`p-2 rounded-xl cursor-pointer ${t.chipBtn}`}>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 gap-1.5 text-center">
          {WEEKDAYS.map((w) => (
            <div key={w} className={`text-[10px] font-mono font-bold uppercase py-1 ${t.muted}`}>
              {w}
            </div>
          ))}
        </div>

        {/* Dates Grid */}
        <div className="grid grid-cols-7 gap-1.5">
          {calendarCells.map((cell, idx) => {
            if (!cell) return <div key={`empty-${idx}`} className="h-14" />;
            const count = cell.stats?.total || 0;
            const isSelected = cell.iso === selectedDate;
            const isToday = cell.iso === todayIso;

            let heatCls = t.surfaceSoft;
            if (count >= 30) heatCls = 'bg-emerald-500/25 border-emerald-400/60';
            else if (count >= 10) heatCls = 'bg-[#00D4FF]/20 border-[#00D4FF]/50';
            else if (count > 0) heatCls = 'bg-[#0088FF]/15 border-[#0088FF]/40';

            return (
              <button
                key={cell.iso}
                onClick={() => setSelectedDate(cell.iso)}
                className={`h-14 rounded-xl border p-1.5 flex flex-col items-center justify-between transition-all cursor-pointer ${heatCls} ${
                  isSelected ? 'ring-2 ring-[#00D4FF] scale-[1.02]' : ''
                }`}
              >
                <span className={`text-xs font-mono font-bold ${isToday ? 'text-amber-400' : ''}`}>
                  {cell.day}
                </span>
                {count > 0 ? (
                  <span className="px-1.5 py-0.5 rounded bg-slate-950/60 text-[9px] font-mono font-extrabold text-[#00D4FF]">
                    {count} Qs
                  </span>
                ) : (
                  <span className={`text-[9px] font-mono opacity-40 ${t.muted}`}>—</span>
                )}
              </button>
            );
          })}
        </div>

        <div className={`flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono pt-1 ${t.muted}`}>
          <span>Click any date (or use Date Jump above) to inspect full daily activity.</span>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-[#0088FF]/40" /> 1–9 Qs</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-[#00D4FF]/50" /> 10–29 Qs</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-emerald-500/50" /> 30+ Qs</span>
          </div>
        </div>
      </div>

      {/* Right: Selected Date Detailed Report */}
      <div className={`lg:col-span-5 rounded-2xl border p-5 space-y-4 ${t.surface}`}>
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[10px] font-mono font-extrabold text-emerald-500 uppercase">
              Daily Breakdown
            </div>
            <h3 className="text-base font-black font-mono">{selectedDate}</h3>
          </div>
          <Flame className={`w-5 h-5 ${activeDayStats.total > 0 ? 'text-amber-500' : t.muted}`} />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className={`p-3.5 rounded-xl border ${t.surfaceSoft}`}>
            <div className={`text-[10px] font-mono uppercase ${t.muted}`}>Questions Solved</div>
            <div className={`text-2xl font-black font-mono mt-0.5 ${t.accent}`}>{activeDayStats.total}</div>
          </div>
          <div className={`p-3.5 rounded-xl border ${t.surfaceSoft}`}>
            <div className={`text-[10px] font-mono uppercase ${t.muted}`}>Net Score (+4/-1)</div>
            <div className="text-2xl font-black font-mono text-emerald-500 mt-0.5">
              {netScore >= 0 ? `+${netScore}` : netScore}
            </div>
          </div>
          <div className={`p-3.5 rounded-xl border ${t.surfaceSoft}`}>
            <div className={`text-[10px] font-mono uppercase ${t.muted}`}>Right vs Wrong</div>
            <div className="text-sm font-black font-mono mt-1 flex items-center gap-2">
              <span className="text-emerald-500 inline-flex items-center gap-0.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> {activeDayStats.correct}
              </span>
              <span className="text-rose-500 inline-flex items-center gap-0.5">
                <XCircle className="w-3.5 h-3.5" /> {activeDayStats.wrong}
              </span>
            </div>
          </div>
          <div className={`p-3.5 rounded-xl border ${t.surfaceSoft}`}>
            <div className={`text-[10px] font-mono uppercase ${t.muted}`}>Study Time</div>
            <div className="text-sm font-black font-mono text-amber-500 mt-1 inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {Math.floor(activeDayStats.studySecs / 3600)}h {String(Math.floor((activeDayStats.studySecs % 3600) / 60)).padStart(2, '0')}m
            </div>
          </div>
        </div>

        {/* Subject-wise Breakdown */}
        <div className={`p-4 rounded-xl border space-y-2.5 ${t.surfaceSoft}`}>
          <div className="flex items-center justify-between text-xs font-extrabold">
            <span>Subject-wise Solved</span>
            <span className="font-mono text-emerald-500">{accuracy}% Accuracy</span>
          </div>
          {[
            { name: 'Biology', val: activeDayStats.bio, color: 'bg-emerald-400' },
            { name: 'Chemistry', val: activeDayStats.chem, color: 'bg-amber-400' },
            { name: 'Physics', val: activeDayStats.phy, color: 'bg-[#00D4FF]' },
          ].map((s) => {
            const pct = activeDayStats.total ? Math.min(100, Math.round((s.val / activeDayStats.total) * 100)) : 0;
            return (
              <div key={s.name} className="space-y-1 text-[11px] font-mono">
                <div className="flex justify-between">
                  <span>{s.name}</span>
                  <span className="font-bold">{s.val} Qs</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-800/70 overflow-hidden">
                  <div className={`h-full rounded-full ${s.color}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>

        {/* Logged Check-in Notes for that Date */}
        <div className={`p-4 rounded-xl border space-y-2 ${t.surfaceSoft}`}>
          <div className="text-xs font-extrabold">Daily Notes / Check-ins</div>
          {activeDayStats.notes.length === 0 ? (
            <div className={`text-[11px] ${t.muted}`}>No check-in note was logged for this date.</div>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {activeDayStats.notes.map((n, i) => (
                <li key={i} className={`p-2 rounded-lg border ${t.surface}`}>• {n}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
