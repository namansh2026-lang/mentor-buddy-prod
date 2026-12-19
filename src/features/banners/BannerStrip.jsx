import React from 'react';
import { Sparkles, ArrowRight, Clock } from 'lucide-react';

const THEME_MAP = {
  cyan: 'from-[#0088FF]/20 via-[#00D4FF]/15 to-indigo-500/20 border-[#00D4FF]/40',
  emerald: 'from-emerald-500/20 via-teal-500/15 to-cyan-500/20 border-emerald-400/40',
  amber: 'from-amber-500/20 via-orange-500/15 to-rose-500/20 border-amber-400/40',
  violet: 'from-violet-500/20 via-fuchsia-500/15 to-[#0088FF]/20 border-violet-400/40',
};

export function BannerStrip({ banners = [], onNavigate, t }) {
  const now = Date.now();
  const activeBanners = (banners || [])
    .filter((b) => {
      if (b.is_active === false) return false;
      if (b.expires_at && new Date(b.expires_at).getTime() < now) return false;
      return true;
    })
    .sort((a, b) => (Number(a.priority) || 99) - (Number(b.priority) || 99));

  if (activeBanners.length === 0) return null;

  return (
    <div className="space-y-3">
      {activeBanners.map((b) => {
        const themeCls = THEME_MAP[b.bg_theme] || THEME_MAP.cyan;
        const isExternal = b.cta_tab && /^https?:\/\//i.test(b.cta_tab);
        return (
          <div
            key={b.id}
            className={`relative overflow-hidden rounded-2xl border bg-gradient-to-r p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${themeCls}`}
          >
            <div className="flex items-center gap-4 min-w-0">
              {b.image_url && (
                <img
                  src={b.image_url}
                  alt={b.title}
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover border border-white/15 shrink-0"
                />
              )}
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-[#00D4FF]/20 text-[#00D4FF] text-[10px] font-mono font-extrabold uppercase inline-flex items-center gap-1">
                    <Sparkles className="w-3 h-3" /> {b.badge_text || 'SPECIAL OFFER'}
                  </span>
                  {b.expires_at && (
                    <span className={`text-[10px] font-mono inline-flex items-center gap-1 ${t.muted}`}>
                      <Clock className="w-3 h-3" /> Ends {new Date(b.expires_at).toLocaleDateString()}
                    </span>
                  )}
                </div>
                <div className="text-sm sm:text-base font-black tracking-tight">{b.title}</div>
                {b.subtitle && <div className={`text-xs ${t.muted}`}>{b.subtitle}</div>}
              </div>
            </div>

            {b.cta_label && (
              isExternal ? (
                <a
                  href={b.cta_tab}
                  target="_blank"
                  rel="noreferrer"
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {b.cta_label} <ArrowRight className="w-3.5 h-3.5" />
                </a>
              ) : (
                <button
                  onClick={() => onNavigate?.(b.cta_tab || 'pricing')}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {b.cta_label} <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )
            )}
          </div>
        );
      })}
    </div>
  );
}
