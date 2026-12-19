import React, { useState } from 'react';
import { Sparkles, Edit3, Trash2, Eye, EyeOff, PlusCircle } from 'lucide-react';

const EMPTY_BANNER = {
  id: '',
  title: '',
  subtitle: '',
  badge_text: 'LIMITED OFFER',
  cta_label: 'Unlock Now',
  cta_tab: 'pricing',
  image_url: '',
  bg_theme: 'cyan',
  priority: 1,
  is_active: true,
  expires_at: '',
};

export function BannerManager({ banners = [], onSaveBanner, onToggleBanner, onDeleteBanner, t }) {
  const [form, setForm] = useState(EMPTY_BANNER);
  const [isEditing, setIsEditing] = useState(false);
  const [confirmDelId, setConfirmDelId] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    const payload = {
      ...form,
      title: form.title.trim(),
      subtitle: form.subtitle.trim(),
      badge_text: form.badge_text.trim() || 'SPECIAL OFFER',
      cta_label: form.cta_label.trim() || 'Explore Now',
      cta_tab: form.cta_tab.trim() || 'pricing',
      image_url: form.image_url.trim() || null,
      priority: Number(form.priority) || 1,
      expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
    };
    const ok = await onSaveBanner?.(payload, !isEditing);
    if (ok) {
      setForm(EMPTY_BANNER);
      setIsEditing(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-4">
      {/* Create / Edit Banner Form */}
      <form onSubmit={handleSubmit} className={`lg:col-span-5 rounded-2xl border p-5 space-y-3 ${t.surface}`}>
        <div className="flex items-center justify-between">
          <div>
            <span className={`text-[10px] font-mono font-extrabold uppercase ${t.accent}`}>
              Super Admin Exclusive
            </span>
            <h3 className="text-sm font-extrabold flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#00D4FF]" />
              {isEditing ? 'Edit Live Banner' : 'Create Dashboard Offer Banner'}
            </h3>
          </div>
          {isEditing && (
            <button
              type="button"
              onClick={() => {
                setForm(EMPTY_BANNER);
                setIsEditing(false);
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${t.chipBtn}`}
            >
              + New
            </button>
          )}
        </div>

        <input
          required
          value={form.title}
          onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
          placeholder="Banner Headline (e.g. NEET 2027 Grand Test Series @ ₹299!)"
          className={`w-full px-3 py-2 rounded-xl text-xs border ${t.input}`}
        />
        <textarea
          rows={2}
          value={form.subtitle}
          onChange={(e) => setForm((p) => ({ ...p, subtitle: e.target.value }))}
          placeholder="Subtitle / Offer details (e.g. Use mentor code for extra 15% OFF)"
          className={`w-full px-3 py-2 rounded-xl text-xs border ${t.input}`}
        />

        <div className="grid grid-cols-2 gap-2">
          <input
            value={form.badge_text}
            onChange={(e) => setForm((p) => ({ ...p, badge_text: e.target.value }))}
            placeholder="Badge (LIMITED OFFER)"
            className={`px-3 py-2 rounded-xl text-xs font-mono border ${t.input}`}
          />
          <input
            value={form.cta_label}
            onChange={(e) => setForm((p) => ({ ...p, cta_label: e.target.value }))}
            placeholder="Button Text (Unlock Now)"
            className={`px-3 py-2 rounded-xl text-xs border ${t.input}`}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <select
            value={form.cta_tab}
            onChange={(e) => setForm((p) => ({ ...p, cta_tab: e.target.value }))}
            className={`px-3 py-2 rounded-xl text-xs border ${t.input}`}
          >
            <option value="pricing">Open: Pricing & Bundles</option>
            <option value="cbt">Open: CBT Tests</option>
            <option value="mentors">Open: 1-on-1 Mentors</option>
            <option value="polls">Open: Daily Polls</option>
            <option value="notes">Open: NCERT & Pro Notes</option>
          </select>
          <select
            value={form.bg_theme}
            onChange={(e) => setForm((p) => ({ ...p, bg_theme: e.target.value }))}
            className={`px-3 py-2 rounded-xl text-xs border ${t.input}`}
          >
            <option value="cyan">Theme: Electric Blue</option>
            <option value="emerald">Theme: Emerald Glow</option>
            <option value="amber">Theme: Gold / Urgent</option>
            <option value="violet">Theme: Royal Violet</option>
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={`text-[10px] font-mono ${t.muted}`}>Priority (1 = top)</label>
            <input
              type="number"
              min={1}
              value={form.priority}
              onChange={(e) => setForm((p) => ({ ...p, priority: Number(e.target.value) }))}
              className={`w-full mt-1 px-3 py-2 rounded-xl text-xs font-mono border ${t.input}`}
            />
          </div>
          <div>
            <label className={`text-[10px] font-mono ${t.muted}`}>Expiry Date (Optional)</label>
            <input
              type="date"
              value={form.expires_at ? form.expires_at.slice(0, 10) : ''}
              onChange={(e) => setForm((p) => ({ ...p, expires_at: e.target.value }))}
              className={`w-full mt-1 px-3 py-2 rounded-xl text-xs font-mono border ${t.input}`}
            />
          </div>
        </div>

        <input
          value={form.image_url || ''}
          onChange={(e) => setForm((p) => ({ ...p, image_url: e.target.value }))}
          placeholder="Optional Banner Image URL (https://... or /logo.jpeg)"
          className={`w-full px-3 py-2 rounded-xl text-xs border ${t.input}`}
        />

        <label className={`flex items-center gap-2 text-xs font-bold px-3 py-2 rounded-xl border cursor-pointer ${t.surfaceSoft}`}>
          <input
            type="checkbox"
            checked={form.is_active !== false}
            onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))}
            className="accent-emerald-400"
          />
          <span>Publish Live on Student Dashboard immediately</span>
        </label>

        <button
          type="submit"
          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" />
          {isEditing ? 'Update Live Banner ✓' : 'Publish Offer Banner →'}
        </button>
      </form>

      {/* Active & Paused Banners List */}
      <div className={`lg:col-span-7 rounded-2xl border p-5 space-y-3 ${t.surface}`}>
        <h3 className="text-sm font-extrabold">Manage Dashboard Banners ({banners.length})</h3>
        {banners.length === 0 ? (
          <div className={`p-8 rounded-xl border text-center text-xs ${t.surfaceSoft} ${t.muted}`}>
            No offer banner is live yet. Use the form on the left to publish your first one.
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[480px] overflow-y-auto">
            {banners.map((b) => (
              <div
                key={b.id}
                className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${t.surfaceSoft}`}
              >
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-extrabold uppercase ${b.is_active !== false ? 'bg-emerald-500/20 text-emerald-500' : 'bg-slate-500/20 text-slate-400'}`}>
                      {b.is_active !== false ? 'LIVE' : 'PAUSED'}
                    </span>
                    <span className={`text-[10px] font-mono font-bold ${t.accent}`}>{b.badge_text}</span>
                    <span className={`text-[10px] font-mono ${t.muted}`}>Target: {b.cta_tab}</span>
                  </div>
                  <div className="font-extrabold truncate">{b.title}</div>
                  {b.subtitle && <div className={`text-[11px] truncate ${t.muted}`}>{b.subtitle}</div>}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleBanner?.(b)}
                    className={`px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${t.chipBtn}`}
                  >
                    {b.is_active !== false ? <><EyeOff className="w-3 h-3" /> Pause</> : <><Eye className="w-3 h-3" /> Live</>}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setForm({ ...EMPTY_BANNER, ...b, expires_at: b.expires_at || '' });
                      setIsEditing(true);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg bg-[#0088FF]/20 text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${t.accent}`}
                  >
                    <Edit3 className="w-3 h-3" /> Edit
                  </button>
                  {confirmDelId === b.id ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteBanner?.(b.id);
                          setConfirmDelId(null);
                        }}
                        className="px-2 py-1.5 rounded-lg bg-rose-500 text-white text-[10px] font-extrabold cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelId(null)}
                        className={`px-2 py-1.5 rounded-lg text-[10px] cursor-pointer ${t.chipBtn}`}
                      >
                        No
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelId(b.id)}
                      className="p-1.5 rounded-lg bg-rose-500/15 text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
