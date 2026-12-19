import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import QRCode from 'qrcode';
import { Calendar as CalendarIcon, BarChart3 } from 'lucide-react';
import {
  supabase,
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  TURNSTILE_SITE_KEY,
  SUPER_ADMIN_EMAIL,
} from './lib/supabase';
import { BannerStrip } from './features/banners/BannerStrip';
import { BannerManager } from './features/banners/BannerManager';
import { DailyPollArena } from './features/polls/DailyPollArena';
import { AcademicCalendar } from './features/calendar/AcademicCalendar';
import {
  Bell, BookOpen, Brain, Camera, CheckCircle2, Clock, Crown, Edit3, Eye, EyeOff,
  FileText, Flame, GraduationCap, Grid, LayoutDashboard, Lock, LogIn, LogOut, Mail,
  Megaphone, Menu, MessageSquare, Moon, Pin, Play, RefreshCw, Search, Shield, ShieldCheck,
  ShoppingBag, Sparkles, Sun, Trash2, Trophy, Upload, User, UserCheck, Users, X
} from 'lucide-react';

// ============================================================================
// 1. SUPABASE & ANTI-BOT CONFIGURATION
// ============================================================================
// Supabase URL, Anon Key, Turnstile & Owner Email imported from ./lib/supabase

const DEFAULT_SETTINGS = {
  upi_id: 'nikhil.sahu@superyes',
  payee_name: 'NIKHIL SAHU',
  whatsapp_phone: '916370448547',
  chapter_price: 9,
  test_price: 19,
  notes_bundle_price: 149,
  test_series_price: 299,
  mentorship_pro_price: 999,
};

let memoryStorageFallback = null;
function getSafeStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const testKey = '__mb_storage_probe__';
      window.localStorage.setItem(testKey, '1');
      window.localStorage.removeItem(testKey);
      return window.localStorage;
    }
  } catch {}
  if (!memoryStorageFallback) {
    const store = new Map();
    memoryStorageFallback = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); },
    };
  }
  return memoryStorageFallback;
}

function loadSupabaseClient() {
  return Promise.resolve(supabase);
}

let turnstileSdkPromise = null;
function loadTurnstileSdk() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!turnstileSdkPromise) {
    turnstileSdkPromise = new Promise((resolve) => {
      try {
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.onload = () => resolve(window.turnstile || null);
        script.onerror = () => {
          turnstileSdkPromise = null;
          resolve(null);
        };
        document.head.appendChild(script);
      } catch {
        turnstileSdkPromise = null;
        resolve(null);
      }
    });
  }
  return turnstileSdkPromise;
}

// ============================================================================
// 2. UTILITIES & HELPERS
// ============================================================================
const normEmail = (e) => String(e || '').trim().toLowerCase();

function loadStore(key, fallback) {
  try {
    const raw = getSafeStorage().getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (parsed === null || parsed === undefined) return fallback;
    if (Array.isArray(fallback) && !Array.isArray(parsed)) return fallback;
    if (
      typeof fallback === 'object' &&
      fallback !== null &&
      !Array.isArray(fallback) &&
      (typeof parsed !== 'object' || Array.isArray(parsed))
    ) {
      return fallback;
    }
    return parsed;
  } catch {
    return fallback;
  }
}

function saveStore(key, val) {
  try {
    getSafeStorage().setItem(key, JSON.stringify(val));
  } catch {}
}

// Safe clipboard copy (prevents unhandled promise rejections inside sandboxed iframes)
async function copyToClipboard(text) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function isLocalLikeId(id) {
  if (id === null || id === undefined || id === '') return true;
  const s = String(id);
  return s.startsWith('local-') || s.startsWith('poll-');
}

function getCountdownParts(targetMs, nowMs) {
  const diff = Math.max(0, targetMs - nowMs);
  const days = Math.floor(diff / 86400000);
  const hrs = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  return { days, hrs, mins, secs };
}

function getSundaysBetween(startMs, endMs) {
  if (endMs <= startMs) return 0;
  let count = 0;
  const d = new Date(startMs);
  d.setHours(0, 0, 0, 0);
  const end = new Date(endMs);
  while (d.getTime() <= end.getTime()) {
    if (d.getDay() === 0) count++;
    d.setDate(d.getDate() + 1);
  }
  return count;
}

function formatRoleLabel(role) {
  const r = String(role || 'student').toLowerCase();
  if (r === 'super_admin' || r === 'admin') return 'Admin';
  if (r === 'mentor') return 'Mentor';
  if (r === 'moderator') return 'Moderator';
  if (r === 'test_uploader') return 'Content Team';
  return 'Student';
}

// Compresses uploaded image into a crisp square JPEG Data URL (~20-40 KB)
function compressImageToDataUrl(file, maxSize = 320, quality = 0.82) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('No file selected.'));
    const mime = String(file.type || '').toLowerCase();
    const extOk = /\.(jpe?g|png|webp)$/i.test(file.name || '');
    if (mime && !/^image\/(jpeg|jpg|png|webp)$/i.test(mime)) {
      return reject(new Error('Please select a JPG, PNG, or WebP photo.'));
    }
    if (!mime && !extOk) {
      return reject(new Error('Please select a JPG, PNG, or WebP photo.'));
    }
    if (file.size > 6 * 1024 * 1024) {
      return reject(new Error('Image must be smaller than 6 MB.'));
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const side = Math.min(img.width, img.height);
          const sx = Math.floor((img.width - side) / 2);
          const sy = Math.floor((img.height - side) / 2);
          canvas.width = maxSize;
          canvas.height = maxSize;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, sx, sy, side, side, 0, 0, maxSize, maxSize);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch (err) {
          reject(err);
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// ============================================================================
// 3. SEED DATA (FREE DEMO CONTENT ONLY — PAID CONTENT LIVES IN DB RLS)
// ============================================================================
const FREE_DEMO_TEST = {
  id: 'free-demo-1',
  title: 'NEET 2027 Free Diagnostic Mini-Mock',
  pack: 'Free Diagnostic',
  duration: 20,
  isFree: true,
  questions: [
    {
      id: 'fd1',
      subject: 'Biology',
      chapter: 'Cell: The Unit of Life',
      q: 'Which organelle is responsible for packaging of materials to be delivered either to intra-cellular targets or secreted outside the cell?',
      opts: ['Smooth Endoplasmic Reticulum', 'Golgi Apparatus', 'Lysosome', 'Peroxisome'],
      ans: 1,
      exp: 'NCERT Class 11 Bio Ch. 8: Golgi apparatus performs the function of packaging materials and is the important site of formation of glycoproteins and glycolipids.',
    },
    {
      id: 'fd2',
      subject: 'Physics',
      chapter: 'Electrostatics',
      q: 'The electric field inside a uniformly charged thin spherical shell is:',
      opts: ['Constant and non-zero', 'Zero', 'Proportional to r', 'Inversely proportional to r²'],
      ans: 1,
      exp: 'By Gauss Law, enclosed charge inside a hollow conducting or uniformly charged thin spherical shell is zero, so E = 0 everywhere inside.',
    },
    {
      id: 'fd3',
      subject: 'Chemistry',
      chapter: 'Chemical Bonding',
      q: 'Which of the following molecules has a zero dipole moment?',
      opts: ['NH3', 'H2O', 'BF3', 'NF3'],
      ans: 2,
      exp: 'BF3 is trigonal planar and symmetrical; the resultant of any two B–F bond dipoles cancels the third, giving net μ = 0.',
    },
    {
      id: 'fd4',
      subject: 'Biology',
      chapter: 'Human Physiology',
      q: 'Which part of the human brain regulates respiration, cardiovascular reflexes, and gastric secretions?',
      opts: ['Cerebellum', 'Medulla oblongata', 'Hypothalamus', 'Pons'],
      ans: 1,
      exp: 'NCERT Class 11 Bio: Medulla contains centres which control respiration, cardiovascular reflexes and gastric secretions.',
    },
  ],
};

const FALLBACK_PRO_TESTS_CATALOG = [
  { id: 'pro-gt-01', title: 'All-India NEET 2027 Grand Test #01 (Full Syllabus)', pack: 'NEET Pro Test Series', duration: 180, question_count: 180, isFree: false },
  { id: 'pro-bio-01', title: 'NCERT Line-by-Line Biology Sprint #01 (Botany + Zoology)', pack: 'Biology High-Yield', duration: 90, question_count: 90, isFree: false },
  { id: 'pro-phy-01', title: 'Physics Mechanics & Electrodynamics Precision CBT', pack: 'Physics Rank Booster', duration: 60, question_count: 45, isFree: false },
];

const FREE_QBANK = [
  {
    id: 'fq1', subject: 'Biology', chapter: 'Molecular Basis of Inheritance', difficulty: 'Medium', isFree: true,
    q: 'During DNA replication in prokaryotes, which enzyme primarily catalyzes polymerization in the 5′ → 3′ direction?',
    opts: ['DNA polymerase I', 'DNA polymerase III', 'RNA primase', 'DNA ligase'],
    ans: 1, exp: 'DNA polymerase III is the main replicative enzyme in E. coli with high processivity in the 5′ → 3′ direction.',
  },
  {
    id: 'fq2', subject: 'Physics', chapter: 'Current Electricity', difficulty: 'Easy', isFree: true,
    q: 'A wire of resistance 16 Ω is melted and drawn into a wire of half its original length. What is its new resistance?',
    opts: ['4 Ω', '8 Ω', '16 Ω', '32 Ω'],
    ans: 0, exp: 'Volume stays constant, so R ∝ L². Halving length makes R′ = R / 4 = 16 / 4 = 4 Ω.',
  },
  {
    id: 'fq3', subject: 'Chemistry', chapter: 'Aldehydes & Ketones', difficulty: 'Medium', isFree: true,
    q: 'Which reagent distinguishes between propanal and propanone in a single test?',
    opts: ['2,4-DNP', 'Tollens reagent', 'NaHSO3', 'Lucas reagent'],
    ans: 1, exp: 'Propanal (aldehyde) gives a silver mirror with Tollens reagent, whereas propanone (ketone) does not.',
  },
];

const PYQS_DATA = [
  {
    id: 'pyq1', year: 2024, subject: 'Biology', chapter: 'Biotechnology',
    q: 'Which enzyme is used to break open fungal cells to release DNA along with other macromolecules?',
    opts: ['Lysozyme', 'Cellulase', 'Chitinase', 'Protease'],
    ans: 2, exp: 'NEET 2024: Fungal cell walls are made of chitin, so Chitinase is used (Lysozyme for bacteria, Cellulase for plants).',
  },
  {
    id: 'pyq2', year: 2023, subject: 'Physics', chapter: 'Semiconductors',
    q: 'In a full-wave rectifier with input AC frequency 50 Hz, what is the fundamental frequency of the output ripple?',
    opts: ['25 Hz', '50 Hz', '100 Hz', '200 Hz'],
    ans: 2, exp: 'NEET 2023: Full-wave rectifier doubles the ripple frequency: f_out = 2 × 50 Hz = 100 Hz.',
  },
  {
    id: 'pyq3', year: 2022, subject: 'Chemistry', chapter: 'Coordination Compounds',
    q: 'The IUPAC name of [Pt(NH3)2Cl(NO2)] is:',
    opts: ['Diamminechloridonitrito-N-platinum(II)', 'Diamminechloridonitroplatinum(IV)', 'Chloridodiamminenitritoplatinum(II)', 'Diamminechloridonitrito-O-platinum(II)'],
    ans: 0, exp: 'NEET 2022: Alphabetical order of ligands — diammine, chlorido, nitrito-N, followed by platinum(II).',
  },
];

const FREE_NOTES = [
  {
    id: 'fn1', subject: 'Biology', chapter: 'Plant Kingdom', isFree: true,
    title: 'Algae Classes (Chlorophyceae, Phaeophyceae, Rhodophyceae) — 1-Min Table',
    body: '• Chlorophyceae (Green): Chl a, b | Stored food: Starch | Cell wall: Cellulose\n• Phaeophyceae (Brown): Chl a, c, Fucoxanthin | Stored food: Mannitol & Laminarin | Cell wall: Cellulose + Algin\n• Rhodophyceae (Red): Chl a, d, Phycoerythrin | Stored food: Floridean starch | No flagellated stage.',
  },
  {
    id: 'fn2', subject: 'Physics', chapter: 'Modern Physics', isFree: true,
    title: 'Photoelectric Effect & De-Broglie High-Yield Formulas',
    body: '• Einstein Equation: K_max = hν − φ₀ = eV₀\n• Photon Energy Shortcut: E (eV) = 12400 / λ (Å)\n• De-Broglie for Electron accelerated by V volts: λ ≈ 12.27 / √V Å\n• Stopping potential depends on frequency, NOT intensity.',
  },
];

const FALLBACK_PAID_NOTES_CATALOG = [
  { id: 'pn-bio-1', subject: 'Biology', chapter: 'Genetics & Evolution', title: 'NEET 2027 High-Yield Genetics Formula & Pedigree Cheat-Sheet', isFree: false },
  { id: 'pn-chem-1', subject: 'Chemistry', chapter: 'Organic Named Reactions', title: 'All 42 NCERT Organic Named Reactions — Mechanism Map', isFree: false },
];

const INITIAL_POLLS = [
  {
    id: 'poll-1', subject: 'Biology', chapter: 'Anatomy of Flowering Plants',
    q: 'Which tissue transports water in angiosperms?',
    opts: ['Phloem', 'Xylem tracheids & vessels', 'Collenchyma', 'Sclerenchyma'],
    ans: 1, exp: 'NCERT: Tracheids and vessels are the main water transporting elements in angiosperms.',
  },
];

const MENTORS_LIST = [
  { id: 'm1', name: 'Dr. Aarav Sharma', email: 'aarav@mentorbuddy.in', college: 'AIIMS New Delhi', rank: 'AIR 47 • 710/720', specialty: 'Physics + Mock Strategy', bio: 'Helped 400+ NEET droppers jump from 520 to 670+ using error-log sprints.', slots: 4, call_price: 199, call_note: '30-min 1-on-1 Mock Analysis & Physics Roadmap', photo_url: '', is_active: true },
  { id: 'm2', name: 'Dr. Ananya Verma', email: 'ananya@mentorbuddy.in', college: 'MAMC Delhi', rank: 'AIR 118 • 705/720', specialty: 'NCERT Biology + Revision', bio: 'Line-by-line NCERT Bio mastery and active recall scheduling.', slots: 6, call_price: 149, call_note: '30-min NCERT Biology Sprint & Revision Plan', photo_url: '', is_active: true },
  { id: 'm3', name: 'Rohan Kulkarni', email: 'rohan@mentorbuddy.in', college: 'JIPMER Puducherry', rank: 'AIR 215 • 700/720', specialty: 'Organic & Physical Chem', bio: 'Mechanism-first Organic Chemistry and fast calculation drills.', slots: 3, call_price: 179, call_note: '30-min Organic Mechanism & Doubt Clearing Call', photo_url: '', is_active: true },
];

const NEET_TOPPERS = [
  { name: 'AIIMS Delhi Target (AIR < 50)', score: 710, accuracy: 96, bio: 355, chem: 175, phy: 180 },
  { name: 'Top Govt MBBS Safe (AIR < 2K)', score: 675, accuracy: 91, bio: 345, chem: 165, phy: 165 },
  { name: 'State Quota MBBS Cutoff', score: 635, accuracy: 85, bio: 330, chem: 155, phy: 150 },
];

// ============================================================================
// 4. ERROR BOUNDARY
// ============================================================================
class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMsg: '' };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, errorMsg: error?.message || 'Unexpected UI error.' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#070B14] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-rose-500/30 bg-slate-900 p-6 space-y-3 text-center">
            <div className="text-rose-400 font-extrabold text-base">Something went wrong</div>
            <p className="text-xs text-slate-400">{this.state.errorMsg}</p>
            <button
              onClick={() => this.setState({ hasError: false, errorMsg: '' })}
              className="px-4 py-2 rounded-xl bg-[#0088FF] text-white text-xs font-extrabold cursor-pointer"
            >
              Reload View
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ============================================================================
// 5. BRAND LOGO & CLOUDFLARE TURNSTILE WIDGET
// ============================================================================
function BrandLogo({ accentClass = 'text-[#00D4FF]' }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <img
        src="/logo.jpeg"
        alt="Mentor Buddy Logo"
        className="w-10 h-10 rounded-xl object-cover ring-1 ring-[#00D4FF]/50 shadow-lg shadow-[#0088FF]/30 shrink-0"
      />
      <div className="leading-tight">
        <div className="text-sm font-black tracking-tight">Mentor Buddy</div>
        <div className={`text-[10px] font-mono font-bold ${accentClass}`}>NEET MENTORSHIP</div>
      </div>
    </div>
  );
}

// Premium glowing ambient light frame around Mentor profile photos
function MentorPhotoAvatar({ photoUrl, name, size = 'md' }) {
  const initials = (name || 'M').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const boxCls = size === 'lg' ? 'w-20 h-20' : size === 'sm' ? 'w-12 h-12' : 'w-16 h-16';
  const textCls = size === 'lg' ? 'text-xl' : size === 'sm' ? 'text-sm' : 'text-lg';
  return (
    <div className={`relative shrink-0 group ${boxCls}`}>
      <div className="absolute -inset-1 rounded-2xl bg-gradient-to-tr from-[#0088FF] via-[#00D4FF] to-violet-500 opacity-75 blur-[5px] group-hover:opacity-100 group-hover:blur-[7px] transition-all duration-300 animate-pulse" />
      <div className="relative w-full h-full rounded-2xl p-[2.5px] bg-gradient-to-tr from-[#0088FF] via-[#00D4FF] to-violet-400 shadow-lg shadow-[#00D4FF]/25">
        {photoUrl ? (
          <img
            src={photoUrl}
            alt={name || 'Mentor'}
            className="w-full h-full rounded-[13px] object-cover bg-slate-950"
          />
        ) : (
          <div className={`w-full h-full rounded-[13px] bg-gradient-to-br from-[#0088FF] to-[#00D4FF] text-slate-950 font-black ${textCls} flex items-center justify-center`}>
            {initials}
          </div>
        )}
      </div>
    </div>
  );
}

function TurnstileWidget({ siteKey, theme = 'dark', resetSignal = 0, onToken }) {
  const boxRef = useRef(null);
  const widgetIdRef = useRef(null);
  const onTokenRef = useRef(onToken);

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;
    loadTurnstileSdk().then((ts) => {
      if (cancelled || !ts || !boxRef.current) return;
      try {
        if (widgetIdRef.current !== null) {
          ts.remove(widgetIdRef.current);
          widgetIdRef.current = null;
        }
        widgetIdRef.current = ts.render(boxRef.current, {
          sitekey: siteKey,
          theme,
          callback: (token) => onTokenRef.current?.(token),
          'expired-callback': () => onTokenRef.current?.(''),
          'error-callback': () => onTokenRef.current?.(''),
        });
      } catch {}
    }).catch(() => {});
    return () => {
      cancelled = true;
      if (widgetIdRef.current !== null && window.turnstile) {
        try { window.turnstile.remove(widgetIdRef.current); } catch {}
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, theme, resetSignal]);

  if (!siteKey) return null;
  return <div ref={boxRef} className="flex justify-center py-1" />;
}

// ============================================================================
// 6. MAIN APPLICATION
// ============================================================================
function MentorBuddyApp() {
  const sbRef = useRef(null);

  // Theme & Navigation
  const [dark, setDark] = useState(true);
  const [tab, setTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [adminSubTab, setAdminSubTab] = useState('approvals');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Auth & Profile
  const [sessionUser, setSessionUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [viewAsRole, setViewAsRole] = useState('actual');

  // Toast
  const [toast, setToast] = useState(null);
  const notify = useCallback((msg, type = 'info') => {
    setToast({ msg, type, id: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(id);
  }, [toast]);

  // Clear any stale legacy notification cache on first load
  useEffect(() => {
    try { getSafeStorage().removeItem('mb_announcements_v1'); } catch {}
  }, []);

  // Countdown tick
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Live Platform State
  const [settings, setSettings] = useState(() => ({
    ...DEFAULT_SETTINGS,
    ...loadStore('mb_settings_v2', DEFAULT_SETTINGS),
  }));
  const [studentAccess, setStudentAccess] = useState([]);
  const [myPayments, setMyPayments] = useState([]);
  const [paymentRequests, setPaymentRequests] = useState([]);
  const [allProfiles, setAllProfiles] = useState([]);
  const [coupons, setCoupons] = useState(() => loadStore('mb_coupons_v2', []));
  const [mentorCommissions, setMentorCommissions] = useState([]);
  const [polls, setPolls] = useState(INITIAL_POLLS);
  const [pollVotes, setPollVotes] = useState(() => loadStore('mb_poll_votes_v1', {}));
  const [banners, setBanners] = useState(() => loadStore('mb_banners_v1', [
    {
      id: 'default-banner-1',
      title: 'NEET 2027 Precision CBT & NCERT Notes Launch Offer',
      subtitle: 'Use any AIIMS/MAMC Mentor referral code for instant 15% OFF on bundles.',
      badge_text: 'LAUNCH OFFER',
      cta_label: 'Explore Bundles',
      cta_tab: 'pricing',
      image_url: '/logo.jpeg',
      bg_theme: 'cyan',
      priority: 1,
      is_active: true,
    },
  ]));
  const [dbDailyLogs, setDbDailyLogs] = useState([]);
  const [confirmPollDelId, setConfirmPollDelId] = useState(null);

  // Server-Gated Catalogs & Unlocked Rows
  const [proTestsCatalog, setProTestsCatalog] = useState(FALLBACK_PRO_TESTS_CATALOG);
  const [adminFullTests, setAdminFullTests] = useState([]);
  const [paidNotesCatalog, setPaidNotesCatalog] = useState(FALLBACK_PAID_NOTES_CATALOG);
  const [unlockedPaidQbank, setUnlockedPaidQbank] = useState([]);
  const [unlockedPaidNotes, setUnlockedPaidNotes] = useState([]);
  const [mentors, setMentors] = useState(MENTORS_LIST);

  // Notifications & Live Broadcasts (strictly loaded only after Sign In — zero hardcoded owner leaks)
  const [announcements, setAnnouncements] = useState([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [readNotifIds, setReadNotifIds] = useState(() => loadStore('mb_read_notifs_v2', []));

  // Student Progress & Mistake Notebook
  const [solvedMap, setSolvedMap] = useState(() => loadStore('mb_solved_v2', {}));
  const [mistakes, setMistakes] = useState(() => loadStore('mb_mistakes_v2', []));
  const [bookings, setBookings] = useState(() => loadStore('mb_bookings_v2', []));
  const [mentorInterests, setMentorInterests] = useState(() => loadStore('mb_mentor_interests_v1', []));
  const [checkins, setCheckins] = useState(() => loadStore('mb_checkins_v2', []));
  const [examHistory, setExamHistory] = useState(() => loadStore('mb_exam_hist_v2', []));
  const [studySecs, setStudySecs] = useState(() => loadStore('mb_study_secs_v1', 0));
  // Active CBT, Interest & Checkout Modals
  const [activeExam, setActiveExam] = useState(null);
  const [checkoutItem, setCheckoutItem] = useState(null);
  const [interestModalMentor, setInterestModalMentor] = useState(null);
  const [referralCode, setReferralCode] = useState('');

  // Capture ?ref=CODE from URL
  useEffect(() => {
    try {
      const searchStr = typeof window !== 'undefined' ? window.location?.search || '' : '';
      const params = new URLSearchParams(searchStr);
      const ref = (params.get('ref') || '').trim().toUpperCase();
      if (ref) {
        setReferralCode(ref);
        saveStore('mb_ref_code', ref);
      } else {
        const saved = loadStore('mb_ref_code', '');
        if (typeof saved === 'string' && saved) setReferralCode(saved);
      }
    } catch {}
  }, []);

  // Persist local student stats
  useEffect(() => saveStore('mb_solved_v2', solvedMap), [solvedMap]);
  useEffect(() => saveStore('mb_mistakes_v2', mistakes), [mistakes]);
  useEffect(() => saveStore('mb_bookings_v2', bookings), [bookings]);
  useEffect(() => saveStore('mb_mentor_interests_v1', mentorInterests), [mentorInterests]);
  useEffect(() => saveStore('mb_checkins_v2', checkins), [checkins]);
  useEffect(() => saveStore('mb_exam_hist_v2', examHistory), [examHistory]);
  useEffect(() => saveStore('mb_poll_votes_v1', pollVotes), [pollVotes]);
  useEffect(() => saveStore('mb_banners_v1', banners), [banners]);
  useEffect(() => saveStore('mb_read_notifs_v2', readNotifIds), [readNotifIds]);
  useEffect(() => saveStore('mb_study_secs_v1', studySecs), [studySecs]);

  // Live study / practice session timer (tracks active time spent solving)
  useEffect(() => {
    const tid = setInterval(() => setStudySecs((s) => s + 1), 1000);
    return () => clearInterval(tid);
  }, []);

  // Core Role & Access Flags
  const currentEmail = normEmail(sessionUser?.email || profile?.email || '');
  const actualRole = String(profile?.role || 'student').toLowerCase();
  const isOwner = actualRole === 'super_admin' && currentEmail === SUPER_ADMIN_EMAIL;
  const effectiveRole = isOwner && viewAsRole !== 'actual' ? viewAsRole : actualRole;
  const isStaffMember = ['super_admin', 'admin', 'mentor', 'moderator', 'test_uploader', 'content_editor'].includes(effectiveRole);
  const canDeletePolls = isOwner || ['super_admin', 'mentor', 'moderator'].includes(actualRole);
  const canPinNotifs = isOwner || ['super_admin', 'admin', 'mentor', 'moderator', 'test_uploader', 'content_editor'].includes(actualRole);

  const hasPaidAccess = useCallback((itemType, itemKey) => {
    if (isStaffMember) return true;
    const tier = String(profile?.tier || 'free').toLowerCase();
    if (tier === 'mentorship_pro') return true;
    if (itemType === 'note' && tier === 'notes_bundle') return true;
    if (itemType === 'test' && tier === 'test_series') return true;
    return (studentAccess || []).some((a) => {
      const tType = String(a?.item_type || '').toLowerCase();
      const tKey = String(a?.item_key || '').toLowerCase();
      if (tType === 'all') return true;
      if (tType === itemType && (tKey === 'all' || tKey === String(itemKey || '').toLowerCase())) return true;
      return false;
    });
  }, [isStaffMember, profile?.tier, studentAccess]);

  // Live Supabase Sync
  const syncLiveDb = useCallback(async (hasUserOverride = false, overrideUser = null) => {
    const sb = sbRef.current || (await loadSupabaseClient());
    if (!sb) return;
    sbRef.current = sb;

    let user = hasUserOverride ? overrideUser : null;
    if (!hasUserOverride) {
      try {
        const { data } = await sb.auth.getUser();
        user = data?.user || null;
      } catch {
        user = null;
      }
    }
    setSessionUser(user);

    // Public tables (mentors, settings, polls)
    try {
      const [mRes, sRes, pRes, bRes] = await Promise.all([
        sb.from('mentors').select('*').order('created_at', { ascending: false }),
        sb.from('platform_settings').select('*').eq('id', 1).maybeSingle(),
        sb.from('polls').select('*').order('created_at', { ascending: false }),
        sb.from('site_banners').select('*').order('priority', { ascending: true }),
      ]);
      if (Array.isArray(bRes?.data) && bRes.data.length > 0) setBanners(bRes.data);
      if (Array.isArray(mRes.data) && mRes.data.length > 0) setMentors(mRes.data);
      if (sRes.data) setSettings((prev) => ({ ...prev, ...sRes.data }));
      if (Array.isArray(pRes.data) && pRes.data.length > 0) {
        setPolls(pRes.data.map((row) => ({
          id: row.id,
          subject: row.subject || 'Biology',
          chapter: row.chapter || 'General',
          q: row.question || row.q || '',
          opts: Array.isArray(row.options) ? row.options : (row.opts || []),
          ans: row.correct_index ?? row.ans ?? 0,
          exp: row.explanation || row.exp || '',
        })));
      }
    } catch {}

    if (!user) {
      setProfile(null);
      setAnnouncements([]);
      setStudentAccess([]);
      setMyPayments([]);
      setPaymentRequests([]);
      setAllProfiles([]);
      setMentorCommissions([]);
      setAdminFullTests([]);
      setUnlockedPaidNotes([]);
      setUnlockedPaidQbank([]);
      return;
    }

    try {
      const { data: prof } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
      setProfile(prof || { id: user.id, email: user.email, full_name: user.user_metadata?.full_name || 'Student', role: 'student', tier: 'free' });
      const roleNow = String(prof?.role || 'student').toLowerCase();
      const ownerNow = roleNow === 'super_admin' && normEmail(user.email) === SUPER_ADMIN_EMAIL;
      const staffNow = ['super_admin', 'admin', 'mentor', 'moderator', 'test_uploader', 'content_editor'].includes(roleNow);
      const [annRes, accRes, myPayRes, intRes] = await Promise.all([
        sb.from('announcements').select('*').order('created_at', { ascending: false }),
        sb.from('student_access').select('*').eq('user_id', user.id),
        sb.from('payment_requests').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
        sb.from('mentor_interests').select('*').order('created_at', { ascending: false }),
      ]);
      if (Array.isArray(annRes.data)) setAnnouncements(annRes.data);
      if (Array.isArray(accRes.data)) setStudentAccess(accRes.data);
      if (Array.isArray(myPayRes.data)) setMyPayments(myPayRes.data);
      if (Array.isArray(intRes.data)) setMentorInterests(intRes.data);
      try {
        const { data: logsData } = await sb.from('daily_study_logs').select('*').eq('user_id', user.id).order('study_date', { ascending: false }).limit(90);
        if (Array.isArray(logsData)) setDbDailyLogs(logsData);
      } catch {}

      if (ownerNow || roleNow === 'admin' || roleNow === 'mentor') {
        const [allProfRes, promoRes, commRes] = await Promise.all([
          sb.from('profiles').select('*').order('created_at', { ascending: false }),
          sb.from('promo_codes').select('*').order('created_at', { ascending: false }),
          sb.from('mentor_commissions').select('*').order('created_at', { ascending: false }),
        ]);
        if (Array.isArray(allProfRes.data)) setAllProfiles(allProfRes.data);
        if (Array.isArray(promoRes.data)) setCoupons(promoRes.data);
        if (Array.isArray(commRes.data)) setMentorCommissions(commRes.data);
      }

      if (ownerNow || roleNow === 'admin') {
        const { data: reqs } = await sb.from('payment_requests').select('*').order('created_at', { ascending: false });
        if (Array.isArray(reqs)) setPaymentRequests(reqs);
      }

      if (staffNow) {
        const [testsRes, notesRes, qbRes] = await Promise.all([
          sb.from('paid_tests').select('*').order('created_at', { ascending: false }),
          sb.from('paid_notes').select('*').order('created_at', { ascending: false }),
          sb.from('paid_qbank').select('*').order('created_at', { ascending: false }),
        ]);
        if (Array.isArray(testsRes.data)) {
          setAdminFullTests(testsRes.data);
          if (testsRes.data.length > 0) {
            setProTestsCatalog(testsRes.data.map((x) => ({
              id: x.id,
              title: x.title,
              pack: x.pack,
              duration: x.duration,
              question_count: Array.isArray(x.questions) ? x.questions.length : 0,
              isFree: false,
            })));
          }
        }
        if (Array.isArray(notesRes.data)) {
          setUnlockedPaidNotes(notesRes.data);
          if (notesRes.data.length > 0) {
            setPaidNotesCatalog(notesRes.data.map((n) => ({ id: n.id, subject: n.subject, chapter: n.chapter, title: n.title, isFree: false })));
          }
        }
        if (Array.isArray(qbRes.data)) setUnlockedPaidQbank(qbRes.data);
      }
    } catch {}
  }, []);

  // Init Supabase + Auth Listener (deferred to avoid Supabase v2 lock deadlock) + Realtime
  useEffect(() => {
    let sub = null;
    let channel = null;
    let active = true;
    loadSupabaseClient().then((sb) => {
      if (!active || !sb) return;
      sbRef.current = sb;
      syncLiveDb().catch(() => {});
      try {
        const { data } = sb.auth.onAuthStateChange((event, sess) => {
          if (event === 'INITIAL_SESSION') return;
          setTimeout(() => {
            if (active) syncLiveDb(true, sess?.user || null).catch(() => {});
          }, 0);
        });
        sub = data?.subscription;
      } catch {}

      try {
        channel = sb
          .channel('mb-live-sync')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'announcements' }, () => {
            if (active) syncLiveDb().catch(() => {});
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'mentors' }, () => {
            if (active) syncLiveDb().catch(() => {});
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'mentor_interests' }, () => {
            if (active) syncLiveDb().catch(() => {});
          })
          .subscribe();
      } catch {}
    }).catch(() => {});
    return () => {
      active = false;
      try { sub?.unsubscribe?.(); } catch {}
      if (channel && sbRef.current) {
        try { sbRef.current.removeChannel(channel); } catch {}
      }
    };
  }, [syncLiveDb]);

  // Visible notifications (only when signed in, filtered by role, pinned first)
  const visibleAnnouncements = useMemo(() => {
    if (!sessionUser) return [];
    const list = (announcements || []).filter((a) => {
      if (a.is_active === false) return false;
      const target = String(a.target_role || 'all').toLowerCase();
      if (target === 'all') return true;
      if (isOwner) return true;
      if (target === 'staff') return isStaffMember;
      return target === effectiveRole;
    });
    return [...list].sort((a, b) => {
      if (Boolean(b.is_pinned) !== Boolean(a.is_pinned)) return b.is_pinned ? 1 : -1;
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });
  }, [sessionUser, announcements, effectiveRole, isOwner, isStaffMember]);

  const unreadNotifs = useMemo(
    () => visibleAnnouncements.filter((a) => !readNotifIds.includes(a.id)),
    [visibleAnnouncements, readNotifIds]
  );

  // Incoming "Interested" Student Leads visible to Super Admin & matching Mentor
  const relevantInterests = useMemo(() => {
    if (!sessionUser) return [];
    if (isOwner) return mentorInterests || [];
    if (actualRole === 'mentor') {
      return (mentorInterests || []).filter((i) => normEmail(i.mentor_email) === currentEmail);
    }
    return [];
  }, [sessionUser, isOwner, actualRole, mentorInterests, currentEmail]);

  const newInterestLeads = useMemo(
    () => relevantInterests.filter((i) => String(i.status || 'new').toLowerCase() === 'new'),
    [relevantInterests]
  );

  const totalUnreadBellCount = unreadNotifs.length + newInterestLeads.length;

  const markAllNotifsRead = () => {
    setReadNotifIds((prev) => Array.from(new Set([...prev, ...visibleAnnouncements.map((a) => a.id)])));
  };

  // ============================================================================
  // 7. CRUD & ACTION HANDLERS
  // ============================================================================
  const handleSignOut = async () => {
    const sb = sbRef.current;
    if (sb) {
      try { await sb.auth.signOut(); } catch {}
    }
    setSessionUser(null);
    setProfile(null);
    setMyPayments([]);
    setStudentAccess([]);
    setViewAsRole('actual');
    setAnnouncements([]);
    setTab('dashboard');
    notify('Signed out cleanly.', 'info');
  };

  const handleUpdateOwnProfile = async ({ full_name, phone }) => {
    const sb = sbRef.current;
    if (!sessionUser) return notify('Sign in first.', 'error');
    const cleanName = String(full_name || '').trim();
    const cleanPhone = String(phone || '').trim();
    if (!cleanName) return notify('Full name cannot be empty.', 'error');
    if (sb) {
      const { error } = await sb.from('profiles').update({
        full_name: cleanName,
        phone: cleanPhone || null,
      }).eq('id', sessionUser.id);
      if (error) return notify(error.message, 'error');
    }
    setProfile((prev) => ({ ...(prev || {}), full_name: cleanName, phone: cleanPhone }));
    notify('Profile updated ✓', 'success');
    return true;
  };

  const handleRoleChange = async (uid, newRole) => {
    const sb = sbRef.current;
    if (!sb || !isOwner) return;
    const { error } = await sb.from('profiles').update({ role: newRole }).eq('id', uid);
    if (error) return notify(error.message, 'error');
    notify(`Role updated to ${newRole}`, 'success');
    await syncLiveDb();
  };

  const handleUpdateUserProfile = async (uid, patch) => {
    const sb = sbRef.current;
    if (!isOwner) return notify('Only Super Admin can edit user profiles.', 'error');
    if (sb) {
      const { error } = await sb.from('profiles').update({
        full_name: String(patch.full_name || '').trim(),
        role: patch.role,
        tier: patch.tier,
      }).eq('id', uid);
      if (error) return notify(error.message, 'error');
    }
    setAllProfiles((prev) => prev.map((u) => (u.id === uid ? { ...u, ...patch } : u)));
    notify('User profile updated ✓', 'success');
    return true;
  };

  // Mentor Profiles CRUD (handles uuid, text, AND bigint IDs)
  const handleSaveMentor = async (mentorData, isNew = false) => {
    const sb = sbRef.current;
    if (!isOwner) return notify('Only Super Admin can add or edit mentor profiles.', 'error');
    const generatedId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `m-${Date.now()}`;
    const baseFields = {
      name: String(mentorData.name || '').trim(),
      email: normEmail(mentorData.email),
      college: String(mentorData.college || '').trim(),
      rank: String(mentorData.rank || '').trim(),
      specialty: String(mentorData.specialty || '').trim(),
      bio: String(mentorData.bio || '').trim(),
      slots: Math.max(0, Number(mentorData.slots) || 0),
      call_price: Math.max(0, Number(mentorData.call_price) || 0),
      call_note: String(mentorData.call_note || '30-min 1-on-1 NEET Strategy & Doubt Call').trim(),
      photo_url: String(mentorData.photo_url || '').trim(),
      is_active: mentorData.is_active !== false,
    };
    const row = { id: mentorData.id || generatedId, ...baseFields };
    if (!row.name) return notify('Mentor name is required.', 'error');

    if (sb) {
      let res;
      if (isNew) {
        res = await sb.from('mentors').insert({ ...row, created_by: sessionUser?.id || null }).select().single();
        if (res.error && /invalid input syntax for type (bigint|integer)/i.test(res.error.message || '')) {
          res = await sb.from('mentors').insert({ ...baseFields, created_by: sessionUser?.id || null }).select().single();
        }
      } else {
        res = await sb.from('mentors').upsert({ ...row, updated_at: new Date().toISOString() }).select().single();
      }
      if (res.error) return notify(res.error.message, 'error');
      if (res.data) {
        const cleanData = { ...res.data, photo_url: res.data.photo_url || '' };
        setMentors((prev) => (prev.some((m) => m.id === cleanData.id) ? prev.map((m) => (m.id === cleanData.id ? cleanData : m)) : [cleanData, ...prev]));
      }
    } else {
      setMentors((prev) => (prev.some((m) => m.id === row.id) ? prev.map((m) => (m.id === row.id ? row : m)) : [row, ...prev]));
    }
    notify(isNew ? `Mentor ${row.name} created ✓` : `Mentor ${row.name} updated ✓`, 'success');
    return true;
  };

  const handleDeleteMentor = async (mentorId) => {
    const sb = sbRef.current;
    if (!isOwner) return notify('Only Super Admin can delete mentor profiles.', 'error');
    if (sb) {
      const { error } = await sb.from('mentors').delete().eq('id', mentorId);
      if (error) return notify(error.message, 'error');
    }
    setMentors((prev) => prev.filter((m) => m.id !== mentorId));
    notify('Mentor profile deleted ✓', 'info');
  };

  const handleMentorSelfPhotoUpload = async (photoDataUrl) => {
    const sb = sbRef.current;
    if (!sessionUser) return notify('Sign in first.', 'error');
    if (actualRole !== 'mentor' && !isOwner) {
      return notify('Only Mentors or Super Admin can upload a mentor photo.', 'error');
    }
    if (sb) {
      const { data, error } = await sb.rpc('mentor_update_own_photo', { p_photo_url: photoDataUrl });
      if (error) return notify(error.message, 'error');
      if (data) {
        const cleanData = { ...data, photo_url: data.photo_url || '' };
        setMentors((prev) => prev.map((m) => (m.id === cleanData.id ? cleanData : m)));
        notify(photoDataUrl ? 'Your mentor profile photo is live ✓' : 'Profile photo removed.', 'success');
        return true;
      }
    }
    setMentors((prev) => prev.map((m) => (normEmail(m.email) === currentEmail ? { ...m, photo_url: photoDataUrl } : m)));
    notify('Photo updated ✓', 'success');
    return true;
  };

  // Student submits "Interested" + Message -> Notifies Mentor & Super Admin live
  const handleSubmitMentorInterest = async ({ mentor, message, phone }) => {
    if (!sessionUser) {
      setInterestModalMentor(null);
      setAuthModalOpen(true);
      return notify('Please Sign In first so the mentor can reach back to you.', 'info');
    }
    const cleanMsg = String(message || '').trim();
    if (!cleanMsg) return notify('Please write a short message for the mentor.', 'error');

    const payload = {
      mentor_id: String(mentor.id || ''),
      mentor_name: mentor.name || 'Mentor',
      mentor_email: normEmail(mentor.email),
      student_id: sessionUser.id,
      student_name: profile?.full_name || sessionUser.user_metadata?.full_name || 'Student',
      student_email: currentEmail,
      student_phone: String(phone || profile?.phone || '').trim(),
      message: cleanMsg,
      status: 'new',
    };

    const sb = sbRef.current;
    let savedRow = { ...payload, id: `local-${Date.now()}`, created_at: new Date().toISOString() };
    if (sb) {
      const { data, error } = await sb.from('mentor_interests').insert(payload).select().maybeSingle();
      if (error) return notify(error.message, 'error');
      if (data) savedRow = data;
    }
    setMentorInterests((prev) => [savedRow, ...prev]);
    notify(`Interest & message sent! ${mentor.name} & Super Admin have been notified ✓`, 'success');
    return true;
  };

  const handleMarkInterestStatus = async (leadId, nextStatus = 'contacted') => {
    const sb = sbRef.current;
    if (sb && !isLocalLikeId(leadId)) {
      const { error } = await sb.from('mentor_interests').update({ status: nextStatus }).eq('id', leadId);
      if (error) return notify(error.message, 'error');
    }
    setMentorInterests((prev) => prev.map((x) => (x.id === leadId ? { ...x, status: nextStatus } : x)));
    notify(`Lead marked ${nextStatus} ✓`, 'success');
  };

  // Promo Codes & Commissions (works for uuid, text, AND bigint IDs)
  const handleCreatePromo = async (payload) => {
    const sb = sbRef.current;
    if (!isOwner) return notify('Only Super Admin can create promo codes.', 'error');
    const cleanCode = String(payload.code || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!cleanCode) return notify('Promo code is required.', 'error');
    const validUntil = new Date(Date.now() + Math.max(1, Number(payload.valid_days) || 30) * 86400000).toISOString();
    const row = {
      code: cleanCode,
      mentor_name: String(payload.mentor_name || '').trim(),
      mentor_email: normEmail(payload.mentor_email),
      discount_percent: Number(payload.discount_percent) || 15,
      commission_percent: Number(payload.commission_percent) || 35,
      valid_until: validUntil,
      is_active: true,
    };
    if (sb) {
      const { data, error } = await sb.from('promo_codes').insert(row).select().single();
      if (error) return notify(error.message, 'error');
      if (data) setCoupons((p) => [data, ...p]);
    } else {
      setCoupons((p) => [{ ...row, id: `local-${Date.now()}`, total_uses: 0 }, ...p]);
    }
    notify(`Promo ${cleanCode} created ✓`, 'success');
    return true;
  };

  const handleTogglePromo = async (cp) => {
    const sb = sbRef.current;
    const next = !(cp.is_active ?? cp.active ?? true);
    if (sb && isOwner && !isLocalLikeId(cp.id)) {
      const { error } = await sb.from('promo_codes').update({ is_active: next }).eq('id', cp.id);
      if (error) return notify(error.message, 'error');
    }
    setCoupons((p) => p.map((c) => (c.code === cp.code ? { ...c, is_active: next } : c)));
    notify(`Promo ${cp.code} ${next ? 'activated' : 'paused'}.`, 'info');
  };

  const handleDeletePromo = async (cp) => {
    const sb = sbRef.current;
    if (sb && isOwner && !isLocalLikeId(cp.id)) {
      const { error } = await sb.from('promo_codes').delete().eq('id', cp.id);
      if (error) return notify(error.message, 'error');
    }
    setCoupons((p) => p.filter((c) => c.code !== cp.code));
    notify(`Promo ${cp.code} deleted.`, 'info');
  };

  const handleUpdatePromo = async (cp, patch) => {
    const sb = sbRef.current;
    if (!isOwner) return notify('Only Super Admin can edit promo codes.', 'error');
    const cleanCode = String(patch.code || cp.code).trim().toUpperCase().replace(/\s+/g, '');
    const validUntil = patch.valid_days
      ? new Date(Date.now() + Math.max(1, Number(patch.valid_days)) * 86400000).toISOString()
      : cp.valid_until;
    const updated = {
      code: cleanCode,
      mentor_name: String(patch.mentor_name || '').trim(),
      mentor_email: normEmail(patch.mentor_email),
      discount_percent: Number(patch.discount_percent) || 15,
      commission_percent: Number(patch.commission_percent) || 35,
      valid_until: validUntil,
    };
    if (sb && !isLocalLikeId(cp.id)) {
      const { data, error } = await sb.from('promo_codes').update(updated).eq('id', cp.id).select().single();
      if (error) return notify(error.message, 'error');
      if (data) setCoupons((p) => p.map((c) => (c.id === cp.id ? data : c)));
    } else {
      setCoupons((p) => p.map((c) => (c.code === cp.code ? { ...c, ...updated } : c)));
    }
    notify(`Promo ${cleanCode} updated ✓`, 'success');
    return true;
  };

  const handleMarkCommissionPaid = async (commId) => {
    const sb = sbRef.current;
    if (!isOwner) return;
    if (sb) {
      const { error } = await sb.from('mentor_commissions').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', commId);
      if (error) return notify(error.message, 'error');
    }
    setMentorCommissions((p) => p.map((c) => (c.id === commId ? { ...c, status: 'paid' } : c)));
    notify('Commission marked Paid ✓', 'success');
  };

  // Settings Save
  const handleSaveSettings = async (nextSettings) => {
    const sb = sbRef.current;
    if (!isOwner) return notify('Only Super Admin can update live settings.', 'error');
    if (sb) {
      const { error } = await sb.from('platform_settings').upsert({ id: 1, ...nextSettings });
      if (error) return notify(error.message, 'error');
    }
    setSettings(nextSettings);
    saveStore('mb_settings_v2', nextSettings);
    notify('Live settings saved ✓', 'success');
  };

  // Payment Approvals & Manual Access
  const handleApprovePayment = async (reqRow) => {
    const sb = sbRef.current;
    if (!isOwner) return notify('Only Super Admin can approve payments.', 'error');
    if (sb) {
      const { error } = await sb.rpc('approve_payment_request', { p_request_id: reqRow.id });
      if (error) return notify(error.message, 'error');
    }
    setPaymentRequests((p) => p.map((r) => (r.id === reqRow.id ? { ...r, status: 'approved' } : r)));
    notify(`Payment approved & unlocked for ${reqRow.user_email} ✓`, 'success');
    await syncLiveDb();
  };

  const handleRejectPayment = async (reqRow) => {
    const sb = sbRef.current;
    if (!isOwner) return;
    if (sb) {
      const { error } = await sb.from('payment_requests').update({ status: 'rejected' }).eq('id', reqRow.id);
      if (error) return notify(error.message, 'error');
    }
    setPaymentRequests((p) => p.map((r) => (r.id === reqRow.id ? { ...r, status: 'rejected' } : r)));
    notify('Payment request rejected.', 'info');
  };

  const handleManualGrantAccess = async (uid, itemType, itemKey) => {
    const sb = sbRef.current;
    if (!isOwner || !uid) return notify('Select a student first.', 'error');
    if (sb) {
      const { error } = await sb.from('student_access').insert({ user_id: uid, item_type: itemType, item_key: itemKey || 'all' });
      if (error) return notify(error.message, 'error');
    }
    notify('Manual access granted ✓', 'success');
    await syncLiveDb();
  };

  // Broadcasts & Pin/Unpin
  const handleSendBroadcast = async ({ title, message, priority, target_role, is_pinned }) => {
    const sb = sbRef.current;
    if (!message?.trim()) return notify('Message cannot be empty.', 'error');
    if (sb) {
      const { data, error } = await sb.rpc('publish_mentor_announcement', {
        p_message: message.trim(),
        p_title: title?.trim() || 'Mentor Buddy Broadcast',
        p_priority: priority || 'notice',
        p_target_role: target_role || 'all',
        p_is_pinned: Boolean(is_pinned),
      });
      if (error) return notify(error.message, 'error');
      if (data) setAnnouncements((p) => [data, ...p]);
    } else {
      setAnnouncements((p) => [{
        id: `local-${Date.now()}`,
        title: title?.trim() || 'Mentor Buddy Broadcast',
        message: message.trim(),
        priority: priority || 'notice',
        target_role: target_role || 'all',
        sender_name: formatRoleLabel(actualRole),
        sender_role: actualRole,
        is_pinned: Boolean(is_pinned),
        is_active: true,
        created_at: new Date().toISOString(),
      }, ...p]);
    }
    notify('Broadcast sent live ✓', 'success');
    return true;
  };

  const handleTogglePinBroadcast = async (ann) => {
    const sb = sbRef.current;
    if (!canPinNotifs) return notify('Only staff roles can pin notifications.', 'error');
    const nextPin = !ann.is_pinned;
    if (sb && !isLocalLikeId(ann.id)) {
      const { error } = await sb.rpc('toggle_pin_announcement', { p_ann_id: String(ann.id), p_pin: nextPin });
      if (error) return notify(error.message, 'error');
    }
    setAnnouncements((p) => p.map((a) => (a.id === ann.id ? { ...a, is_pinned: nextPin } : a)));
    notify(nextPin ? 'Notification pinned to top ✓' : 'Notification unpinned.', 'info');
  };

  const handleDeleteBroadcast = async (annId) => {
    const sb = sbRef.current;
    if (!isOwner) return notify('Only Super Admin can delete broadcasts.', 'error');
    if (sb && !isLocalLikeId(annId)) {
      const { error } = await sb.from('announcements').delete().eq('id', annId);
      if (error) return notify(error.message, 'error');
    }
    setAnnouncements((prev) => prev.filter((a) => a.id !== annId));
    notify('Broadcast deleted ✓', 'info');
  };

  const handleUpdateBroadcast = async (annId, patch) => {
    const sb = sbRef.current;
    if (!isOwner) return notify('Only Super Admin can edit broadcasts.', 'error');
    const clean = {
      title: String(patch.title || 'Mentor Buddy Update').trim(),
      message: String(patch.message || '').trim(),
      priority: patch.priority || 'notice',
      target_role: patch.target_role || 'all',
    };
    if (!clean.message) return notify('Broadcast message cannot be empty.', 'error');
    if (sb && !isLocalLikeId(annId)) {
      const { error } = await sb.from('announcements').update(clean).eq('id', annId);
      if (error) return notify(error.message, 'error');
    }
    setAnnouncements((prev) => prev.map((a) => (a.id === annId ? { ...a, ...clean } : a)));
    notify('Broadcast updated live ✓', 'success');
    return true;
  };

  // Notes, Tests, Q-Bank & Polls Edit/Delete
  const handleUpdateNote = async (noteId, patch) => {
    const sb = sbRef.current;
    if (!isOwner) return notify('Only Super Admin can edit notes.', 'error');
    const clean = {
      subject: patch.subject,
      chapter: String(patch.chapter || '').trim(),
      title: String(patch.title || '').trim(),
      body: String(patch.body || '').trim(),
    };
    if (!clean.title || !clean.body) return notify('Title and note body are required.', 'error');
    if (sb) {
      const { data, error } = await sb.from('paid_notes').update(clean).eq('id', noteId).select();
      if (error) return notify(error.message, 'error');
      if (!data || data.length === 0) return notify('Note row not found in database yet.', 'error');
    }
    setUnlockedPaidNotes((prev) => prev.map((n) => (n.id === noteId ? { ...n, ...clean } : n)));
    setPaidNotesCatalog((prev) => prev.map((n) => (n.id === noteId ? { ...n, ...clean } : n)));
    notify('Note updated live ✓', 'success');
    return true;
  };

  const handleDeleteNote = async (noteId) => {
    const sb = sbRef.current;
    if (!isOwner) return notify('Only Super Admin can delete notes.', 'error');
    if (sb) {
      const { error } = await sb.from('paid_notes').delete().eq('id', noteId);
      if (error) return notify(error.message, 'error');
    }
    setUnlockedPaidNotes((prev) => prev.filter((n) => n.id !== noteId));
    setPaidNotesCatalog((prev) => prev.filter((n) => n.id !== noteId));
    notify('Note deleted ✓', 'info');
  };

  const handleDeleteTest = async (testId) => {
    const sb = sbRef.current;
    if (!isOwner) return notify('Only Super Admin can delete tests.', 'error');
    if (sb) {
      const { error } = await sb.from('paid_tests').delete().eq('id', testId);
      if (error) return notify(error.message, 'error');
    }
    setProTestsCatalog((prev) => prev.filter((x) => x.id !== testId));
    setAdminFullTests((prev) => prev.filter((x) => x.id !== testId));
    notify('CBT Test deleted ✓', 'info');
  };

  const handleUpdateTest = async (testId, patch) => {
    const sb = sbRef.current;
    if (!isOwner) return notify('Only Super Admin can edit CBT tests.', 'error');
    let parsedQuestions = patch.questions;
    if (typeof patch.questionsText === 'string') {
      try {
        parsedQuestions = JSON.parse(patch.questionsText);
        if (!Array.isArray(parsedQuestions)) throw new Error('Questions must be a JSON array');
      } catch (err) {
        notify(`Invalid Questions JSON: ${err.message}`, 'error');
        return false;
      }
    }
    const updatePayload = {
      title: String(patch.title || '').trim(),
      pack: String(patch.pack || 'NEET Pro Test Series').trim(),
      duration: Math.max(5, Number(patch.duration) || 180),
      ...(Array.isArray(parsedQuestions) ? { questions: parsedQuestions } : {}),
    };
    if (sb) {
      const { data, error } = await sb.from('paid_tests').update(updatePayload).eq('id', testId).select();
      if (error) return notify(error.message, 'error');
      if (!data || data.length === 0) return notify('Sample catalog test is not in DB yet — publish it from Uploader Studio first.', 'error');
    }
    setAdminFullTests((prev) => prev.map((x) => (x.id === testId ? { ...x, ...updatePayload } : x)));
    setProTestsCatalog((prev) => prev.map((x) => (x.id === testId ? {
      ...x,
      title: updatePayload.title,
      pack: updatePayload.pack,
      duration: updatePayload.duration,
      question_count: Array.isArray(parsedQuestions) ? parsedQuestions.length : x.question_count,
    } : x)));
    notify('CBT Test updated live ✓', 'success');
    return true;
  };

  const handleDeleteQbankQuestion = async (qId) => {
    const sb = sbRef.current;
    if (!isOwner) return notify('Only Super Admin can delete Q-Bank questions.', 'error');
    if (sb) {
      const { error } = await sb.from('paid_qbank').delete().eq('id', qId);
      if (error) return notify(error.message, 'error');
    }
    setUnlockedPaidQbank((prev) => prev.filter((q) => q.id !== qId));
    notify('Q-Bank question deleted ✓', 'info');
  };

  const handleUpdateQbankQuestion = async (qId, patch) => {
    const sb = sbRef.current;
    if (!isOwner) return notify('Only Super Admin can edit Q-Bank questions.', 'error');
    const clean = {
      subject: patch.subject,
      chapter: String(patch.chapter || '').trim(),
      difficulty: patch.difficulty || 'Medium',
      q: String(patch.q || '').trim(),
      opts: (patch.opts || []).map((o) => String(o || '').trim()),
      ans: Number(patch.ans) || 0,
      exp: String(patch.exp || '').trim(),
    };
    if (!clean.q) return notify('Question text cannot be empty.', 'error');
    if (sb) {
      const { error } = await sb.from('paid_qbank').update(clean).eq('id', qId);
      if (error) return notify(error.message, 'error');
    }
    setUnlockedPaidQbank((prev) => prev.map((q) => (q.id === qId ? { ...q, ...clean } : q)));
    notify('Q-Bank question updated live ✓', 'success');
    return true;
  };

  const handleAddPoll = async (pollPayload) => {
    const sb = sbRef.current;
    if (sb) {
      const { data, error } = await sb.rpc('publish_mentor_poll', {
        p_question: pollPayload.q,
        p_options: pollPayload.opts,
        p_correct_index: pollPayload.ans,
        p_subject: pollPayload.subject,
        p_chapter: pollPayload.chapter || 'General',
        p_explanation: pollPayload.exp || '',
      });
      if (error) return notify(error.message, 'error');
      if (data) {
        setPolls((p) => [{
          id: data.id, subject: data.subject, chapter: data.chapter,
          q: data.question, opts: data.options, ans: data.correct_index, exp: data.explanation,
        }, ...p]);
        notify('Daily Poll published live ✓', 'success');
        return true;
      }
    }
    setPolls((p) => [{ id: `poll-${Date.now()}`, ...pollPayload }, ...p]);
    notify('Daily Poll published ✓', 'success');
    return true;
  };

  const handleDeletePoll = async (pollId) => {
    const sb = sbRef.current;
    const allowedToDelete = isOwner || ['super_admin', 'mentor', 'moderator'].includes(actualRole);
    if (!allowedToDelete) return notify('Only Mentor, Moderator, or Super Admin can delete polls.', 'error');
    if (sb && !isLocalLikeId(pollId)) {
      const { error } = await sb.from('polls').delete().eq('id', pollId);
      if (error) return notify(error.message, 'error');
    }
    setPolls((prev) => prev.filter((p) => p.id !== pollId));
    notify('Poll deleted ✓', 'info');
  };

  const handleUpdatePoll = async (pollId, patch) => {
    const sb = sbRef.current;
    if (!isOwner) return notify('Only Super Admin can edit polls.', 'error');
    const clean = {
      subject: patch.subject,
      chapter: String(patch.chapter || 'General').trim(),
      q: String(patch.q || '').trim(),
      opts: (patch.opts || []).map((o) => String(o || '').trim()),
      ans: Number(patch.ans) || 0,
      exp: String(patch.exp || '').trim(),
    };
    if (!clean.q) return notify('Poll question cannot be empty.', 'error');
    if (sb && !isLocalLikeId(pollId)) {
      const { error } = await sb.from('polls').update({
        subject: clean.subject,
        chapter: clean.chapter,
        question: clean.q,
        options: clean.opts,
        correct_index: clean.ans,
        explanation: clean.exp,
      }).eq('id', pollId);
      if (error) return notify(error.message, 'error');
    }
    setPolls((prev) => prev.map((p) => (p.id === pollId ? { ...p, ...clean } : p)));
    notify('Daily Poll updated live ✓', 'success');
    return true;
  };

  // Start CBT Attempt (Free Demo or Server-Gated Pro Test)
  const handleLaunchTest = async (testMeta) => {
    if (!testMeta) return;
    if (testMeta.isFree) {
      setActiveExam(FREE_DEMO_TEST);
      return;
    }
    if (!hasPaidAccess('test', testMeta.id)) {
      setCheckoutItem({
        type: 'test',
        key: testMeta.id,
        title: testMeta.title,
        price: Number(settings?.test_price) || 19,
      });
      return;
    }
    const sb = sbRef.current;
    if (sb) {
      try {
        const { data, error } = await sb.rpc('start_cbt_attempt', { p_test_id: testMeta.id });
        if (!error && data && Array.isArray(data.questions) && data.questions.length > 0) {
          setActiveExam({ ...testMeta, questions: data.questions, attemptId: data.attempt_id });
          return;
        }
      } catch {}
    }
    const localFull = adminFullTests.find((x) => x.id === testMeta.id);
    if (localFull && Array.isArray(localFull.questions) && localFull.questions.length > 0) {
      setActiveExam(localFull);
    } else {
      setActiveExam({ ...testMeta, questions: FREE_DEMO_TEST.questions });
    }
  };

  // Live Offer Banners CRUD (Super Admin Only)
  const handleSaveBanner = async (bannerData, isNew = false) => {
    const sb = sbRef.current;
    if (!isOwner) return notify('Only Super Admin can manage banners.', 'error');
    const row = {
      title: bannerData.title,
      subtitle: bannerData.subtitle || null,
      badge_text: bannerData.badge_text || 'SPECIAL OFFER',
      cta_label: bannerData.cta_label || 'Explore Now',
      cta_tab: bannerData.cta_tab || 'pricing',
      image_url: bannerData.image_url || null,
      bg_theme: bannerData.bg_theme || 'cyan',
      priority: Number(bannerData.priority) || 1,
      is_active: bannerData.is_active !== false,
      expires_at: bannerData.expires_at || null,
    };
    if (sb) {
      const res = isNew || isLocalLikeId(bannerData.id) || String(bannerData.id || '').startsWith('default-')
        ? await sb.from('site_banners').insert(row).select().single()
        : await sb.from('site_banners').update(row).eq('id', bannerData.id).select().single();
      if (!res.error && res.data) {
        setBanners((prev) =>
          prev.some((b) => b.id === res.data.id)
            ? prev.map((b) => (b.id === res.data.id ? res.data : b))
            : [res.data, ...prev.filter((b) => b.id !== bannerData.id)]
        );
        notify(isNew ? 'Offer banner published live ✓' : 'Banner updated ✓', 'success');
        return true;
      }
    }
    const localRow = { ...row, id: isNew ? `local-b-${Date.now()}` : bannerData.id };
    setBanners((prev) =>
      prev.some((b) => b.id === localRow.id)
        ? prev.map((b) => (b.id === localRow.id ? localRow : b))
        : [localRow, ...prev]
    );
    notify(isNew ? 'Banner saved (run supabase_setup.sql to sync DB) ✓' : 'Banner updated ✓', 'success');
    return true;
  };

  const handleToggleBanner = async (banner) => {
    const sb = sbRef.current;
    if (!isOwner) return notify('Only Super Admin can toggle banners.', 'error');
    const next = !(banner.is_active !== false);
    if (sb && !isLocalLikeId(banner.id) && !String(banner.id).startsWith('default-')) {
      await sb.from('site_banners').update({ is_active: next }).eq('id', banner.id);
    }
    setBanners((prev) => prev.map((b) => (b.id === banner.id ? { ...b, is_active: next } : b)));
    notify(next ? 'Banner is now LIVE ✓' : 'Banner paused.', 'info');
  };

  const handleDeleteBanner = async (bannerId) => {
    const sb = sbRef.current;
    if (!isOwner) return notify('Only Super Admin can delete banners.', 'error');
    if (sb && !isLocalLikeId(bannerId) && !String(bannerId).startsWith('default-')) {
      await sb.from('site_banners').delete().eq('id', bannerId);
    }
    setBanners((prev) => prev.filter((b) => b.id !== bannerId));
    notify('Banner deleted ✓', 'info');
  };

  // Sync Daily Study Calendar Log to Supabase (best-effort)
  const syncTodayCalendarLog = async (subject, isCorrect) => {
    const sb = sbRef.current;
    if (!sb || !sessionUser) return;
    try {
      const today = new Date().toISOString().slice(0, 10);
      const existing = dbDailyLogs.find((r) => String(r.study_date || '').slice(0, 10) === today);
      const sub = String(subject || '').toLowerCase();
      const next = {
        user_id: sessionUser.id,
        study_date: today,
        total_solved: (Number(existing?.total_solved) || 0) + 1,
        correct_count: (Number(existing?.correct_count) || 0) + (isCorrect ? 1 : 0),
        wrong_count: (Number(existing?.wrong_count) || 0) + (isCorrect ? 0 : 1),
        bio_solved: (Number(existing?.bio_solved) || 0) + (sub.includes('bio') ? 1 : 0),
        chem_solved: (Number(existing?.chem_solved) || 0) + (sub.includes('chem') ? 1 : 0),
        phy_solved: (Number(existing?.phy_solved) || 0) + (sub.includes('phy') ? 1 : 0),
        study_seconds: Math.max(Number(existing?.study_seconds) || 0, studySecs),
        updated_at: new Date().toISOString(),
      };
      const { data } = await sb.from('daily_study_logs').upsert(next, { onConflict: 'user_id,study_date' }).select().maybeSingle();
      if (data) {
        setDbDailyLogs((prev) => [data, ...prev.filter((r) => String(r.study_date || '').slice(0, 10) !== today)]);
      }
    } catch {}
  };

  // Timed Daily Poll Vote Handler (records speed + marks for Leaderboard)
  const handleVotePoll = async (pollObj, pickedIdx, timeTakenMs) => {
    const isCorrect = pickedIdx === pollObj.ans;
    const marks = isCorrect ? 4 : -1;
    const voteRecord = {
      picked: pickedIdx,
      is_correct: isCorrect,
      marks,
      time_taken_ms: timeTakenMs,
      subject: pollObj.subject || 'Biology',
      at: Date.now(),
    };
    setPollVotes((prev) => ({ ...prev, [pollObj.id]: voteRecord }));
    if (!isCorrect) {
      setMistakes((prev) => (prev.some((m) => m.id === pollObj.id) ? prev : [{ ...pollObj, picked: pickedIdx, at: new Date().toLocaleDateString() }, ...prev]));
    }
    const sb = sbRef.current;
    if (sb && sessionUser) {
      try {
        await sb.from('poll_attempts').insert({
          poll_id: String(pollObj.id),
          user_id: sessionUser.id,
          student_name: profile?.full_name || sessionUser.user_metadata?.full_name || 'Student',
          picked_index: pickedIdx,
          is_correct: isCorrect,
          marks,
          time_taken_ms: Math.max(300, Math.round(timeTakenMs)),
        });
      } catch {}
    }
    syncTodayCalendarLog(pollObj.subject, isCorrect);
    notify(isCorrect ? `Correct! +4 Marks in ${(timeTakenMs / 1000).toFixed(1)}s ✓` : `Wrong (-1 Mark) — Added to Mistake Notebook`, isCorrect ? 'success' : 'info');
  };

  // Solve a Q-Bank or PYQ Question
  const handleAnswerQuestion = (qObj, pickedIdx) => {
    const isCorrect = pickedIdx === qObj.ans;
    setSolvedMap((prev) => ({
      ...prev,
      [qObj.id]: { picked: pickedIdx, correct: isCorrect, subject: qObj.subject, at: Date.now() },
    }));
    if (!isCorrect) {
      setMistakes((prev) => (prev.some((m) => m.id === qObj.id) ? prev : [{ ...qObj, picked: pickedIdx, at: new Date().toLocaleDateString() }, ...prev]));
    }
    syncTodayCalendarLog(qObj.subject, isCorrect);
  };

  // Solving Telemetry (Total, Correct, Wrong, Unattempted & Subject-wise Graph Data)
  const solvingStats = useMemo(() => {
    const allPoolCount = Math.max(1, FREE_QBANK.length + unlockedPaidQbank.length + PYQS_DATA.length);
    const entries = Object.values(solvedMap || {});
    const total = entries.length;
    const correct = entries.filter((e) => e?.correct).length;
    const wrong = total - correct;
    const unattempted = Math.max(0, allPoolCount - total);
    const estScore = correct * 4 - wrong;
    const bySubject = ['Biology', 'Chemistry', 'Physics'].map((sub) => {
      const subE = entries.filter((e) => e?.subject === sub);
      const c = subE.filter((e) => e?.correct).length;
      const w = subE.length - c;
      return {
        subject: sub,
        total: subE.length,
        correct: c,
        wrong: w,
        accuracy: subE.length ? Math.round((c / subE.length) * 100) : 0,
      };
    });
    return {
      total,
      correct,
      wrong,
      unattempted,
      estScore,
      accuracy: total ? Math.round((correct / total) * 100) : 0,
      bySubject,
    };
  }, [solvedMap, unlockedPaidQbank.length]);

  // Explicit Light / Dark Theme Tokens
  const t = dark
    ? {
        bg: 'bg-[#070B14] text-slate-100',
        sidebar: 'bg-[#0B1220] border-white/10',
        header: 'bg-[#0B1220]/90 border-white/10',
        surface: 'bg-[#0F172A] border-white/10 shadow-sm',
        surfaceSoft: 'bg-[#0B1220]/70 border-white/10',
        input: 'bg-[#0B1220] border-white/15 text-slate-100 placeholder:text-slate-500 focus:border-[#00D4FF] outline-none',
        muted: 'text-slate-400',
        navInactive: 'hover:bg-white/5 text-slate-300',
        border: 'border-white/10',
        chipBtn: 'bg-white/10 hover:bg-white/15 text-slate-200',
        textStrong: 'text-slate-100',
        accent: 'text-[#00D4FF]',
        accent2: 'text-violet-400',
        correctText: 'text-emerald-400',
        wrongText: 'text-rose-400',
      }
    : {
        bg: 'bg-slate-50 text-slate-900',
        sidebar: 'bg-white border-slate-200',
        header: 'bg-white/90 border-slate-200',
        surface: 'bg-white border-slate-200 shadow-sm',
        surfaceSoft: 'bg-slate-50 border-slate-200',
        input: 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-[#0088FF] outline-none',
        muted: 'text-slate-600',
        navInactive: 'hover:bg-slate-100 text-slate-700',
        border: 'border-slate-200',
        chipBtn: 'bg-slate-200/80 hover:bg-slate-300/80 text-slate-800',
        textStrong: 'text-slate-900',
        accent: 'text-[#0088FF]',
        accent2: 'text-violet-600',
        correctText: 'text-emerald-700',
        wrongText: 'text-rose-700',
      };

  // Sidebar Navigation
  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'polls', label: 'Daily Polls & Rank', icon: BarChart3, badge: polls.length || null },
    { id: 'calendar', label: 'Study Calendar', icon: CalendarIcon },
    { id: 'cbt', label: 'CBT Tests', icon: Play },
    { id: 'qbank', label: 'Practice & Q-Bank', icon: Brain },
    { id: 'pyqs', label: 'PYQs Archive', icon: BookOpen },
    { id: 'mistakes', label: 'Mistake Notebook', icon: Flame, badge: mistakes.length || null },
    { id: 'notes', label: 'NCERT & Pro Notes', icon: FileText },
    { id: 'omr', label: 'OMR & Check-In', icon: Grid },
    { id: 'mentors', label: '1-on-1 Mentors', icon: Users },
    { id: 'pricing', label: 'Pricing & Bundles', icon: Crown },
    { id: 'purchases', label: 'My Purchases', icon: ShoppingBag, badge: myPayments.length || null },
    { id: 'profile', label: 'My Profile', icon: User },
    ...(effectiveRole === 'mentor' || effectiveRole === 'moderator' || isOwner
      ? [{ id: 'mentor_hub', label: effectiveRole === 'moderator' ? 'Moderator Hub' : 'Mentor Hub', icon: UserCheck }]
      : []),
    ...(effectiveRole === 'test_uploader' || effectiveRole === 'content_editor' || effectiveRole === 'admin' || isOwner
      ? [{ id: 'uploader', label: 'Uploader Studio', icon: Upload }]
      : []),
    ...(effectiveRole === 'admin' || isOwner
      ? [{ id: 'admin', label: isOwner ? 'Super Admin' : 'Admin Panel', icon: Shield }]
      : []),
  ];

  // Countdowns for NEET UG 2027 & 2028
  const neet2027Ms = new Date('2027-05-02T14:00:00+05:30').getTime();
  const neet2028Ms = new Date('2028-05-07T14:00:00+05:30').getTime();
  const cd27 = getCountdownParts(neet2027Ms, nowMs);
  const cd28 = getCountdownParts(neet2028Ms, nowMs);
  const sun27 = getSundaysBetween(nowMs, neet2027Ms);
  const sun28 = getSundaysBetween(nowMs, neet2028Ms);

  const allQbank = useMemo(() => [...FREE_QBANK, ...unlockedPaidQbank], [unlockedPaidQbank]);
  const allNotes = useMemo(() => {
    const map = new Map();
    FREE_NOTES.forEach((n) => map.set(n.id, n));
    paidNotesCatalog.forEach((n) => map.set(n.id, { ...n, isFree: false }));
    unlockedPaidNotes.forEach((n) => map.set(n.id, { ...n, isFree: false, unlocked: true }));
    return Array.from(map.values());
  }, [paidNotesCatalog, unlockedPaidNotes]);

  const topBannerNotif = visibleAnnouncements[0] || null;

  return (
    <AppErrorBoundary>
      <div className={`min-h-screen flex ${t.bg} font-sans antialiased`}>
        {/* DESKTOP SIDEBAR */}
        <aside className={`hidden lg:flex flex-col w-64 shrink-0 border-r ${t.sidebar} sticky top-0 h-screen`}>
          <div className={`p-4 border-b ${t.border}`}>
            <BrandLogo accentClass={t.accent} />
          </div>
          <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 shadow-md shadow-[#0088FF]/25'
                      : t.navInactive
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </span>
                  {item.badge ? (
                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-extrabold ${active ? 'bg-slate-950/20 text-slate-950' : 'bg-rose-500/20 text-rose-400'}`}>
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
          <div className={`p-3 border-t ${t.border}`}>
            {sessionUser ? (
              <div className={`p-3 rounded-xl border ${t.surfaceSoft} space-y-2`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold truncate">{profile?.full_name || 'Student'}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-extrabold uppercase bg-[#0088FF]/20 ${t.accent}`}>
                    {actualRole}
                  </span>
                </div>
                <div className={`text-[10px] font-mono truncate ${t.muted}`}>{currentEmail}</div>
                <button
                  onClick={handleSignOut}
                  className="w-full py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 text-[11px] font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" /> Sign Out
                </button>
              </div>
            ) : (
              <button
                onClick={() => setAuthModalOpen(true)}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogIn className="w-4 h-4" /> Sign In / Sign Up
              </button>
            )}
          </div>
        </aside>

        {/* MOBILE DRAWER */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm" onClick={() => setMobileMenuOpen(false)} />
            <div className={`relative w-72 max-w-[82vw] h-full border-r flex flex-col ${t.sidebar}`}>
              <div className={`p-4 border-b flex items-center justify-between ${t.border}`}>
                <BrandLogo accentClass={t.accent} />
                <button onClick={() => setMobileMenuOpen(false)} className={`p-2 rounded-xl cursor-pointer ${t.chipBtn}`}><X className="w-4 h-4" /></button>
              </div>
              <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => { setTab(item.id); setMobileMenuOpen(false); }}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold cursor-pointer ${
                        active ? 'bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950' : t.navInactive
                      }`}
                    >
                      <span className="flex items-center gap-2.5"><Icon className="w-4 h-4" /> {item.label}</span>
                    </button>
                  );
                })}
              </nav>
              <div className={`p-3 border-t ${t.border}`}>
                {sessionUser ? (
                  <button
                    onClick={() => { setMobileMenuOpen(false); handleSignOut(); }}
                    className="w-full py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" /> Logout ({profile?.full_name?.split(' ')[0] || 'Account'})
                  </button>
                ) : (
                  <button
                    onClick={() => { setMobileMenuOpen(false); setAuthModalOpen(true); }}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <LogIn className="w-4 h-4" /> Sign In / Sign Up
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* MAIN COLUMN */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* TOP HEADER */}
          <header className={`sticky top-0 z-30 border-b backdrop-blur-md px-4 lg:px-6 h-16 flex items-center justify-between gap-3 ${t.header}`}>
            <div className="flex items-center gap-3 min-w-0">
              <button onClick={() => setMobileMenuOpen(true)} className={`lg:hidden p-2 rounded-xl cursor-pointer ${t.chipBtn}`}>
                <Menu className="w-5 h-5" />
              </button>
              <h1 className="text-sm sm:text-base font-black truncate capitalize">
                {navItems.find((n) => n.id === tab)?.label || 'Dashboard'}
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isOwner && (
                <select
                  value={viewAsRole}
                  onChange={(e) => setViewAsRole(e.target.value)}
                  className={`hidden sm:block px-2.5 py-1.5 rounded-xl text-[11px] font-mono font-bold border cursor-pointer ${t.input}`}
                  title="Preview app as another role"
                >
                  <option value="actual">View: Super Admin</option>
                  <option value="student">View: Student</option>
                  <option value="mentor">View: Mentor</option>
                  <option value="moderator">View: Moderator</option>
                  <option value="test_uploader">View: Uploader</option>
                </select>
              )}

              {/* Notification Bell (Only visible when signed in) */}
              {sessionUser && (
                <div className="relative">
                  <button
                    onClick={() => setNotifOpen((p) => !p)}
                    className={`relative p-2.5 rounded-xl border cursor-pointer ${t.surface}`}
                    aria-label="Notifications"
                  >
                    <Bell className={`w-4 h-4 ${t.accent}`} />
                    {totalUnreadBellCount > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold flex items-center justify-center">
                        {totalUnreadBellCount}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div className={`absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border shadow-2xl p-4 space-y-3 z-50 ${t.surface}`}>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold">Notifications ({visibleAnnouncements.length + newInterestLeads.length})</span>
                        <div className="flex items-center gap-2">
                          {unreadNotifs.length > 0 && (
                            <button onClick={markAllNotifsRead} className={`text-[11px] font-bold cursor-pointer ${t.accent}`}>
                              Mark all read
                            </button>
                          )}
                          <button onClick={() => setNotifOpen(false)} className={`p-1 rounded-lg cursor-pointer ${t.chipBtn}`}><X className="w-3.5 h-3.5" /></button>
                        </div>
                      </div>
                      <div className="space-y-2 max-h-80 overflow-y-auto">
                        {/* Live 1-on-1 Interested Student Alerts for Mentor & Super Admin */}
                        {newInterestLeads.map((lead) => (
                          <div key={`lead-${lead.id}`} className="p-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-xs space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 text-[9px] font-mono font-extrabold uppercase inline-flex items-center gap-1">
                                <Sparkles className="w-2.5 h-2.5" /> Interested Student
                              </span>
                              <button
                                onClick={() => handleMarkInterestStatus(lead.id, 'contacted')}
                                className="px-2 py-0.5 rounded bg-emerald-500 text-slate-950 text-[10px] font-extrabold cursor-pointer"
                              >
                                Mark Seen ✓
                              </button>
                            </div>
                            <div className="font-extrabold">
                              {lead.student_name} → <span className={t.accent}>{lead.mentor_name}</span>
                            </div>
                            <div className={`text-[11px] ${t.textStrong}`}>"{lead.message}"</div>
                            <div className={`text-[10px] font-mono ${t.muted}`}>
                              {lead.student_email}{lead.student_phone ? ` • ${lead.student_phone}` : ''}
                            </div>
                          </div>
                        ))}
                        {visibleAnnouncements.length === 0 && newInterestLeads.length === 0 ? (
                          <div className={`text-xs text-center py-6 ${t.muted}`}>No notifications yet.</div>
                        ) : (
                          visibleAnnouncements.map((a) => (
                            <div key={a.id} className={`p-3 rounded-xl border text-xs space-y-1 ${a.is_pinned ? 'border-amber-400/50 bg-amber-500/10' : t.surfaceSoft}`}>
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {a.is_pinned && <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-500 text-[9px] font-extrabold inline-flex items-center gap-0.5"><Pin className="w-2.5 h-2.5" /> Pinned</span>}
                                  <span className={`text-[10px] font-mono font-bold ${t.accent}`}>{formatRoleLabel(a.sender_role)}</span>
                                </div>
                                {canPinNotifs && (
                                  <button
                                    onClick={() => handleTogglePinBroadcast(a)}
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${t.chipBtn}`}
                                  >
                                    {a.is_pinned ? 'Unpin' : 'Pin'}
                                  </button>
                                )}
                              </div>
                              <div className="font-extrabold">{a.title}</div>
                              <div className={`text-[11px] ${t.muted}`}>{a.message}</div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <button
                onClick={() => setDark((d) => !d)}
                className={`p-2.5 rounded-xl border cursor-pointer ${t.surface}`}
                aria-label="Toggle theme"
              >
                {dark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
              </button>

              {sessionUser ? (
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setTab('profile')}
                    className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${t.surface}`}
                    title="Open My Profile"
                  >
                    <User className={`w-3.5 h-3.5 ${t.accent}`} />
                    <span className="max-w-[90px] truncate">{profile?.full_name?.split(' ')[0] || 'Profile'}</span>
                  </button>
                  <button
                    onClick={handleSignOut}
                    className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    title="Logout"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Logout</span>
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setAuthModalOpen(true)}
                  className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 text-xs font-extrabold cursor-pointer"
                >
                  Sign In
                </button>
              )}
            </div>
          </header>

          {/* MAIN WORKSPACE */}
          <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto space-y-6">
            {/* 1. DASHBOARD */}
            {tab === 'dashboard' && (
              <div className="space-y-5">
                {/* Live Offer / Announcement Banners controlled by Super Admin */}
                <BannerStrip banners={banners} onNavigate={setTab} t={t} />
                {/* Pinned / Latest Notification Strip (Only when signed in) */}
                {sessionUser && topBannerNotif && (
                  <div className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 ${topBannerNotif.is_pinned ? 'border-amber-400/50 bg-amber-500/10' : 'border-[#0088FF]/30 bg-[#0088FF]/10'}`}>
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 text-[10px] font-mono font-extrabold uppercase">
                        {topBannerNotif.is_pinned && <span className="text-amber-500 inline-flex items-center gap-1"><Pin className="w-3 h-3" /> Pinned</span>}
                        <span className={t.accent}>{formatRoleLabel(topBannerNotif.sender_role)} Broadcast</span>
                      </div>
                      <div className="text-xs sm:text-sm font-extrabold">{topBannerNotif.title}</div>
                      <div className={`text-xs ${t.muted}`}>{topBannerNotif.message}</div>
                    </div>
                    {canPinNotifs && (
                      <button
                        onClick={() => handleTogglePinBroadcast(topBannerNotif)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 ${t.chipBtn}`}
                      >
                        <Pin className="w-3.5 h-3.5" /> {topBannerNotif.is_pinned ? 'Unpin' : 'Pin'}
                      </button>
                    )}
                  </div>
                )}

                {/* NEET 2027 & 2028 Countdowns */}
                <div className="grid md:grid-cols-2 gap-4">
                  {[
                    { title: 'NEET UG 2027', sub: '2 May 2027 • 2:00 PM IST', cd: cd27, suns: sun27, accent: t.accent },
                    { title: 'NEET UG 2028', sub: '7 May 2028 • 2:00 PM IST', cd: cd28, suns: sun28, accent: t.accent2 },
                  ].map((exam) => (
                    <div key={exam.title} className={`rounded-2xl border p-5 space-y-4 ${t.surface}`}>
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className={`text-sm font-black ${exam.accent}`}>{exam.title}</div>
                          <div className={`text-[11px] font-mono ${t.muted}`}>{exam.sub}</div>
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-500 text-[10px] font-mono font-extrabold">
                          {exam.suns} Sundays Left
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-2 text-center">
                        {[
                          { v: exam.cd.days, l: 'DAYS' },
                          { v: exam.cd.hrs, l: 'HRS' },
                          { v: exam.cd.mins, l: 'MIN' },
                          { v: exam.cd.secs, l: 'SEC' },
                        ].map((unit) => (
                          <div key={unit.l} className={`p-2.5 rounded-xl border ${t.surfaceSoft}`}>
                            <div className="text-lg font-black font-mono">{String(unit.v).padStart(2, '0')}</div>
                            <div className={`text-[9px] font-mono font-bold ${t.muted}`}>{unit.l}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Live Solving Telemetry + Student Performance Graph + Topper Benchmarks */}
                <div className="grid lg:grid-cols-12 gap-4">
                  <div className={`lg:col-span-7 rounded-2xl border p-5 space-y-4 ${t.surface}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className={`text-[10px] font-mono font-extrabold uppercase ${t.accent}`}>Live Solving Telemetry & Graph</div>
                        <h3 className="text-sm font-extrabold">Your Question Solving Report</h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono font-extrabold">
                        <span className={`px-2.5 py-1 rounded-full bg-[#0088FF]/15 ${t.accent}`}>Solved: {solvingStats.total}</span>
                        <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-500">✓ {solvingStats.correct}</span>
                        <span className="px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-500">✕ {solvingStats.wrong}</span>
                        <span className={`px-2.5 py-1 rounded-full ${t.chipBtn}`}>Left: {solvingStats.unattempted}</span>
                      </div>
                    </div>

                    {/* KPI Strip: Time Spent, Accuracy, Net Score (+4/-1) */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className={`p-3 rounded-xl border ${t.surfaceSoft}`}>
                        <div className={`text-[9px] font-mono font-bold uppercase ${t.muted}`}>Time Spent</div>
                        <div className="text-sm font-black font-mono mt-0.5">
                          {Math.floor(studySecs / 3600)}h {String(Math.floor((studySecs % 3600) / 60)).padStart(2, '0')}m
                        </div>
                      </div>
                      <div className={`p-3 rounded-xl border ${t.surfaceSoft}`}>
                        <div className={`text-[9px] font-mono font-bold uppercase ${t.muted}`}>Accuracy</div>
                        <div className="text-sm font-black font-mono text-emerald-500 mt-0.5">{solvingStats.accuracy}%</div>
                      </div>
                      <div className={`p-3 rounded-xl border ${t.surfaceSoft}`}>
                        <div className={`text-[9px] font-mono font-bold uppercase ${t.muted}`}>Net Score</div>
                        <div className={`text-sm font-black font-mono mt-0.5 ${t.accent}`}>{solvingStats.estScore >= 0 ? `+${solvingStats.estScore}` : solvingStats.estScore}</div>
                      </div>
                      <div className={`p-3 rounded-xl border ${t.surfaceSoft}`}>
                        <div className={`text-[9px] font-mono font-bold uppercase ${t.muted}`}>Mocks Taken</div>
                        <div className="text-sm font-black font-mono text-amber-500 mt-0.5">{examHistory.length}</div>
                      </div>
                    </div>

                    {/* Subject-wise Performance Bars */}
                    <div className="grid sm:grid-cols-3 gap-3">
                      {solvingStats.bySubject.map((s) => (
                        <div key={s.subject} className={`p-3.5 rounded-xl border space-y-2 ${t.surfaceSoft}`}>
                          <div className="flex items-center justify-between text-xs font-bold">
                            <span>{s.subject}</span>
                            <span className={`font-mono ${t.accent}`}>{s.accuracy}%</span>
                          </div>
                          <div className={`h-2 rounded-full overflow-hidden ${dark ? 'bg-slate-800' : 'bg-slate-200'}`}>
                            <div className="h-full bg-gradient-to-r from-[#0088FF] to-[#00D4FF]" style={{ width: `${s.accuracy}%` }} />
                          </div>
                          <div className={`text-[10px] font-mono flex justify-between ${t.muted}`}>
                            <span className="text-emerald-500">✓ {s.correct}</span>
                            <span className="text-rose-500">✕ {s.wrong}</span>
                            <span>{s.total} Qs</span>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* SVG Mock Score & Accuracy Trend Graph */}
                    <div className={`p-4 rounded-xl border space-y-2 ${t.surfaceSoft}`}>
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className="font-bold">Score & Accuracy Trend Graph</span>
                        <span className={t.muted}>{examHistory.length > 0 ? `Last ${Math.min(6, examHistory.length)} CBT Mocks` : 'Subject Accuracy Snapshot'}</span>
                      </div>
                      <svg viewBox="0 0 360 110" className="w-full h-28 overflow-visible">
                        <line x1="20" y1="90" x2="345" y2="90" stroke={dark ? '#334155' : '#cbd5e1'} strokeWidth="1" />
                        <line x1="20" y1="50" x2="345" y2="50" stroke={dark ? '#1e293b' : '#e2e8f0'} strokeDasharray="3 3" strokeWidth="1" />
                        <line x1="20" y1="15" x2="345" y2="15" stroke={dark ? '#1e293b' : '#e2e8f0'} strokeDasharray="3 3" strokeWidth="1" />
                        {(() => {
                          const dataPts = examHistory.length > 0
                            ? examHistory.slice(0, 6).reverse().map((h, i) => ({
                                label: `M${i + 1}`,
                                pct: Math.max(0, Math.min(100, Number(h.accuracy) || 0)),
                              }))
                            : solvingStats.bySubject.map((s) => ({
                                label: s.subject.slice(0, 3),
                                pct: s.accuracy,
                              }));
                          const step = dataPts.length > 1 ? 280 / (dataPts.length - 1) : 0;
                          const coords = dataPts.map((d, i) => ({
                            x: dataPts.length > 1 ? 40 + i * step : 180,
                            y: 90 - (d.pct / 100) * 70,
                            label: d.label,
                            pct: d.pct,
                          }));
                          const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');
                          return (
                            <>
                              {coords.length > 1 && (
                                <path d={linePath} fill="none" stroke="#00D4FF" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                              )}
                              {coords.map((c, i) => (
                                <g key={i}>
                                  <rect x={c.x - 10} y={c.y} width="20" height={Math.max(2, 90 - c.y)} rx="4" fill="#0088FF" fillOpacity="0.22" />
                                  <circle cx={c.x} cy={c.y} r="4.5" fill="#00D4FF" />
                                  <text x={c.x} y={Math.max(10, c.y - 8)} textAnchor="middle" fill={dark ? '#e2e8f0' : '#0f172a'} fontSize="9" fontFamily="monospace" fontWeight="700">{c.pct}%</text>
                                  <text x={c.x} y="104" textAnchor="middle" fill={dark ? '#94a3b8' : '#475569'} fontSize="9" fontFamily="monospace">{c.label}</text>
                                </g>
                              ))}
                            </>
                          );
                        })()}
                      </svg>
                    </div>
                  </div>

                  <div className={`lg:col-span-5 rounded-2xl border p-5 space-y-3 ${t.surface}`}>
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-[10px] font-mono font-extrabold text-amber-500 uppercase">Rank Calibration</div>
                        <h3 className="text-sm font-extrabold">NEET Topper Benchmarks</h3>
                      </div>
                      <Trophy className="w-4 h-4 text-amber-500" />
                    </div>
                    <div className="space-y-2">
                      {NEET_TOPPERS.map((tp) => (
                        <div key={tp.name} className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs ${t.surfaceSoft}`}>
                          <div>
                            <div className="font-extrabold">{tp.name}</div>
                            <div className={`text-[10px] font-mono ${t.muted}`}>Bio {tp.bio} • Chem {tp.chem} • Phy {tp.phy}</div>
                          </div>
                          <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-500 font-mono font-extrabold">{tp.score}/720</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 1.5 DAILY TIMED POLLS & LEADERBOARD */}
            {tab === 'polls' && (
              <DailyPollArena
                polls={polls}
                pollVotes={pollVotes}
                onVotePoll={handleVotePoll}
                sessionUser={sessionUser}
                profile={profile}
                sbRef={sbRef}
                onRequireLogin={() => setAuthModalOpen(true)}
                t={t}
              />
            )}

            {/* 1.6 INTERACTIVE ACADEMIC STUDY CALENDAR */}
            {tab === 'calendar' && (
              <AcademicCalendar
                solvedMap={solvedMap}
                pollVotes={pollVotes}
                checkins={checkins}
                dbDailyLogs={dbDailyLogs}
                studySecs={studySecs}
                t={t}
              />
            )}

            {/* 2. CBT TESTS */}
            {tab === 'cbt' && (
              <div className="space-y-5">
                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[FREE_DEMO_TEST, ...proTestsCatalog].map((test) => {
                    const unlocked = test.isFree || hasPaidAccess('test', test.id);
                    return (
                      <div key={test.id} className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 ${t.surface}`}>
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-extrabold ${test.isFree ? 'bg-emerald-500/20 text-emerald-500' : `bg-[#0088FF]/20 ${t.accent}`}`}>
                              {test.pack || 'Pro CBT'}
                            </span>
                            <span className="text-[11px] font-mono text-amber-500 font-bold">{test.duration} mins</span>
                          </div>
                          <h3 className="text-sm font-extrabold">{test.title}</h3>
                          <p className={`text-xs font-mono ${t.muted}`}>
                            {test.question_count || test.questions?.length || 0} Questions • +4 / -1 NTA Marking
                          </p>
                        </div>
                        <button
                          onClick={() => handleLaunchTest(test)}
                          className={`w-full py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer ${
                            unlocked
                              ? 'bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950'
                              : 'bg-amber-500/15 text-amber-500 border border-amber-500/30 hover:bg-amber-500/25'
                          }`}
                        >
                          {unlocked ? <><Play className="w-3.5 h-3.5" /> Start CBT Exam →</> : <><Lock className="w-3.5 h-3.5" /> Unlock ₹{settings.test_price || 19}</>}
                        </button>
                      </div>
                    );
                  })}
                </div>

                {examHistory.length > 0 && (
                  <div className={`rounded-2xl border p-5 space-y-3 ${t.surface}`}>
                    <h3 className="text-sm font-extrabold">Recent CBT Attempts</h3>
                    <div className="space-y-2">
                      {examHistory.slice(0, 6).map((h, i) => (
                        <div key={i} className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${t.surfaceSoft}`}>
                          <div>
                            <div className="font-bold">{h.title}</div>
                            <div className={`text-[10px] font-mono ${t.muted}`}>{h.at}</div>
                          </div>
                          <span className={`font-mono font-extrabold ${t.accent}`}>
                            {h.pendingServerGrade ? `Submitted (${h.attempted}/${h.total} attempted)` : `${h.score}/${h.maxScore} (${h.accuracy}%)`}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 3. PRACTICE & Q-BANK */}
            {tab === 'qbank' && (
              <QBankSection
                questions={allQbank}
                solvedMap={solvedMap}
                onAnswer={handleAnswerQuestion}
                isStaff={isStaffMember}
                settings={settings}
                onUnlock={() => setCheckoutItem({ type: 'qbank', key: 'all', title: 'Full Chapterwise Q-Bank Pack', price: Number(settings.notes_bundle_price) || 149 })}
                t={t}
              />
            )}

            {/* 4. PYQs ARCHIVE */}
            {tab === 'pyqs' && (
              <div className="space-y-4">
                {PYQS_DATA.map((q) => {
                  const ansObj = solvedMap[q.id];
                  return (
                    <div key={q.id} className={`rounded-2xl border p-5 space-y-3 ${t.surface}`}>
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className={`font-extrabold ${t.accent}`}>NEET {q.year} • {q.subject}</span>
                        <span className={t.muted}>{q.chapter}</span>
                      </div>
                      <div className="text-sm font-bold">{q.q}</div>
                      <div className="grid sm:grid-cols-2 gap-2">
                        {q.opts.map((opt, idx) => {
                          const revealed = Boolean(ansObj);
                          let cls = t.surfaceSoft;
                          if (revealed && idx === q.ans) cls = `border-emerald-500/60 bg-emerald-500/15 ${t.correctText}`;
                          else if (revealed && ansObj.picked === idx) cls = `border-rose-500/60 bg-rose-500/15 ${t.wrongText}`;
                          return (
                            <button
                              key={idx}
                              onClick={() => handleAnswerQuestion(q, idx)}
                              className={`p-3 rounded-xl border text-left text-xs font-bold cursor-pointer ${cls}`}
                            >
                              {String.fromCharCode(65 + idx)}. {opt}
                            </button>
                          );
                        })}
                      </div>
                      {ansObj && <div className="p-3 rounded-xl bg-[#0088FF]/10 border border-[#0088FF]/30 text-xs">{q.exp}</div>}
                    </div>
                  );
                })}
              </div>
            )}

            {/* 5. MISTAKE NOTEBOOK */}
            {tab === 'mistakes' && (
              <div className="space-y-4">
                {mistakes.length === 0 ? (
                  <div className={`rounded-2xl border p-10 text-center space-y-2 ${t.surface}`}>
                    <Flame className="w-8 h-8 text-emerald-500 mx-auto" />
                    <div className="text-sm font-extrabold">Mistake Notebook is Clean!</div>
                    <p className={`text-xs ${t.muted}`}>Any wrong answer in Q-Bank or PYQs is automatically logged here for revision.</p>
                  </div>
                ) : (
                  mistakes.map((m) => (
                    <div key={m.id} className={`rounded-2xl border p-5 space-y-2.5 ${t.surface}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono font-bold text-rose-500">{m.subject} • {m.chapter}</span>
                        <button
                          onClick={() => setMistakes((p) => p.filter((x) => x.id !== m.id))}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-500 text-[11px] font-extrabold cursor-pointer"
                        >
                          Mark Mastered ✓
                        </button>
                      </div>
                      <div className="text-sm font-bold">{m.q}</div>
                      <div className="text-xs text-emerald-500 font-bold">Correct: {m.opts?.[m.ans]}</div>
                      {m.exp && <div className={`text-xs ${t.muted}`}>{m.exp}</div>}
                    </div>
                  ))
                )}
              </div>
            )}

            {/* 6. NCERT & PRO NOTES (WITH ANTI-LEAK EMAIL WATERMARK) */}
            {tab === 'notes' && (
              <div className="grid md:grid-cols-2 gap-4">
                {allNotes.map((n) => {
                  const unlocked = n.isFree || n.unlocked || hasPaidAccess('note', n.id);
                  return (
                    <div key={n.id} className={`relative overflow-hidden rounded-2xl border p-5 space-y-3 ${t.surface}`}>
                      {!n.isFree && unlocked && currentEmail && (
                        <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center opacity-[0.06] -rotate-12 text-lg font-mono font-black tracking-widest">
                          {currentEmail}
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-extrabold bg-[#0088FF]/20 ${t.accent}`}>
                          {n.subject} • {n.chapter}
                        </span>
                        <span className={`text-[10px] font-mono font-extrabold ${n.isFree ? 'text-emerald-500' : 'text-amber-500'}`}>
                          {n.isFree ? 'FREE NCERT' : unlocked ? 'PRO UNLOCKED' : `₹${settings.chapter_price || 9}`}
                        </span>
                      </div>
                      <h3 className="text-sm font-extrabold">{n.title}</h3>
                      {unlocked && n.body ? (
                        <pre className={`whitespace-pre-wrap font-sans text-xs leading-relaxed p-3.5 rounded-xl border ${t.surfaceSoft}`}>
                          {n.body}
                        </pre>
                      ) : (
                        <div className={`p-4 rounded-xl border text-center space-y-2.5 ${t.surfaceSoft}`}>
                          <Lock className="w-5 h-5 text-amber-500 mx-auto" />
                          <p className={`text-xs ${t.muted}`}>Unlock this high-yield chapter note with instant UPI verification.</p>
                          <button
                            onClick={() => setCheckoutItem({ type: 'note', key: n.id, title: n.title, price: Number(settings.chapter_price) || 9 })}
                            className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-extrabold cursor-pointer"
                          >
                            Unlock Note ₹{settings.chapter_price || 9} →
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* 7. OMR & DAILY CHECK-IN */}
            {tab === 'omr' && (
              <OmrCheckinPanel checkins={checkins} onAddCheckin={(c) => { setCheckins((p) => [c, ...p]); notify('Daily check-in logged ✓', 'success'); }} t={t} />
            )}

            {/* 8. 1-ON-1 MENTORS */}
            {tab === 'mentors' && (
              <div className="space-y-4">
                {isOwner && (
                  <div className={`rounded-2xl border border-[#00D4FF]/30 p-3.5 flex flex-wrap items-center justify-between gap-2 ${t.surface}`}>
                    <span className={`text-xs font-bold ${t.accent}`}>Super Admin Quick Action: Add, edit, or upload photos for any mentor profile.</span>
                    <button
                      onClick={() => { setTab('admin'); setAdminSubTab('mentors'); }}
                      className="px-3.5 py-1.5 rounded-xl bg-[#0088FF] text-white text-xs font-extrabold cursor-pointer"
                    >
                      Open Mentors Studio →
                    </button>
                  </div>
                )}
                {(mentors || []).filter((m) => m.is_active !== false).length === 0 ? (
                  <div className={`rounded-2xl border p-8 text-center text-xs ${t.surface} ${t.muted}`}>
                    No active mentor profiles right now. Super Admin can publish mentors from <strong>Mentors Studio</strong>.
                  </div>
                ) : (
                  <div className="grid md:grid-cols-3 gap-4">
                    {(mentors || []).filter((m) => m.is_active !== false).map((m) => {
                      const callPrice = Number(m.call_price ?? 199);
                      const callNote = m.call_note || '30-min 1-on-1 NEET Strategy & Doubt Call';
                      return (
                        <div key={m.id} className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 ${t.surface}`}>
                          <div className="space-y-3">
                            <div className="flex items-center gap-3.5">
                              <MentorPhotoAvatar photoUrl={m.photo_url} name={m.name} size="md" />
                              <div className="min-w-0">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-extrabold bg-[#0088FF]/20 inline-block mb-1 ${t.accent}`}>{m.college || 'Top Govt Medical'}</span>
                                <h3 className="text-base font-extrabold truncate">{m.name}</h3>
                                <div className="text-xs font-mono text-amber-500 font-bold">{m.rank}</div>
                              </div>
                            </div>
                            <div className="flex items-center justify-between text-[11px]">
                              <span className={`font-bold ${t.textStrong}`}>{m.specialty}</span>
                              <span className="font-mono text-emerald-500 font-bold shrink-0">{m.slots} slots left</span>
                            </div>
                            {m.bio && <p className={`text-xs leading-relaxed ${t.muted}`}>{m.bio}</p>}
                            <div className={`p-3 rounded-xl border space-y-1 ${t.surfaceSoft}`}>
                              <div className="flex items-center justify-between gap-2">
                                <span className={`text-[10px] font-mono font-extrabold uppercase ${t.accent}`}>1-on-1 Call Session</span>
                                <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-500 text-xs font-mono font-black">
                                  {callPrice > 0 ? `₹${callPrice}` : 'FREE'}
                                </span>
                              </div>
                              <div className={`text-[11px] ${t.muted}`}>{callNote}</div>
                            </div>
                          </div>
                          <div className="space-y-2">
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => {
                                  if (callPrice > 0) {
                                    setCheckoutItem({
                                      type: 'mentorship_call',
                                      key: `call-${m.id}`,
                                      title: `1-on-1 Call: ${m.name} (${callNote})`,
                                      price: callPrice,
                                    });
                                  } else {
                                    setBookings((p) => [{ id: Date.now(), mentor: m.name, student: currentEmail || 'Guest Student', at: new Date().toLocaleString() }, ...p]);
                                    notify(`Free 1-on-1 call request booked with ${m.name} ✓`, 'success');
                                  }
                                }}
                                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 text-xs font-extrabold cursor-pointer"
                              >
                                {callPrice > 0 ? `Book Call ₹${callPrice} →` : 'Book Free Call →'}
                              </button>
                              {isOwner && (
                                <button
                                  onClick={() => { setTab('admin'); setAdminSubTab('mentors'); }}
                                  className={`px-3 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${t.chipBtn} ${t.accent}`}
                                  title="Edit price, note & photo in Mentors Studio"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            <button
                              onClick={() => setInterestModalMentor(m)}
                              className={`w-full py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-500 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer`}
                            >
                              <MessageSquare className="w-3.5 h-3.5" /> Interested? Send Message →
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* 9. PRICING & BUNDLES */}
            {tab === 'pricing' && (
              <div className="grid md:grid-cols-3 gap-4">
                {[
                  { key: 'notes_bundle', type: 'note', title: 'Complete NCERT & Pro Notes Bundle', price: Number(settings.notes_bundle_price) || 149, perks: ['All High-Yield Bio/Chem/Phy Notes', 'Formula & Reaction Maps', 'Lifetime NEET 2027 Access'] },
                  { key: 'test_series', type: 'test', title: 'NEET 2027 Precision CBT Test Series', price: Number(settings.test_series_price) || 299, featured: true, perks: ['All Grand Tests & Part Tests', 'NTA Exact CBT Interface', 'Topper Rank Calibration'] },
                  { key: 'mentorship_pro', type: 'all', title: '1-on-1 Mentorship Pro (All Access)', price: Number(settings.mentorship_pro_price) || 999, perks: ['Everything Unlocked (Tests + Notes + Q-Bank)', 'Weekly AIIMS/MAMC Mentor Calls', 'Personal Mistake & Study Plan'] },
                ].map((plan) => (
                  <div key={plan.key} className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 ${plan.featured ? 'border-[#00D4FF]/60 bg-[#0088FF]/10' : t.surface}`}>
                    <div className="space-y-3">
                      {plan.featured && <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-extrabold bg-[#00D4FF] text-slate-950">MOST POPULAR</span>}
                      <h3 className="text-base font-extrabold">{plan.title}</h3>
                      <div className={`text-3xl font-black font-mono ${t.accent}`}>₹{plan.price}</div>
                      <ul className="space-y-1.5 text-xs">
                        {plan.perks.map((pk) => (
                          <li key={pk} className="flex items-center gap-2"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" /> {pk}</li>
                        ))}
                      </ul>
                    </div>
                    <button
                      onClick={() => setCheckoutItem({ type: plan.type, key: plan.key, title: plan.title, price: plan.price })}
                      className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 text-xs font-extrabold cursor-pointer"
                    >
                      Unlock via UPI →
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* 9.5 MY PURCHASES */}
            {tab === 'purchases' && (
              <MyPurchasesPanel
                sessionUser={sessionUser}
                profile={profile}
                isStaffMember={isStaffMember}
                studentAccess={studentAccess}
                myPayments={myPayments}
                onOpenLogin={() => setAuthModalOpen(true)}
                onNavigate={setTab}
                onRefresh={() => syncLiveDb()}
                t={t}
              />
            )}

            {/* 9.6 MY PROFILE */}
            {tab === 'profile' && (
              <ProfilePanel
                sessionUser={sessionUser}
                profile={profile}
                actualRole={actualRole}
                solvingStats={solvingStats}
                examHistory={examHistory}
                studySecs={studySecs}
                myPaymentsCount={myPayments.length}
                onUpdateProfile={handleUpdateOwnProfile}
                onOpenLogin={() => setAuthModalOpen(true)}
                onLogout={handleSignOut}
                onOpenPurchases={() => setTab('purchases')}
                t={t}
              />
            )}

            {/* 10. MENTOR / MODERATOR HUB */}
            {tab === 'mentor_hub' && (effectiveRole === 'mentor' || effectiveRole === 'moderator' || isOwner) && (
              <MentorHubPanel
                actualRole={actualRole}
                mentors={mentors}
                bookings={bookings}
                interests={relevantInterests}
                checkins={checkins}
                polls={polls}
                canDeletePolls={canDeletePolls}
                canPinNotifs={canPinNotifs}
                currentEmail={currentEmail}
                coupons={coupons}
                commissions={mentorCommissions}
                announcements={visibleAnnouncements}
                onUploadOwnPhoto={handleMentorSelfPhotoUpload}
                onMarkInterestStatus={handleMarkInterestStatus}
                onSendBroadcast={handleSendBroadcast}
                onUpdateBroadcast={handleUpdateBroadcast}
                onDeleteBroadcast={handleDeleteBroadcast}
                onTogglePinBroadcast={handleTogglePinBroadcast}
                onDeletePoll={handleDeletePoll}
                notify={notify}
                onAddPoll={handleAddPoll}
                t={t}
              />
            )}

            {/* 11. UPLOADER STUDIO */}
            {tab === 'uploader' && (effectiveRole === 'test_uploader' || effectiveRole === 'content_editor' || effectiveRole === 'admin' || isOwner) && (
              <UploaderStudioPanel sbRef={sbRef} notify={notify} onPublished={() => syncLiveDb()} t={t} />
            )}

            {/* 12. SUPER ADMIN / ADMIN PANEL */}
            {tab === 'admin' && (effectiveRole === 'admin' || isOwner) && (
              <div className="space-y-5">
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'approvals', label: 'Payment Approvals & Access' },
                    { id: 'broadcast', label: 'Broadcasts & Alerts' },
                    ...(isOwner ? [
                      { id: 'banners', label: `Banners & Offers (${banners.length})` },
                      { id: 'mentors', label: `Mentors Studio (${mentors.length})` },
                      { id: 'content', label: 'Content Manager (Full Edit / Delete)' },
                      { id: 'settings', label: 'Live Pricing & UPI Settings' },
                      { id: 'coupons', label: 'Promo Codes & Mentor 35% Payouts' },
                    ] : []),
                    { id: 'users', label: `Users & Roles (${allProfiles.length})` },
                  ].map((st) => (
                    <button
                      key={st.id}
                      onClick={() => setAdminSubTab(st.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer ${
                        adminSubTab === st.id ? 'bg-[#0088FF] text-white' : `${t.surface} border hover:border-[#00D4FF]/40`
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                {/* TAB A1: PAYMENT APPROVALS & MANUAL ACCESS */}
                {adminSubTab === 'approvals' && (
                  <PaymentApprovalsPanel
                    requests={paymentRequests}
                    allProfiles={allProfiles}
                    isOwner={isOwner}
                    onApprove={handleApprovePayment}
                    onReject={handleRejectPayment}
                    onManualGrant={handleManualGrantAccess}
                    t={t}
                  />
                )}

                {/* TAB A2: BROADCAST STUDIO */}
                {adminSubTab === 'broadcast' && (
                  <BroadcastStudioPanel
                    role={actualRole}
                    isOwner={isOwner}
                    canPinNotifs={canPinNotifs}
                    announcements={announcements}
                    onSendBroadcast={handleSendBroadcast}
                    onUpdateBroadcast={handleUpdateBroadcast}
                    onTogglePinBroadcast={handleTogglePinBroadcast}
                    onDeleteBroadcast={handleDeleteBroadcast}
                    t={t}
                  />
                )}

                {/* TAB A2.2: LIVE BANNERS & OFFERS MANAGER */}
                {adminSubTab === 'banners' && isOwner && (
                  <BannerManager
                    banners={banners}
                    onSaveBanner={handleSaveBanner}
                    onToggleBanner={handleToggleBanner}
                    onDeleteBanner={handleDeleteBanner}
                    t={t}
                  />
                )}

                {/* TAB A2.5: MENTORS STUDIO */}
                {adminSubTab === 'mentors' && isOwner && (
                  <MentorsStudioPanel
                    mentors={mentors}
                    allProfiles={allProfiles}
                    interests={mentorInterests}
                    onSaveMentor={handleSaveMentor}
                    onDeleteMentor={handleDeleteMentor}
                    onMarkInterestStatus={handleMarkInterestStatus}
                    onRefresh={() => syncLiveDb()}
                    notify={notify}
                    t={t}
                  />
                )}

                {/* TAB A3: CONTENT MANAGER */}
                {adminSubTab === 'content' && isOwner && (
                  <ContentManagerPanel
                    notes={unlockedPaidNotes}
                    tests={adminFullTests.length > 0 ? adminFullTests : proTestsCatalog}
                    qbank={unlockedPaidQbank}
                    polls={polls}
                    onUpdateNote={handleUpdateNote}
                    onDeleteNote={handleDeleteNote}
                    onUpdateTest={handleUpdateTest}
                    onDeleteTest={handleDeleteTest}
                    onUpdateQbank={handleUpdateQbankQuestion}
                    onDeleteQbank={handleDeleteQbankQuestion}
                    onUpdatePoll={handleUpdatePoll}
                    onDeletePoll={handleDeletePoll}
                    onRefresh={() => syncLiveDb()}
                    t={t}
                  />
                )}

                {/* TAB B: LIVE PRICING & UPI SETTINGS */}
                {adminSubTab === 'settings' && isOwner && (
                  <LiveSettingsPanel settings={settings} onSave={handleSaveSettings} t={t} />
                )}

                {/* TAB C: PROMO CODES & MENTOR AFFILIATE PAYOUTS */}
                {adminSubTab === 'coupons' && isOwner && (
                  <PromoStudioPanel
                    coupons={coupons}
                    commissions={mentorCommissions}
                    onCreatePromo={handleCreatePromo}
                    onUpdatePromo={handleUpdatePromo}
                    onTogglePromo={handleTogglePromo}
                    onDeletePromo={handleDeletePromo}
                    onMarkCommissionPaid={handleMarkCommissionPaid}
                    notify={notify}
                    t={t}
                  />
                )}

                {/* TAB D: USERS & ROLES */}
                {adminSubTab === 'users' && (
                  <UsersManagerPanel
                    allProfiles={allProfiles}
                    isOwner={isOwner}
                    onRoleChange={handleRoleChange}
                    onUpdateUser={handleUpdateUserProfile}
                    t={t}
                  />
                )}
              </div>
            )}
          </main>

          {/* COPYRIGHT FOOTER */}
          <footer className={`border-t px-6 py-4 text-center text-[11px] font-mono ${t.muted} ${t.border}`}>
            © 2026 Mentor Buddy. All rights reserved. • Built for NEET UG Aspirants
          </footer>
        </div>

        {/* AUTH MODAL (WITH 6-DIGIT EMAIL OTP + BOT HONEYPOT + CLOUDFLARE TURNSTILE) */}
        {authModalOpen && (
          <AuthModal
            sbRef={sbRef}
            dark={dark}
            onClose={() => setAuthModalOpen(false)}
            onSuccess={async (u) => { setAuthModalOpen(false); await syncLiveDb(true, u); notify('Welcome to Mentor Buddy ✓', 'success'); }}
            notify={notify}
            t={t}
          />
        )}

        {/* UPI CHECKOUT MODAL */}
        {checkoutItem && (
          <UpiCheckoutModal
            item={checkoutItem}
            settings={settings}
            coupons={coupons}
            initialCode={referralCode}
            sessionUser={sessionUser}
            sbRef={sbRef}
            onClose={() => setCheckoutItem(null)}
            onRequireLogin={() => { setCheckoutItem(null); setAuthModalOpen(true); }}
            onSubmitted={(newReq) => {
              if (newReq) setMyPayments((prev) => [newReq, ...prev]);
              syncLiveDb();
            }}
            notify={notify}
            t={t}
          />
        )}

        {/* MENTOR INTEREST + STUDENT MESSAGE MODAL */}
        {interestModalMentor && (
          <MentorInterestModal
            mentor={interestModalMentor}
            sessionUser={sessionUser}
            profile={profile}
            onClose={() => setInterestModalMentor(null)}
            onRequireLogin={() => { setInterestModalMentor(null); setAuthModalOpen(true); }}
            onSubmit={async (payload) => {
              const ok = await handleSubmitMentorInterest(payload);
              if (ok) setInterestModalMentor(null);
            }}
            t={t}
          />
        )}

        {/* FULLSCREEN CBT EXAM ENGINE */}
        {activeExam && (
          <CbtExamEngine
            exam={activeExam}
            sbRef={sbRef}
            onClose={() => setActiveExam(null)}
            onFinish={(result) => {
              setExamHistory((p) => [result, ...p]);
              notify(
                result.pendingServerGrade
                  ? `Submitted! (${result.attempted}/${result.total} attempted)`
                  : `Submitted! Score: ${result.score}/${result.maxScore}`,
                'success'
              );
            }}
            t={t}
          />
        )}

        {/* TOAST NOTIFICATION */}
        {toast && (
          <div className={`fixed bottom-5 right-5 z-[120] px-4 py-3 rounded-xl border text-xs font-extrabold shadow-2xl ${
            toast.type === 'error'
              ? 'bg-rose-950/95 border-rose-500/50 text-rose-200'
              : toast.type === 'success'
              ? 'bg-emerald-950/95 border-emerald-500/50 text-emerald-200'
              : 'bg-slate-900/95 border-[#00D4FF]/50 text-slate-100'
          }`}>
            {toast.msg}
          </div>
        )}
      </div>
    </AppErrorBoundary>
  );
}

// ============================================================================
// 8. SUB-COMPONENTS
// ============================================================================
function AuthModal({ sbRef, dark, onClose, onSuccess, notify, t }) {
  const [mode, setMode] = useState('login'); // 'login' | 'signup' | 'verify_otp'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [busy, setBusy] = useState(false);

  // Anti-Bot Guards: Hidden Honeypot + Submit Throttle + Optional Cloudflare Turnstile
  const [honeypot, setHoneypot] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaReset, setCaptchaReset] = useState(0);
  const lastSubmitRef = useRef(0);
  const needsCaptcha = Boolean(TURNSTILE_SITE_KEY && TURNSTILE_SITE_KEY.trim());

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(id);
  }, [resendCooldown]);

  const resetCaptcha = () => {
    setCaptchaToken('');
    setCaptchaReset((n) => n + 1);
  };

  const submitCredentials = async (e) => {
    e.preventDefault();
    if (honeypot.trim() !== '') return;
    if (Date.now() - lastSubmitRef.current < 1500) return;
    lastSubmitRef.current = Date.now();

    const sb = sbRef.current || (await loadSupabaseClient());
    if (!sb) return notify('Could not reach Supabase right now. Check connection or browser shields.', 'error');

    if (needsCaptcha && !captchaToken) {
      return notify('Please complete the quick human verification check.', 'error');
    }

    setBusy(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      if (mode === 'signup') {
        const { data, error } = await sb.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: { full_name: fullName.trim() || 'Student' },
            ...(captchaToken ? { captchaToken } : {}),
          },
        });
        if (error) throw error;

        if (data?.user && !data?.session) {
          setEmail(cleanEmail);
          setMode('verify_otp');
          setResendCooldown(60);
          resetCaptcha();
          notify(`6-digit verification code sent to ${cleanEmail} (Check Inbox & Spam)`, 'success');
          return;
        }
        // Supabase returns empty identities array if email is already registered & confirmed
        if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setMode('login');
          resetCaptcha();
          notify('This email is already registered. Please Sign In instead.', 'info');
          return;
        }

        notify('Account created! Signed in ✓', 'success');
        onSuccess(data?.user);
      } else {
        const { data, error } = await sb.auth.signInWithPassword({
          email: cleanEmail,
          password,
          ...(captchaToken ? { options: { captchaToken } } : {}),
        });
        if (error) {
          if (/email not confirmed/i.test(error.message || '')) {
            setEmail(cleanEmail);
            setMode('verify_otp');
            resetCaptcha();
            notify('Email not verified yet — enter your code or tap "Resend code".', 'info');
            return;
          }
          throw error;
        }
        onSuccess(data?.user);
      }
    } catch (err) {
      resetCaptcha();
      notify(err?.message || 'Authentication failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const verifyEmailOtp = async (e) => {
    e.preventDefault();
    if (honeypot.trim() !== '') return;
    const cleanOtp = otpCode.replace(/\D/g, '');
    if (cleanOtp.length < 6) return notify('Enter the 6-digit verification code from your email.', 'error');

    const sb = sbRef.current || (await loadSupabaseClient());
    if (!sb) return;
    setBusy(true);
    try {
      const { data, error } = await sb.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: cleanOtp,
        type: 'signup',
      });
      if (error) throw error;
      notify('Email verified! Welcome to Mentor Buddy ✓', 'success');
      onSuccess(data?.user);
    } catch (err) {
      notify(err?.message || 'Invalid or expired code. Try resending.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0) return;
    if (needsCaptcha && !captchaToken) {
      return notify('Complete the human check below before resending.', 'error');
    }
    const sb = sbRef.current || (await loadSupabaseClient());
    if (!sb) return;
    setBusy(true);
    try {
      const { error } = await sb.auth.resend({
        type: 'signup',
        email: email.trim().toLowerCase(),
        ...(captchaToken ? { options: { captchaToken } } : {}),
      });
      if (error) throw error;
      setResendCooldown(60);
      resetCaptcha();
      notify('New 6-digit code sent! Check inbox & spam folder.', 'success');
    } catch (err) {
      resetCaptcha();
      notify(err?.message || 'Could not resend code yet.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className={`max-w-md w-full rounded-2xl border p-6 space-y-4 ${t.surface}`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className={`w-4 h-4 ${t.accent}`} />
            <h3 className="text-base font-extrabold">
              {mode === 'verify_otp' ? 'Verify Your Email Code' : mode === 'login' ? 'Sign In to Mentor Buddy' : 'Create Student Account'}
            </h3>
          </div>
          <button onClick={onClose} className={`p-1.5 rounded-lg cursor-pointer ${t.chipBtn}`}><X className="w-4 h-4" /></button>
        </div>

        {/* Hidden Honeypot Input — Invisible to Humans, Traps Auto-Fill Bots */}
        <input
          type="text"
          name="company_website_url"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
          className="hidden"
        />

        {mode === 'verify_otp' ? (
          <form onSubmit={verifyEmailOtp} className="space-y-3.5">
            <div className={`p-3.5 rounded-xl border text-xs space-y-1 ${t.surfaceSoft}`}>
              <div className={`flex items-center gap-1.5 font-extrabold ${t.accent}`}>
                <Mail className="w-3.5 h-3.5" /> Verification Code Sent
              </div>
              <p className={t.muted}>
                Enter the 6-digit code sent to <strong className={t.textStrong}>{email}</strong>. (Check Spam/Promotions if not in Inbox.)
              </p>
            </div>

            <input
              required
              inputMode="numeric"
              maxLength={8}
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
              placeholder="Enter 6-digit code (e.g. 482910)"
              className={`w-full px-4 py-3 rounded-xl text-center text-lg font-mono font-black tracking-[0.35em] border ${t.input}`}
            />

            {needsCaptcha && resendCooldown === 0 && (
              <div className="space-y-1">
                <div className={`text-[10px] text-center font-mono ${t.muted}`}>Complete check below only if resending code</div>
                <TurnstileWidget siteKey={TURNSTILE_SITE_KEY} theme={dark ? 'dark' : 'light'} resetSignal={captchaReset} onToken={setCaptchaToken} />
              </div>
            )}

            <button disabled={busy} type="submit" className="w-full py-3 rounded-xl bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 text-xs font-extrabold cursor-pointer">
              {busy ? 'Verifying...' : 'Verify & Activate Account ✓'}
            </button>

            <div className="flex items-center justify-between text-[11px] pt-1">
              <button
                type="button"
                disabled={busy || resendCooldown > 0}
                onClick={handleResendOtp}
                className={`font-bold cursor-pointer ${resendCooldown > 0 ? t.muted : `${t.accent} hover:underline`}`}
              >
                {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend 6-digit code'}
              </button>
              <button
                type="button"
                onClick={() => { setMode('login'); setOtpCode(''); }}
                className={`font-bold cursor-pointer ${t.muted}`}
              >
                ← Back to Sign In
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => { setMode('login'); resetCaptcha(); }} className={`py-2 rounded-xl text-xs font-extrabold cursor-pointer ${mode === 'login' ? 'bg-[#0088FF] text-white' : t.surfaceSoft}`}>Sign In</button>
              <button type="button" onClick={() => { setMode('signup'); resetCaptcha(); }} className={`py-2 rounded-xl text-xs font-extrabold cursor-pointer ${mode === 'signup' ? 'bg-[#0088FF] text-white' : t.surfaceSoft}`}>Create Account</button>
            </div>
            <form onSubmit={submitCredentials} className="space-y-3">
              {mode === 'signup' && (
                <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full Name" className={`w-full px-3.5 py-2.5 rounded-xl text-xs border ${t.input}`} />
              )}
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email address" className={`w-full px-3.5 py-2.5 rounded-xl text-xs border ${t.input}`} />
              <div className="relative">
                <input
                  required
                  type={showPassword ? 'text' : 'password'}
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password (min 6 chars)"
                  className={`w-full pl-3.5 pr-10 py-2.5 rounded-xl text-xs border ${t.input}`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg cursor-pointer ${t.muted} hover:text-[#00D4FF]`}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {needsCaptcha && (
                <TurnstileWidget siteKey={TURNSTILE_SITE_KEY} theme={dark ? 'dark' : 'light'} resetSignal={captchaReset} onToken={setCaptchaToken} />
              )}

              <button disabled={busy} type="submit" className="w-full py-3 rounded-xl bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 text-xs font-extrabold cursor-pointer">
                {busy ? 'Please wait...' : mode === 'login' ? 'Sign In →' : 'Create Account & Verify Email →'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

function UpiCheckoutModal({ item, settings, coupons, initialCode, sessionUser, sbRef, onClose, onRequireLogin, onSubmitted, notify, t }) {
  const [promoInput, setPromoInput] = useState(initialCode || '');
  const [appliedPromo, setAppliedPromo] = useState(null);
  const [utr, setUtr] = useState('');
  const [busy, setBusy] = useState(false);

  const validatePromoCode = useCallback(async (rawCode) => {
    const clean = String(rawCode || '').trim().toUpperCase();
    if (!clean) return { valid: false, reason: 'Enter a promo code.' };

    const sb = sbRef.current;
    if (sb) {
      try {
        const { data, error } = await sb.rpc('validate_promo_code', { p_code: clean });
        if (!error && data && typeof data.valid === 'boolean') return data;
      } catch {}
    }

    const match = (coupons || []).find((c) => String(c?.code || '').trim().toUpperCase() === clean);
    if (!match) return { valid: false, reason: 'Invalid promo code.' };
    if ((match.is_active ?? match.active ?? true) === false) return { valid: false, reason: 'Promo code is paused.' };
    if (match.valid_until && new Date(match.valid_until).getTime() < Date.now()) {
      return { valid: false, reason: 'Promo code has expired.' };
    }
    return { valid: true, code: match.code, discount_percent: Number(match.discount_percent || 0) };
  }, [coupons, sbRef]);

  useEffect(() => {
    if (!initialCode) return;
    let active = true;
    validatePromoCode(initialCode).then((res) => {
      if (active && res?.valid) setAppliedPromo(res);
    }).catch(() => {});
    return () => { active = false; };
  }, [initialCode, validatePromoCode]);

  const basePrice = Math.max(1, Number(item?.price) || 1);
  const discountPct = appliedPromo ? Number(appliedPromo.discount_percent || 0) : 0;
  const finalAmount = Math.max(1, Math.round(basePrice * (1 - discountPct / 100)));
  const safeUpiId = settings?.upi_id || '';
  const safePayee = settings?.payee_name || 'Mentor Buddy';
  const safePhone = settings?.whatsapp_phone || '';
  const upiUri = `upi://pay?pa=${encodeURIComponent(safeUpiId)}&pn=${encodeURIComponent(safePayee)}&am=${finalAmount}&cu=INR&tn=${encodeURIComponent(`MentorBuddy ${item?.key || ''}`)}`;
  const [qrUrl, setQrUrl] = useState('');
  useEffect(() => {
    let off = false;
    if (!safeUpiId) { setQrUrl(''); return undefined; }
    QRCode.toDataURL(upiUri, { width: 280, margin: 1, errorCorrectionLevel: 'M' })
      .then((u) => { if (!off) setQrUrl(u); })
      .catch(() => { if (!off) setQrUrl(''); });
    return () => { off = true; };
  }, [upiUri, safeUpiId]);

  const applyPromo = async () => {
    const res = await validatePromoCode(promoInput);
    if (!res?.valid) {
      setAppliedPromo(null);
      return notify(res?.reason || 'Invalid or expired promo code.', 'error');
    }
    setAppliedPromo(res);
    notify(`Applied ${res.code} (${res.discount_percent}% OFF) ✓`, 'success');
  };

  const submitUtr = async () => {
    if (!sessionUser) return onRequireLogin();
    const cleanUtr = utr.replace(/\D/g, '');
    if (cleanUtr.length !== 12) return notify('Enter a valid 12-digit UPI UTR / Ref number.', 'error');
    setBusy(true);
    try {
      const sb = sbRef.current;
      const newReqPayload = {
        user_id: sessionUser.id,
        user_email: sessionUser.email,
        item_type: item.type,
        item_key: item.key,
        item_title: item.title,
        amount: finalAmount,
        utr_number: cleanUtr,
        promo_code: appliedPromo?.code || null,
        status: 'pending',
      };
      let createdRow = { ...newReqPayload, id: `local-${Date.now()}`, created_at: new Date().toISOString() };
      if (sb) {
        const { data, error } = await sb.from('payment_requests').insert(newReqPayload).select().maybeSingle();
        if (error) throw error;
        if (data) createdRow = data;
      }
      onSubmitted?.(createdRow);
      notify('UTR submitted! Check status anytime in My Purchases ✓', 'success');
      onClose();
    } catch (err) {
      notify(err?.message || 'Could not submit payment request.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className={`max-w-md w-full rounded-2xl border p-6 space-y-4 max-h-[92vh] overflow-y-auto ${t.surface}`}>
        <div className="flex items-center justify-between">
          <div>
            <span className={`text-[10px] font-mono font-extrabold uppercase ${t.accent}`}>Instant UPI Checkout</span>
            <h3 className="text-sm font-extrabold">{item.title}</h3>
          </div>
          <button onClick={onClose} className={`p-1.5 rounded-lg cursor-pointer ${t.chipBtn}`}><X className="w-4 h-4" /></button>
        </div>

        {/* Promo Code */}
        <div className="flex gap-2">
          <input value={promoInput} onChange={(e) => setPromoInput(e.target.value.toUpperCase())} placeholder="Mentor Promo Code (e.g. AARAV15)" className={`flex-1 px-3 py-2 rounded-xl text-xs font-mono uppercase border ${t.input}`} />
          <button onClick={applyPromo} className="px-3.5 py-2 rounded-xl bg-[#0088FF] text-white text-xs font-extrabold cursor-pointer">Apply</button>
        </div>

        {/* QR & Amount */}
        <div className={`p-4 rounded-2xl border text-center space-y-2.5 ${t.surfaceSoft}`}>
          <div className="text-2xl font-black font-mono text-emerald-500">
            ₹{finalAmount} {discountPct > 0 && <span className="text-xs line-through text-slate-400 ml-1">₹{basePrice}</span>}
          </div>
          {qrUrl ? (
            <img src={qrUrl} alt={`UPI QR code to pay ₹${finalAmount}`} className="w-44 h-44 mx-auto rounded-xl bg-white p-2" />
          ) : (
            <img src="/upi-qr.png" alt="Official Mentor Buddy UPI QR" className="w-44 h-44 mx-auto rounded-xl bg-white p-2 object-contain" />
          )}
          <div className={`text-[11px] font-mono font-bold ${t.accent}`}>{safeUpiId} • {safePayee}</div>
          <details className="text-left">
            <summary className={`text-[11px] font-bold cursor-pointer text-center ${t.muted}`}>Cannot scan? Use the official QR</summary>
            <img src="/upi-qr.png" alt="Official Mentor Buddy UPI QR" loading="lazy" className="w-40 h-40 mx-auto mt-2 rounded-xl bg-white p-2 object-contain" />
            <p className={`text-[10px] text-center mt-1 ${t.muted}`}>Enter exactly ₹{finalAmount} before paying.</p>
          </details>
        </div>

        {/* 12-Digit UTR Input */}
        <div className="space-y-2">
          <input
            value={utr}
            onChange={(e) => setUtr(e.target.value)}
            maxLength={16}
            placeholder="Enter 12-digit UPI UTR / Reference No."
            className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-mono border ${t.input}`}
          />
          <button disabled={busy} onClick={submitUtr} className="w-full py-3 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold cursor-pointer">
            {busy ? 'Submitting...' : 'Submit UTR for Unlock →'}
          </button>
          <a
            href={`https://wa.me/${safePhone}?text=${encodeURIComponent(`Hi Mentor Buddy, I paid ₹${finalAmount} for ${item.title}. UTR: ${utr}`)}`}
            target="_blank"
            rel="noreferrer"
            className={`block w-full py-2 text-center rounded-xl text-[11px] font-bold ${t.chipBtn}`}
          >
            Need Help? WhatsApp Support →
          </a>
        </div>
      </div>
    </div>
  );
}

function CbtExamEngine({ exam, sbRef, onClose, onFinish, t }) {
  const qs = exam.questions || [];
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState({});
  const [marked, setMarked] = useState({});
  const [secsLeft, setSecsLeft] = useState(() => Math.max(1, Number(exam.duration) || 20) * 60);
  const [submitted, setSubmitted] = useState(null);
  const submitRef = useRef(null);
  const submittingRef = useRef(false);

  const hasClientAnswerKeys = qs.length > 0 && qs.every((q) => typeof q.ans === 'number');

  const submitExam = useCallback(async () => {
    if (submitted || submittingRef.current) return;
    submittingRef.current = true;
    const attempted = Object.keys(answers).length;

    if (!hasClientAnswerKeys) {
      // Zero answer-peek server mode: attempt server grading RPC if present
      const sb = sbRef?.current;
      if (sb && exam.attemptId) {
        try {
          const { data, error } = await sb.rpc('submit_cbt_attempt', {
            p_attempt_id: exam.attemptId,
            p_answers: answers,
          });
          if (!error && data && typeof data.score === 'number') {
            const res = {
              title: exam.title,
              score: data.score,
              maxScore: data.max_score ?? qs.length * 4,
              correct: data.correct ?? 0,
              wrong: data.wrong ?? 0,
              accuracy: data.accuracy ?? 0,
              attempted,
              total: qs.length,
              at: new Date().toLocaleString(),
            };
            setSubmitted(res);
            onFinish(res);
            return;
          }
        } catch {}
      }
      const pendingRes = {
        title: exam.title,
        pendingServerGrade: true,
        attempted,
        total: qs.length,
        at: new Date().toLocaleString(),
      };
      setSubmitted(pendingRes);
      onFinish(pendingRes);
      return;
    }

    let correct = 0;
    let wrong = 0;
    qs.forEach((q, i) => {
      if (answers[i] === undefined) return;
      if (answers[i] === q.ans) correct++;
      else wrong++;
    });
    const score = correct * 4 - wrong;
    const maxScore = qs.length * 4;
    const accuracy = correct + wrong > 0 ? Math.round((correct / (correct + wrong)) * 100) : 0;
    const res = { title: exam.title, score, maxScore, correct, wrong, accuracy, attempted, total: qs.length, at: new Date().toLocaleString() };
    setSubmitted(res);
    onFinish(res);
  }, [answers, exam.attemptId, exam.title, hasClientAnswerKeys, onFinish, qs, sbRef, submitted]);

  useEffect(() => {
    submitRef.current = submitExam;
  }, [submitExam]);

  useEffect(() => {
    if (submitted) return;
    const id = setInterval(() => {
      setSecsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [submitted]);

  // Auto-submit cleanly when countdown reaches 00:00
  useEffect(() => {
    if (secsLeft === 0 && !submitted && qs.length > 0) {
      submitRef.current?.();
    }
  }, [secsLeft, submitted, qs.length]);

  const cur = qs[idx];
  const mm = String(Math.floor(secsLeft / 60)).padStart(2, '0');
  const ss = String(secsLeft % 60).padStart(2, '0');

  return (
    <div className={`fixed inset-0 z-[100] flex flex-col ${t.bg}`}>
      <header className={`h-14 border-b px-4 flex items-center justify-between ${t.header}`}>
        <div className="text-xs sm:text-sm font-extrabold truncate">{exam.title}</div>
        <div className="flex items-center gap-3">
          {!submitted && <span className="px-3 py-1 rounded-lg bg-rose-500/20 text-rose-500 font-mono text-xs font-extrabold">{mm}:{ss}</span>}
          <button onClick={onClose} className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${t.chipBtn}`}>Exit</button>
        </div>
      </header>

      {submitted ? (
        <div className="flex-1 overflow-y-auto p-6 max-w-2xl mx-auto w-full space-y-5">
          <div className={`rounded-2xl border p-6 text-center space-y-2 ${t.surface}`}>
            <Trophy className="w-10 h-10 text-amber-500 mx-auto" />
            {submitted.pendingServerGrade ? (
              <>
                <h2 className="text-xl font-black">Responses Submitted ✓</h2>
                <p className={`text-xs font-mono ${t.muted}`}>Attempted: {submitted.attempted} / {submitted.total} questions. Server answer keys are protected from peeking.</p>
              </>
            ) : (
              <>
                <h2 className="text-xl font-black">Score: {submitted.score} / {submitted.maxScore}</h2>
                <p className={`text-xs font-mono ${t.muted}`}>Correct: {submitted.correct} • Wrong: {submitted.wrong} • Accuracy: {submitted.accuracy}%</p>
              </>
            )}
            <button onClick={onClose} className="mt-2 px-5 py-2.5 rounded-xl bg-[#0088FF] text-white text-xs font-extrabold cursor-pointer">Back to Dashboard</button>
          </div>
          {!submitted.pendingServerGrade && qs.map((q, i) => (
            <div key={i} className={`rounded-2xl border p-4 space-y-1.5 text-xs ${t.surface}`}>
              <div className="font-extrabold">Q{i + 1}. {q.q}</div>
              <div className="text-emerald-500 font-bold">Correct: {q.opts?.[q.ans]}</div>
              {q.exp && <div className={t.muted}>{q.exp}</div>}
            </div>
          ))}
        </div>
      ) : cur ? (
        <div className="flex-1 grid lg:grid-cols-12 overflow-hidden">
          <div className="lg:col-span-9 p-5 overflow-y-auto space-y-4">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className={`font-bold ${t.accent}`}>Question {idx + 1} of {qs.length} • {cur.subject || 'NEET'}</span>
              <span className="text-emerald-500 font-bold">+4 / -1</span>
            </div>
            <div className="text-sm sm:text-base font-bold leading-relaxed">{cur.q}</div>
            <div className="space-y-2.5">
              {(cur.opts || []).map((opt, oi) => (
                <button
                  key={oi}
                  onClick={() => setAnswers((p) => ({ ...p, [idx]: oi }))}
                  className={`w-full p-3.5 rounded-xl border text-left text-xs font-bold cursor-pointer ${
                    answers[idx] === oi ? 'border-[#00D4FF] bg-[#0088FF]/20' : t.surface
                  }`}
                >
                  {String.fromCharCode(65 + oi)}. {opt}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 pt-3">
              <button onClick={() => setIdx((i) => Math.max(0, i - 1))} className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${t.chipBtn}`}>← Prev</button>
              <button onClick={() => setMarked((p) => ({ ...p, [idx]: !p[idx] }))} className="px-4 py-2 rounded-xl bg-amber-500/20 text-amber-500 text-xs font-extrabold cursor-pointer">
                {marked[idx] ? 'Unmark Review' : 'Mark for Review'}
              </button>
              <button onClick={() => setAnswers((p) => { const c = { ...p }; delete c[idx]; return c; })} className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${t.chipBtn}`}>Clear</button>
              {idx < qs.length - 1 ? (
                <button onClick={() => setIdx((i) => i + 1)} className="ml-auto px-5 py-2 rounded-xl bg-[#0088FF] text-white text-xs font-extrabold cursor-pointer">Save & Next →</button>
              ) : (
                <button onClick={submitExam} className="ml-auto px-5 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold cursor-pointer">Submit Exam ✓</button>
              )}
            </div>
          </div>
          <div className={`lg:col-span-3 border-l p-4 flex flex-col justify-between gap-4 ${t.sidebar}`}>
            <div className="space-y-3">
              <div className="text-xs font-extrabold">Question Palette</div>
              <div className="grid grid-cols-5 gap-2">
                {qs.map((_, i) => (
                  <button
                    key={i}
                    onClick={() => setIdx(i)}
                    className={`h-9 rounded-lg text-xs font-mono font-extrabold cursor-pointer ${
                      i === idx ? 'ring-2 ring-[#00D4FF]' : ''
                    } ${marked[i] ? 'bg-amber-500 text-slate-950' : answers[i] !== undefined ? 'bg-emerald-500 text-slate-950' : t.chipBtn}`}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
            </div>
            <button onClick={submitExam} className="w-full py-3 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold cursor-pointer">
              Final Submit Exam
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center p-6 text-xs">
          <div className={`p-6 rounded-2xl border text-center space-y-3 ${t.surface}`}>
            <div className="font-extrabold">No questions available for this test yet.</div>
            <button onClick={onClose} className="px-4 py-2 rounded-xl bg-[#0088FF] text-white font-extrabold cursor-pointer">Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

function QBankSection({ questions, solvedMap, onAnswer, isStaff, settings, onUnlock, t }) {
  const [subject, setSubject] = useState('All');
  const filtered = (questions || []).filter((q) => subject === 'All' || q.subject === subject);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {['All', 'Biology', 'Chemistry', 'Physics'].map((s) => (
            <button key={s} onClick={() => setSubject(s)} className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${subject === s ? 'bg-[#0088FF] text-white' : `${t.surface} border`}`}>
              {s}
            </button>
          ))}
        </div>
        {!isStaff && (
          <button onClick={onUnlock} className="px-3.5 py-1.5 rounded-xl bg-amber-500/20 text-amber-500 text-xs font-extrabold cursor-pointer">
            Unlock Full Q-Bank ₹{settings.notes_bundle_price || 149}
          </button>
        )}
      </div>

      <div className="space-y-3">
        {filtered.map((q) => {
          const ansObj = solvedMap[q.id];
          return (
            <div key={q.id} className={`rounded-2xl border p-5 space-y-3 ${t.surface}`}>
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className={`font-extrabold ${t.accent}`}>{q.subject} • {q.chapter}</span>
                <span className={t.muted}>{q.difficulty || 'Medium'}</span>
              </div>
              <div className="text-sm font-bold">{q.q}</div>
              <div className="grid sm:grid-cols-2 gap-2">
                {(q.opts || []).map((opt, idx) => {
                  const revealed = Boolean(ansObj);
                  let cls = t.surfaceSoft;
                  if (revealed && idx === q.ans) cls = `border-emerald-500/60 bg-emerald-500/15 ${t.correctText}`;
                  else if (revealed && ansObj.picked === idx) cls = `border-rose-500/60 bg-rose-500/15 ${t.wrongText}`;
                  return (
                    <button key={idx} onClick={() => onAnswer(q, idx)} className={`p-3 rounded-xl border text-left text-xs font-bold cursor-pointer ${cls}`}>
                      {String.fromCharCode(65 + idx)}. {opt}
                    </button>
                  );
                })}
              </div>
              {ansObj && q.exp && <div className="p-3 rounded-xl bg-[#0088FF]/10 border border-[#0088FF]/30 text-xs">{q.exp}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function OmrCheckinPanel({ checkins, onAddCheckin, t }) {
  const [hours, setHours] = useState(8);
  const [qsDone, setQsDone] = useState(120);
  const [note, setNote] = useState('');

  return (
    <div className="grid lg:grid-cols-12 gap-4">
      <div className={`lg:col-span-5 rounded-2xl border p-5 space-y-3 ${t.surface}`}>
        <h3 className="text-sm font-extrabold">Daily Accountability Check-In</h3>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={`text-[10px] font-mono ${t.muted}`}>Study Hours</label>
            <input type="number" min={1} max={18} value={hours} onChange={(e) => setHours(Number(e.target.value))} className={`w-full mt-1 px-3 py-2 rounded-xl text-xs font-mono border ${t.input}`} />
          </div>
          <div>
            <label className={`text-[10px] font-mono ${t.muted}`}>MCQs Solved</label>
            <input type="number" min={0} value={qsDone} onChange={(e) => setQsDone(Number(e.target.value))} className={`w-full mt-1 px-3 py-2 rounded-xl text-xs font-mono border ${t.input}`} />
          </div>
        </div>
        <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Chapters revised / weak topics..." className={`w-full px-3 py-2 rounded-xl text-xs border ${t.input}`} />
        <button
          onClick={() => {
            onAddCheckin({ id: Date.now(), hours, qsDone, note: note.trim() || 'Daily sprint completed', at: new Date().toLocaleDateString() });
            setNote('');
          }}
          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 text-xs font-extrabold cursor-pointer"
        >
          Log Daily Check-In ✓
        </button>
      </div>
      <div className={`lg:col-span-7 rounded-2xl border p-5 space-y-3 ${t.surface}`}>
        <h3 className="text-sm font-extrabold">Recent Check-Ins ({checkins.length})</h3>
        <div className="space-y-2 max-h-80 overflow-y-auto">
          {checkins.length === 0 ? (
            <div className={`text-xs ${t.muted}`}>No check-ins logged yet.</div>
          ) : (
            checkins.map((c) => (
              <div key={c.id} className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${t.surfaceSoft}`}>
                <div>
                  <div className="font-bold">{c.note}</div>
                  <div className={`text-[10px] font-mono ${t.muted}`}>{c.at}</div>
                </div>
                <span className="font-mono font-extrabold text-emerald-500 shrink-0">{c.hours}h • {c.qsDone} Qs</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function UploaderStudioPanel({ sbRef, notify, onPublished, t }) {
  const [testTitle, setTestTitle] = useState('');
  const [testPack, setTestPack] = useState('NEET Pro Test Series');
  const [testDur, setTestDur] = useState(180);
  const [testJson, setTestJson] = useState('[{"subject":"Biology","chapter":"Cell","q":"Powerhouse of cell?","opts":["Nucleus","Mitochondria","Golgi","Ribosome"],"ans":1,"exp":"Mitochondria produces ATP."}]');

  const [noteSub, setNoteSub] = useState('Biology');
  const [noteChap, setNoteChap] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');

  const [qbJson, setQbJson] = useState('[{"subject":"Biology","chapter":"Genetics","difficulty":"Medium","q":"Linkage was discovered by?","opts":["Mendel","Morgan","Bateson","Darwin"],"ans":1,"exp":"T.H. Morgan worked on Drosophila."}]');

  const publishTest = async () => {
    try {
      const parsed = JSON.parse(testJson);
      if (!Array.isArray(parsed) || !testTitle.trim()) return notify('Test title and valid questions JSON array required.', 'error');
      const sb = sbRef.current;
      if (sb) {
        const { error } = await sb.from('paid_tests').insert({
          id: `pro-${Date.now()}`,
          title: testTitle.trim(),
          pack: testPack.trim(),
          duration: Number(testDur) || 180,
          questions: parsed,
        });
        if (error) return notify(error.message, 'error');
      }
      setTestTitle('');
      notify('Pro CBT Test published ✓', 'success');
      onPublished?.();
    } catch (e) {
      notify(`Invalid JSON: ${e.message}`, 'error');
    }
  };

  const publishNote = async () => {
    if (!noteTitle.trim() || !noteBody.trim()) return notify('Note title and body required.', 'error');
    const sb = sbRef.current;
    if (sb) {
      const { error } = await sb.from('paid_notes').insert({
        id: `note-${Date.now()}`,
        subject: noteSub,
        chapter: noteChap.trim() || 'General',
        title: noteTitle.trim(),
        body: noteBody.trim(),
      });
      if (error) return notify(error.message, 'error');
    }
    setNoteTitle('');
    setNoteBody('');
    notify('Premium Note published ✓', 'success');
    onPublished?.();
  };

  const publishQbank = async () => {
    try {
      const parsed = JSON.parse(qbJson);
      if (!Array.isArray(parsed) || parsed.length === 0) return notify('Provide a non-empty JSON array of questions.', 'error');
      const sb = sbRef.current;
      if (sb) {
        const rows = parsed.map((q, idx) => ({
          id: `qb-${Date.now()}-${idx}`,
          subject: q.subject || 'Biology',
          chapter: q.chapter || 'General',
          difficulty: q.difficulty || 'Medium',
          q: q.q,
          opts: q.opts || [],
          ans: Number(q.ans) || 0,
          exp: q.exp || '',
        }));
        const { error } = await sb.from('paid_qbank').insert(rows);
        if (error) return notify(error.message, 'error');
      }
      notify(`${parsed.length} Q-Bank question(s) published ✓`, 'success');
      onPublished?.();
    } catch (e) {
      notify(`Invalid JSON: ${e.message}`, 'error');
    }
  };

  return (
    <div className="grid lg:grid-cols-2 gap-4">
      <div className={`rounded-2xl border p-5 space-y-3 ${t.surface}`}>
        <h3 className="text-sm font-extrabold">1. Publish Pro CBT Mock Test (JSON)</h3>
        <input value={testTitle} onChange={(e) => setTestTitle(e.target.value)} placeholder="Test Title" className={`w-full px-3 py-2 rounded-xl text-xs border ${t.input}`} />
        <div className="grid grid-cols-2 gap-2">
          <input value={testPack} onChange={(e) => setTestPack(e.target.value)} placeholder="Pack Label" className={`px-3 py-2 rounded-xl text-xs border ${t.input}`} />
          <input type="number" value={testDur} onChange={(e) => setTestDur(Number(e.target.value))} placeholder="Duration (mins)" className={`px-3 py-2 rounded-xl text-xs font-mono border ${t.input}`} />
        </div>
        <textarea rows={5} value={testJson} onChange={(e) => setTestJson(e.target.value)} className={`w-full px-3 py-2 rounded-xl text-[11px] font-mono border ${t.input}`} />
        <button onClick={publishTest} className="w-full py-2.5 rounded-xl bg-[#0088FF] text-white text-xs font-extrabold cursor-pointer">Publish CBT Test →</button>
      </div>

      <div className={`rounded-2xl border p-5 space-y-3 ${t.surface}`}>
        <h3 className="text-sm font-extrabold">2. Publish Premium / Short Note</h3>
        <div className="grid grid-cols-2 gap-2">
          <select value={noteSub} onChange={(e) => setNoteSub(e.target.value)} className={`px-3 py-2 rounded-xl text-xs border ${t.input}`}>
            <option>Biology</option><option>Chemistry</option><option>Physics</option>
          </select>
          <input value={noteChap} onChange={(e) => setNoteChap(e.target.value)} placeholder="Chapter Name" className={`px-3 py-2 rounded-xl text-xs border ${t.input}`} />
        </div>
        <input value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} placeholder="Note Title" className={`w-full px-3 py-2 rounded-xl text-xs border ${t.input}`} />
        <textarea rows={5} value={noteBody} onChange={(e) => setNoteBody(e.target.value)} placeholder="High-yield bullet points..." className={`w-full px-3 py-2 rounded-xl text-xs border ${t.input}`} />
        <button onClick={publishNote} className="w-full py-2.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold cursor-pointer">Publish Premium Note →</button>
      </div>

      <div className={`lg:col-span-2 rounded-2xl border p-5 space-y-3 ${t.surface}`}>
        <h3 className="text-sm font-extrabold">3. Copy-Paste JSON Chapterwise Q-Bank Publisher</h3>
        <textarea rows={4} value={qbJson} onChange={(e) => setQbJson(e.target.value)} className={`w-full px-3 py-2 rounded-xl text-[11px] font-mono border ${t.input}`} />
        <button onClick={publishQbank} className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 text-xs font-extrabold cursor-pointer">
          Publish Chapterwise Q-Bank Questions →
        </button>
      </div>
    </div>
  );
}

function PaymentApprovalsPanel({ requests, allProfiles, isOwner, onApprove, onReject, onManualGrant, t }) {
  const [selectedUid, setSelectedUid] = useState('');
  const [itemType, setItemType] = useState('all');
  const [itemKey, setItemKey] = useState('all');

  const statusBadgeClass = (st) => {
    const s = String(st || '').toLowerCase();
    if (s === 'approved') return 'bg-emerald-500/20 text-emerald-500';
    if (s === 'rejected') return 'bg-rose-500/20 text-rose-500';
    return 'bg-amber-500/20 text-amber-500';
  };

  return (
    <div className="grid lg:grid-cols-12 gap-4">
      <div className={`lg:col-span-8 rounded-2xl border p-5 space-y-3 ${t.surface}`}>
        <h3 className="text-sm font-extrabold">UPI Payment Requests ({requests.length})</h3>
        <div className="space-y-2.5 max-h-[460px] overflow-y-auto">
          {requests.length === 0 ? (
            <div className={`text-xs ${t.muted}`}>No payment requests yet.</div>
          ) : (
            requests.map((r) => (
              <div key={r.id} className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${t.surfaceSoft}`}>
                <div className="space-y-0.5">
                  <div className="font-extrabold">{r.item_title || r.item_key} — ₹{r.amount}</div>
                  <div className={`font-mono text-[11px] ${t.muted}`}>{r.user_email} • UTR: <strong className={t.accent}>{r.utr_number}</strong> {r.promo_code ? `• Promo: ${r.promo_code}` : ''}</div>
                </div>
                <div className="flex items-center gap-1.5">
                  {r.status === 'pending' && isOwner ? (
                    <>
                      <button onClick={() => onApprove(r)} className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-[11px] font-extrabold cursor-pointer">Approve & Unlock ✓</button>
                      <button onClick={() => onReject(r)} className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 text-rose-500 text-[11px] font-extrabold cursor-pointer">Reject ✕</button>
                    </>
                  ) : (
                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-extrabold uppercase ${statusBadgeClass(r.status)}`}>
                      {r.status}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {isOwner && (
        <div className={`lg:col-span-4 rounded-2xl border p-5 space-y-3 ${t.surface}`}>
          <h3 className="text-sm font-extrabold">Manual Per-Student Access</h3>
          <select value={selectedUid} onChange={(e) => setSelectedUid(e.target.value)} className={`w-full px-3 py-2 rounded-xl text-xs border ${t.input}`}>
            <option value="">Select Student...</option>
            {(allProfiles || []).map((u) => <option key={u.id} value={u.id}>{u.full_name || u.email} ({u.email})</option>)}
          </select>
          <select value={itemType} onChange={(e) => setItemType(e.target.value)} className={`w-full px-3 py-2 rounded-xl text-xs border ${t.input}`}>
            <option value="all">All Access (Tests + Notes + Q-Bank)</option>
            <option value="test">Pro CBT Tests</option>
            <option value="note">Premium Notes</option>
            <option value="qbank">Q-Bank</option>
          </select>
          <input value={itemKey} onChange={(e) => setItemKey(e.target.value)} placeholder="Item Key (or 'all')" className={`w-full px-3 py-2 rounded-xl text-xs font-mono border ${t.input}`} />
          <button onClick={() => onManualGrant(selectedUid, itemType, itemKey)} className="w-full py-2.5 rounded-xl bg-[#0088FF] text-white text-xs font-extrabold cursor-pointer">
            Grant Access ✓
          </button>
        </div>
      )}
    </div>
  );
}

function LiveSettingsPanel({ settings, onSave, t }) {
  const [form, setForm] = useState(settings);
  useEffect(() => setForm(settings), [settings]);

  return (
    <div className={`rounded-2xl border p-5 max-w-2xl space-y-4 ${t.surface}`}>
      <h3 className="text-sm font-extrabold">Live Pricing & UPI Checkout Settings</h3>
      <div className="grid sm:grid-cols-2 gap-3 text-xs">
        <div>
          <label className={`text-[10px] font-mono ${t.muted}`}>UPI ID</label>
          <input value={form.upi_id || ''} onChange={(e) => setForm((p) => ({ ...p, upi_id: e.target.value }))} className={`w-full mt-1 px-3 py-2 rounded-xl font-mono border ${t.input}`} />
        </div>
        <div>
          <label className={`text-[10px] font-mono ${t.muted}`}>Payee Name</label>
          <input value={form.payee_name || ''} onChange={(e) => setForm((p) => ({ ...p, payee_name: e.target.value }))} className={`w-full mt-1 px-3 py-2 rounded-xl border ${t.input}`} />
        </div>
        <div>
          <label className={`text-[10px] font-mono ${t.muted}`}>WhatsApp Support (with 91)</label>
          <input value={form.whatsapp_phone || ''} onChange={(e) => setForm((p) => ({ ...p, whatsapp_phone: e.target.value }))} className={`w-full mt-1 px-3 py-2 rounded-xl font-mono border ${t.input}`} />
        </div>
        <div>
          <label className={`text-[10px] font-mono ${t.muted}`}>Single Chapter Note (₹)</label>
          <input type="number" value={form.chapter_price || 9} onChange={(e) => setForm((p) => ({ ...p, chapter_price: Number(e.target.value) }))} className={`w-full mt-1 px-3 py-2 rounded-xl font-mono border ${t.input}`} />
        </div>
        <div>
          <label className={`text-[10px] font-mono ${t.muted}`}>Single Pro CBT Test (₹)</label>
          <input type="number" value={form.test_price || 19} onChange={(e) => setForm((p) => ({ ...p, test_price: Number(e.target.value) }))} className={`w-full mt-1 px-3 py-2 rounded-xl font-mono border ${t.input}`} />
        </div>
        <div>
          <label className={`text-[10px] font-mono ${t.muted}`}>Notes Bundle (₹)</label>
          <input type="number" value={form.notes_bundle_price || 149} onChange={(e) => setForm((p) => ({ ...p, notes_bundle_price: Number(e.target.value) }))} className={`w-full mt-1 px-3 py-2 rounded-xl font-mono border ${t.input}`} />
        </div>
        <div>
          <label className={`text-[10px] font-mono ${t.muted}`}>Test Series Bundle (₹)</label>
          <input type="number" value={form.test_series_price || 299} onChange={(e) => setForm((p) => ({ ...p, test_series_price: Number(e.target.value) }))} className={`w-full mt-1 px-3 py-2 rounded-xl font-mono border ${t.input}`} />
        </div>
        <div>
          <label className={`text-[10px] font-mono ${t.muted}`}>Mentorship Pro (₹)</label>
          <input type="number" value={form.mentorship_pro_price || 999} onChange={(e) => setForm((p) => ({ ...p, mentorship_pro_price: Number(e.target.value) }))} className={`w-full mt-1 px-3 py-2 rounded-xl font-mono border ${t.input}`} />
        </div>
      </div>
      <button onClick={() => onSave(form)} className="px-5 py-2.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold cursor-pointer">
        Save Live Settings ✓
      </button>
    </div>
  );
}

function BroadcastStudioPanel({ role, isOwner, canPinNotifs, announcements, onSendBroadcast, onUpdateBroadcast, onTogglePinBroadcast, onDeleteBroadcast, t }) {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [priority, setPriority] = useState('important');
  const [targetRole, setTargetRole] = useState('all');
  const [pinOnSend, setPinOnSend] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelId, setConfirmDelId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState({ title: '', message: '', priority: 'notice', target_role: 'all' });

  const isMentorOnly = role === 'mentor' && !isOwner;

  const send = async () => {
    setBusy(true);
    const ok = await onSendBroadcast({
      title: title.trim() || 'Mentor Buddy Update',
      message,
      priority,
      target_role: isMentorOnly ? 'student' : targetRole,
      is_pinned: pinOnSend,
    });
    setBusy(false);
    if (ok) {
      setTitle('');
      setMessage('');
      setPinOnSend(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-4">
      <div className={`lg:col-span-5 rounded-2xl border p-5 space-y-3 ${t.surface}`}>
        <div className="flex items-center gap-2">
          <Megaphone className={`w-4 h-4 ${t.accent}`} />
          <h3 className="text-sm font-extrabold">Send Live Broadcast</h3>
        </div>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Broadcast Title" className={`w-full px-3 py-2 rounded-xl text-xs border ${t.input}`} />
        <textarea rows={4} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Write your announcement..." className={`w-full px-3 py-2 rounded-xl text-xs border ${t.input}`} />
        <div className="grid grid-cols-2 gap-2">
          <select value={priority} onChange={(e) => setPriority(e.target.value)} className={`px-3 py-2 rounded-xl text-xs border ${t.input}`}>
            <option value="notice">Notice</option>
            <option value="important">Important</option>
            <option value="urgent">Urgent</option>
          </select>
          <select disabled={isMentorOnly} value={isMentorOnly ? 'student' : targetRole} onChange={(e) => setTargetRole(e.target.value)} className={`px-3 py-2 rounded-xl text-xs border ${t.input}`}>
            <option value="all">All Users</option>
            <option value="student">Students Only</option>
            <option value="mentor">Mentors Only</option>
            <option value="staff">Staff Only</option>
          </select>
        </div>
        {canPinNotifs && (
          <label className={`flex items-center gap-2 text-xs font-bold px-3 py-2 rounded-xl border cursor-pointer ${t.surfaceSoft}`}>
            <input type="checkbox" checked={pinOnSend} onChange={(e) => setPinOnSend(e.target.checked)} className="accent-amber-400" />
            <span>Pin to top of Notification Center</span>
          </label>
        )}
        <button disabled={busy} onClick={send} className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 text-xs font-extrabold cursor-pointer">
          {busy ? 'Sending...' : 'Publish Live Broadcast →'}
        </button>
      </div>

      <div className={`lg:col-span-7 rounded-2xl border p-5 space-y-3 ${t.surface}`}>
        <h3 className="text-sm font-extrabold">Recent Broadcasts ({(announcements || []).length})</h3>
        <div className="space-y-2.5 max-h-[460px] overflow-y-auto">
          {(announcements || []).length === 0 ? (
            <div className={`text-xs ${t.muted}`}>No broadcasts published yet.</div>
          ) : (
            (announcements || []).map((a) => (
              <div key={a.id} className={`p-3.5 rounded-xl border space-y-1.5 text-xs ${a.is_pinned ? 'border-amber-400/50 bg-amber-500/10' : t.surfaceSoft}`}>
                {editingId === a.id ? (
                  <div className="space-y-2">
                    <input value={editDraft.title} onChange={(e) => setEditDraft((p) => ({ ...p, title: e.target.value }))} className={`w-full px-3 py-1.5 rounded-lg text-xs font-bold border ${t.input}`} />
                    <textarea rows={3} value={editDraft.message} onChange={(e) => setEditDraft((p) => ({ ...p, message: e.target.value }))} className={`w-full px-3 py-1.5 rounded-lg text-xs border ${t.input}`} />
                    <div className="grid grid-cols-2 gap-2">
                      <select value={editDraft.priority} onChange={(e) => setEditDraft((p) => ({ ...p, priority: e.target.value }))} className={`px-2.5 py-1.5 rounded-lg text-xs border ${t.input}`}>
                        <option value="notice">Notice</option><option value="important">Important</option><option value="urgent">Urgent</option>
                      </select>
                      <select value={editDraft.target_role} onChange={(e) => setEditDraft((p) => ({ ...p, target_role: e.target.value }))} className={`px-2.5 py-1.5 rounded-lg text-xs border ${t.input}`}>
                        <option value="all">All Users</option><option value="student">Students Only</option><option value="mentor">Mentors Only</option><option value="staff">Staff Only</option>
                      </select>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={async () => { const ok = await onUpdateBroadcast?.(a.id, editDraft); if (ok) setEditingId(null); }} className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-[11px] font-extrabold cursor-pointer">Save Edit ✓</button>
                      <button type="button" onClick={() => setEditingId(null)} className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${t.chipBtn}`}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {a.is_pinned && <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-extrabold uppercase bg-amber-400/20 text-amber-500 inline-flex items-center gap-1"><Pin className="w-2.5 h-2.5" /> Pinned</span>}
                        <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-extrabold uppercase bg-[#0088FF]/20 ${t.accent}`}>{a.priority || 'notice'}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold uppercase ${t.chipBtn}`}>To: {a.target_role || 'all'}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {canPinNotifs && onTogglePinBroadcast && (
                          <button type="button" onClick={() => onTogglePinBroadcast(a)} className={`px-2 py-1 rounded-lg text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${a.is_pinned ? 'bg-amber-400/25 text-amber-500' : t.chipBtn}`}>
                            <Pin className="w-3 h-3" /> {a.is_pinned ? 'Unpin' : 'Pin'}
                          </button>
                        )}
                        {isOwner && onUpdateBroadcast && (
                          <button type="button" onClick={() => { setEditingId(a.id); setEditDraft({ title: a.title || '', message: a.message || '', priority: a.priority || 'notice', target_role: a.target_role || 'all' }); }} className={`px-2 py-1 rounded-lg bg-[#0088FF]/20 text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${t.accent}`}>
                            <Edit3 className="w-3 h-3" /> Edit
                          </button>
                        )}
                        {isOwner && onDeleteBroadcast && (
                          confirmDelId === a.id ? (
                            <div className="flex items-center gap-1">
                              <button onClick={() => { onDeleteBroadcast(a.id); setConfirmDelId(null); }} className="px-2 py-0.5 rounded bg-rose-500 text-white text-[10px] font-extrabold cursor-pointer">Confirm Del</button>
                              <button onClick={() => setConfirmDelId(null)} className={`px-2 py-0.5 rounded text-[10px] cursor-pointer ${t.chipBtn}`}>No</button>
                            </div>
                          ) : (
                            <button onClick={() => setConfirmDelId(a.id)} className="p-1 rounded-lg bg-rose-500/15 text-rose-500 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                          )
                        )}
                      </div>
                    </div>
                    <div className="font-extrabold">{a.title}</div>
                    <div className={`text-[11px] ${t.muted}`}>{a.message}</div>
                  </>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function MentorsStudioPanel({ mentors, allProfiles, interests, onSaveMentor, onDeleteMentor, onMarkInterestStatus, onRefresh, notify, t }) {
  const emptyForm = { id: '', name: '', email: '', college: '', rank: '', specialty: '', bio: '', slots: 5, call_price: 199, call_note: '30-min 1-on-1 NEET Strategy & Doubt Call', photo_url: '', is_active: true };
  const [form, setForm] = useState(emptyForm);
  const [isEditing, setIsEditing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [confirmDelId, setConfirmDelId] = useState(null);

  const safePhotoUrl = typeof form.photo_url === 'string' ? form.photo_url : '';
  const mentorUsers = (allProfiles || []).filter((u) => ['mentor', 'admin', 'super_admin'].includes(String(u.role || '').toLowerCase()));

  const handlePhotoFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, 320, 0.82);
      setForm((p) => ({ ...p, photo_url: dataUrl }));
      notify('Photo compressed & ready — click Save Mentor Profile ✓', 'success');
    } catch (err) {
      notify(err?.message || 'Could not process image.', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const submit = async () => {
    const ok = await onSaveMentor({ ...form, photo_url: safePhotoUrl }, !isEditing);
    if (ok) {
      setForm(emptyForm);
      setIsEditing(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-4">
      <div className={`lg:col-span-5 rounded-2xl border p-5 space-y-3 ${t.surface}`}>
        <div className="flex items-center justify-between">
          <div>
            <span className={`text-[10px] font-mono font-extrabold uppercase ${t.accent}`}>Super Admin Control</span>
            <h3 className="text-sm font-extrabold">{isEditing ? `Edit Mentor: ${form.name}` : 'Create New Mentor Profile'}</h3>
          </div>
          {isEditing && (
            <button type="button" onClick={() => { setForm(emptyForm); setIsEditing(false); }} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${t.chipBtn}`}>+ New</button>
          )}
        </div>

        <div className={`p-3.5 rounded-2xl border flex items-center gap-3.5 ${t.surfaceSoft}`}>
          {safePhotoUrl ? (
            <MentorPhotoAvatar photoUrl={safePhotoUrl} name={form.name || 'M'} size="md" />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-slate-800 border border-white/10 flex items-center justify-center text-slate-400 shrink-0">
              <Camera className="w-6 h-6" />
            </div>
          )}
          <div className="space-y-1.5 flex-1 min-w-0">
            <div className="flex flex-wrap gap-1.5">
              <label className="px-3 py-1.5 rounded-lg bg-[#0088FF] hover:bg-[#0077e6] text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer">
                <Camera className="w-3.5 h-3.5" /> {uploading ? 'Processing...' : 'Upload Photo'}
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoFile} className="hidden" />
              </label>
              {safePhotoUrl && (
                <button type="button" onClick={() => setForm((p) => ({ ...p, photo_url: '' }))} className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 text-rose-500 text-[11px] font-bold cursor-pointer">Remove</button>
              )}
            </div>
            <input type="text" value={safePhotoUrl.startsWith('data:') ? '' : safePhotoUrl} onChange={(e) => setForm((p) => ({ ...p, photo_url: e.target.value }))} placeholder="Or paste direct image URL (https://...)" className={`w-full px-2.5 py-1.5 rounded-lg text-[11px] border ${t.input}`} />
          </div>
        </div>

        {mentorUsers.length > 0 && !isEditing && (
          <select
            value={form.email}
            onChange={(e) => {
              const em = e.target.value;
              const match = mentorUsers.find((u) => u.email === em);
              setForm((p) => ({ ...p, email: em, name: p.name || match?.full_name || '' }));
            }}
            className={`w-full px-3 py-2 rounded-xl text-xs border ${t.input}`}
          >
            <option value="">Link to registered Mentor account (for self photo upload)...</option>
            {mentorUsers.map((u) => <option key={u.id} value={u.email}>{u.full_name || u.email} ({u.email} • {u.role})</option>)}
          </select>
        )}

        <div className="grid grid-cols-2 gap-2">
          <input value={form.name || ''} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="Mentor Full Name *" className={`px-3 py-2 rounded-xl text-xs border ${t.input}`} />
          <input type="email" value={form.email || ''} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} placeholder="Mentor Email" className={`px-3 py-2 rounded-xl text-xs border ${t.input}`} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input value={form.college || ''} onChange={(e) => setForm((p) => ({ ...p, college: e.target.value }))} placeholder="College (e.g. AIIMS Delhi)" className={`px-3 py-2 rounded-xl text-xs border ${t.input}`} />
          <input value={form.rank || ''} onChange={(e) => setForm((p) => ({ ...p, rank: e.target.value }))} placeholder="AIR & Score (e.g. AIR 47 • 710/720)" className={`px-3 py-2 rounded-xl text-xs border ${t.input}`} />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <input value={form.specialty || ''} onChange={(e) => setForm((p) => ({ ...p, specialty: e.target.value }))} placeholder="Specialty" className={`col-span-2 px-3 py-2 rounded-xl text-xs border ${t.input}`} />
          <input type="number" min={0} value={form.slots ?? 0} onChange={(e) => setForm((p) => ({ ...p, slots: Number(e.target.value) }))} placeholder="Slots" className={`px-3 py-2 rounded-xl text-xs font-mono border ${t.input}`} />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className={`text-[10px] font-mono ${t.muted}`}>Call Price (₹)</label>
            <input type="number" min={0} value={form.call_price ?? 199} onChange={(e) => setForm((p) => ({ ...p, call_price: Number(e.target.value) }))} placeholder="199" className={`w-full mt-1 px-3 py-2 rounded-xl text-xs font-mono border ${t.input}`} />
          </div>
          <div className="col-span-2">
            <label className={`text-[10px] font-mono ${t.muted}`}>1-on-1 Call Note / Offer Text</label>
            <input value={form.call_note || ''} onChange={(e) => setForm((p) => ({ ...p, call_note: e.target.value }))} placeholder="e.g. 30-min Strategy + Doubt Call" className={`w-full mt-1 px-3 py-2 rounded-xl text-xs border ${t.input}`} />
          </div>
        </div>
        <textarea rows={3} value={form.bio || ''} onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))} placeholder="Short mentor bio..." className={`w-full px-3 py-2 rounded-xl text-xs border ${t.input}`} />

        <label className={`flex items-center gap-2 text-xs font-bold px-3 py-2 rounded-xl border cursor-pointer ${t.surfaceSoft}`}>
          <input type="checkbox" checked={form.is_active !== false} onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))} className="accent-emerald-400" />
          <span>Visible on Public 1-on-1 Mentors Page</span>
        </label>

        <button type="button" onClick={submit} className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 text-xs font-extrabold cursor-pointer">
          {isEditing ? 'Save Mentor Changes ✓' : 'Create Mentor Profile →'}
        </button>
      </div>

      <div className={`lg:col-span-7 rounded-2xl border p-5 space-y-3 ${t.surface}`}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold">All Mentor Profiles ({(mentors || []).length})</h3>
          {onRefresh && (
            <button type="button" onClick={() => onRefresh()} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${t.chipBtn}`}>
              <RefreshCw className="w-3 h-3" /> Sync Live
            </button>
          )}
        </div>
        <div className="space-y-2.5 max-h-[520px] overflow-y-auto">
          {(mentors || []).map((m) => (
              <div key={m.id} className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${t.surfaceSoft}`}>
                <div className="flex items-center gap-3 min-w-0">
                  <MentorPhotoAvatar photoUrl={m.photo_url} name={m.name} size="sm" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-extrabold truncate">{m.name}</span>
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-mono font-extrabold bg-emerald-500/20 text-emerald-500">
                        {Number(m.call_price ?? 199) > 0 ? `₹${m.call_price ?? 199}` : 'FREE'}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${m.is_active !== false ? 'bg-[#0088FF]/20 text-[#00D4FF]' : 'bg-slate-500/20 text-slate-500'}`}>
                        {m.is_active !== false ? 'Live' : 'Hidden'}
                      </span>
                    </div>
                    <div className={`text-[11px] font-mono ${t.muted}`}>{m.college} • {m.rank} • {m.slots} slots</div>
                    {m.call_note && <div className={`text-[10px] truncate ${t.muted}`}>{m.call_note}</div>}
                    {m.email && <div className={`text-[10px] font-mono truncate ${t.accent}`}>{m.email}</div>}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button type="button" onClick={() => { setForm({ ...emptyForm, ...m, call_price: m.call_price ?? 199, call_note: m.call_note || '30-min 1-on-1 NEET Strategy & Doubt Call', photo_url: m.photo_url || '' }); setIsEditing(true); }} className={`px-2.5 py-1.5 rounded-lg bg-[#0088FF]/20 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${t.accent}`}>
                    <Edit3 className="w-3 h-3" /> Edit
                  </button>
                  {confirmDelId === m.id ? (
                    <>
                      <button type="button" onClick={() => { onDeleteMentor(m.id); setConfirmDelId(null); }} className="px-2.5 py-1.5 rounded-lg bg-rose-500 text-white text-[11px] font-extrabold cursor-pointer">Confirm</button>
                      <button type="button" onClick={() => setConfirmDelId(null)} className={`px-2.5 py-1.5 rounded-lg text-[11px] cursor-pointer ${t.chipBtn}`}>No</button>
                    </>
                  ) : (
                    <button type="button" onClick={() => setConfirmDelId(m.id)} className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 text-rose-500 text-[11px] font-extrabold cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                  )}
                </div>
              </div>
          ))}
        </div>
      </div>

      {/* Super Admin View: All Interested Student Leads & Messages */}
      <div className={`lg:col-span-12 rounded-2xl border p-5 space-y-3 ${t.surface}`}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="text-[10px] font-mono font-extrabold uppercase text-emerald-500">Live 1-on-1 Interest Inbox</span>
            <h3 className="text-sm font-extrabold">Students Interested in Mentors ({(interests || []).length})</h3>
          </div>
          <MessageSquare className="w-4 h-4 text-emerald-500" />
        </div>
        {(interests || []).length === 0 ? (
          <div className={`text-xs ${t.muted}`}>No student interest messages yet. When a student clicks "Interested" on any mentor card, it appears here & in the Notification Bell instantly.</div>
        ) : (
          <div className="grid md:grid-cols-2 gap-3 max-h-80 overflow-y-auto">
            {(interests || []).map((lead) => (
              <div key={lead.id} className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${lead.status === 'new' ? 'border-emerald-500/40 bg-emerald-500/10' : t.surfaceSoft}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold">{lead.student_name} → <span className={t.accent}>{lead.mentor_name}</span></span>
                  {lead.status === 'new' ? (
                    <button onClick={() => onMarkInterestStatus?.(lead.id, 'contacted')} className="px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 text-[10px] font-extrabold cursor-pointer">Mark Contacted ✓</button>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-slate-500/20 text-slate-400 text-[10px] font-mono font-bold uppercase">{lead.status}</span>
                  )}
                </div>
                <div className={`p-2 rounded-lg border ${t.surface}`}>"{lead.message}"</div>
                <div className={`text-[10px] font-mono flex flex-wrap justify-between gap-1 ${t.muted}`}>
                  <span>{lead.student_email}{lead.student_phone ? ` • ${lead.student_phone}` : ''}</span>
                  <span>{lead.created_at ? new Date(lead.created_at).toLocaleString() : ''}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function MentorInterestModal({ mentor, sessionUser, profile, onClose, onRequireLogin, onSubmit, t }) {
  const [message, setMessage] = useState('');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [busy, setBusy] = useState(false);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!sessionUser) return onRequireLogin();
    setBusy(true);
    await onSubmit({ mentor, message, phone });
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className={`max-w-md w-full rounded-2xl border p-6 space-y-4 ${t.surface}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <MentorPhotoAvatar photoUrl={mentor.photo_url} name={mentor.name} size="sm" />
            <div className="min-w-0">
              <span className="text-[10px] font-mono font-extrabold uppercase text-emerald-500">Show Interest</span>
              <h3 className="text-sm font-extrabold truncate">{mentor.name}</h3>
            </div>
          </div>
          <button onClick={onClose} className={`p-1.5 rounded-lg cursor-pointer ${t.chipBtn}`}><X className="w-4 h-4" /></button>
        </div>

        <p className={`text-xs ${t.muted}`}>
          Write your doubts, target score, or preferred time below. Both <strong className={t.textStrong}>{mentor.name}</strong> and <strong className={t.textStrong}>Super Admin</strong> will be notified immediately!
        </p>

        <form onSubmit={handleSend} className="space-y-3">
          <textarea
            required
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Hi! I am preparing for NEET 2027, scoring ~540 in mocks and need help with Physics & revision schedule..."
            className={`w-full px-3.5 py-2.5 rounded-xl text-xs border ${t.input}`}
          />
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="WhatsApp / Phone Number (Optional)"
            className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-mono border ${t.input}`}
          />
          <button
            disabled={busy}
            type="submit"
            className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer"
          >
            {busy ? 'Sending...' : sessionUser ? 'Send Interest & Notify Mentor ✓' : 'Sign In to Send Interest →'}
          </button>
        </form>
      </div>
    </div>
  );
}

function UsersManagerPanel({ allProfiles, isOwner, onRoleChange, onUpdateUser, t }) {
  const [search, setSearch] = useState('');
  const [editingUid, setEditingUid] = useState(null);
  const [draft, setDraft] = useState({ full_name: '', role: 'student', tier: 'free' });

  const filtered = (allProfiles || []).filter((u) => {
    if (!search.trim()) return true;
    const s = search.toLowerCase();
    return `${u.full_name || ''} ${u.email || ''} ${u.role || ''} ${u.tier || ''}`.toLowerCase().includes(s);
  });

  return (
    <div className={`rounded-2xl border p-5 space-y-3 ${t.surface}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-extrabold">Registered Users ({allProfiles.length})</h3>
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email, role..." className={`w-full pl-9 pr-3 py-1.5 rounded-xl text-xs border ${t.input}`} />
        </div>
      </div>
      <div className="space-y-2 max-h-[460px] overflow-y-auto">
        {filtered.map((u) => (
          <div key={u.id} className={`p-3 rounded-xl border text-xs ${t.surfaceSoft}`}>
            {isOwner && editingUid === u.id ? (
              <div className="space-y-2">
                <div className="grid sm:grid-cols-3 gap-2">
                  <input value={draft.full_name} onChange={(e) => setDraft((p) => ({ ...p, full_name: e.target.value }))} placeholder="Full Name" className={`px-2.5 py-1.5 rounded-lg text-xs border ${t.input}`} />
                  <select value={draft.tier} onChange={(e) => setDraft((p) => ({ ...p, tier: e.target.value }))} className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border ${t.input}`}>
                    <option value="free">tier: free</option>
                    <option value="notes_bundle">tier: notes_bundle</option>
                    <option value="test_series">tier: test_series</option>
                    <option value="mentorship_pro">tier: mentorship_pro</option>
                  </select>
                  <select value={draft.role} onChange={(e) => setDraft((p) => ({ ...p, role: e.target.value }))} className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border ${t.input}`}>
                    <option value="student">student</option>
                    <option value="mentor">mentor</option>
                    <option value="moderator">moderator</option>
                    <option value="test_uploader">test_uploader</option>
                    <option value="admin">admin</option>
                    <option value="super_admin">super_admin</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className={`font-mono text-[10px] ${t.muted}`}>{u.email}</span>
                  <div className="flex gap-1.5">
                    <button onClick={async () => { const ok = await onUpdateUser(u.id, draft); if (ok) setEditingUid(null); }} className="px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 text-[11px] font-extrabold cursor-pointer">Save ✓</button>
                    <button onClick={() => setEditingUid(null)} className={`px-2.5 py-1 rounded-lg text-[11px] cursor-pointer ${t.chipBtn}`}>Cancel</button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold">{u.full_name || 'Student'}</div>
                  <div className={`font-mono text-[11px] ${t.muted}`}>{u.email} • Tier: {u.tier || 'free'}</div>
                </div>
                {isOwner ? (
                  <div className="flex items-center gap-2">
                    <select value={u.role || 'student'} onChange={(e) => onRoleChange(u.id, e.target.value)} className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border ${t.input}`}>
                      <option value="student">student</option>
                      <option value="mentor">mentor</option>
                      <option value="moderator">moderator</option>
                      <option value="test_uploader">test_uploader</option>
                      <option value="admin">admin</option>
                      <option value="super_admin">super_admin</option>
                    </select>
                    <button onClick={() => { setEditingUid(u.id); setDraft({ full_name: u.full_name || '', role: u.role || 'student', tier: u.tier || 'free' }); }} className={`px-2.5 py-1.5 rounded-lg bg-[#0088FF]/20 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${t.accent}`}>
                      <Edit3 className="w-3 h-3" /> Edit
                    </button>
                  </div>
                ) : (
                  <span className={`font-mono text-[11px] uppercase font-bold ${t.accent}`}>{u.role}</span>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function ContentManagerPanel({
  notes, tests, qbank, polls,
  onUpdateNote, onDeleteNote,
  onUpdateTest, onDeleteTest,
  onUpdateQbank, onDeleteQbank,
  onUpdatePoll, onDeletePoll,
  onRefresh, t,
}) {
  const [section, setSection] = useState('notes');
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [editForm, setEditForm] = useState({ subject: 'Biology', chapter: '', title: '', body: '' });
  const [editingTestId, setEditingTestId] = useState(null);
  const [testDraft, setTestDraft] = useState({ title: '', pack: '', duration: 180, hasQuestions: false, questionsText: '[]' });
  const [editingQId, setEditingQId] = useState(null);
  const [qDraft, setQDraft] = useState({ subject: 'Biology', chapter: '', difficulty: 'Medium', q: '', opts: ['', '', '', ''], ans: 0, exp: '' });
  const [editingPollId, setEditingPollId] = useState(null);
  const [pollDraft, setPollDraft] = useState({ subject: 'Biology', chapter: '', q: '', opts: ['', '', '', ''], ans: 0, exp: '' });
  const [confirmKey, setConfirmKey] = useState(null);
  const [qSearch, setQSearch] = useState('');

  const filteredQbank = (qbank || []).filter((q) => {
    if (!qSearch.trim()) return true;
    const s = qSearch.toLowerCase();
    return `${q.subject || ''} ${q.chapter || ''} ${q.q || ''}`.toLowerCase().includes(s);
  });

  return (
    <div className={`rounded-2xl border p-5 space-y-4 ${t.surface}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'notes', label: `Notes (${(notes || []).length})` },
            { id: 'tests', label: `Pro CBT Tests (${(tests || []).length})` },
            { id: 'qbank', label: `Q-Bank (${(qbank || []).length})` },
            { id: 'polls', label: `Daily Polls (${(polls || []).length})` },
          ].map((s) => (
            <button key={s.id} onClick={() => setSection(s.id)} className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${section === s.id ? 'bg-[#0088FF] text-white' : t.surfaceSoft}`}>
              {s.label}
            </button>
          ))}
        </div>
        {onRefresh && (
          <button onClick={() => onRefresh()} className={`px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${t.chipBtn}`}>
            <RefreshCw className="w-3.5 h-3.5" /> Sync
          </button>
        )}
      </div>

      {/* 1. NOTES */}
      {section === 'notes' && (
        <div className="space-y-2.5 max-h-[500px] overflow-y-auto">
          {(notes || []).length === 0 ? (
            <div className={`text-xs ${t.muted}`}>No paid notes in database yet. Publish one from Uploader Studio.</div>
          ) : (
            notes.map((n) => (
              <div key={n.id} className={`p-3.5 rounded-xl border text-xs space-y-2 ${t.surfaceSoft}`}>
                {editingNoteId === n.id ? (
                  <div className="space-y-2">
                    <div className="grid sm:grid-cols-2 gap-2">
                      <select value={editForm.subject} onChange={(e) => setEditForm((p) => ({ ...p, subject: e.target.value }))} className={`px-2.5 py-1.5 rounded-lg text-xs border ${t.input}`}>
                        <option>Biology</option><option>Chemistry</option><option>Physics</option>
                      </select>
                      <input value={editForm.chapter} onChange={(e) => setEditForm((p) => ({ ...p, chapter: e.target.value }))} placeholder="Chapter" className={`px-2.5 py-1.5 rounded-lg text-xs border ${t.input}`} />
                    </div>
                    <input value={editForm.title} onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))} placeholder="Note Title" className={`w-full px-3 py-1.5 rounded-lg text-xs font-bold border ${t.input}`} />
                    <textarea rows={5} value={editForm.body} onChange={(e) => setEditForm((p) => ({ ...p, body: e.target.value }))} className={`w-full px-3 py-1.5 rounded-lg text-xs border ${t.input}`} />
                    <div className="flex gap-2">
                      <button onClick={async () => { const ok = await onUpdateNote(n.id, editForm); if (ok) setEditingNoteId(null); }} className="px-4 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-extrabold cursor-pointer">Save Note ✓</button>
                      <button onClick={() => setEditingNoteId(null)} className={`px-3 py-1.5 rounded-lg text-xs cursor-pointer ${t.chipBtn}`}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className={`text-[10px] font-mono font-bold ${t.accent}`}>{n.subject} • {n.chapter}</div>
                      <div className="font-extrabold">{n.title}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button onClick={() => { setEditingNoteId(n.id); setEditForm({ subject: n.subject || 'Biology', chapter: n.chapter || '', title: n.title || '', body: n.body || '' }); }} className={`px-2.5 py-1.5 rounded-lg bg-[#0088FF]/20 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${t.accent}`}><Edit3 className="w-3 h-3" /> Edit</button>
                      {confirmKey === `note-${n.id}` ? (
                        <div className="flex gap-1.5">
                          <button onClick={() => { onDeleteNote(n.id); setConfirmKey(null); }} className="px-3 py-1 rounded-lg bg-rose-500 text-white text-[10px] font-extrabold cursor-pointer">Confirm</button>
                          <button onClick={() => setConfirmKey(null)} className={`px-2 py-1 rounded-lg text-[10px] cursor-pointer ${t.chipBtn}`}>No</button>
                        </div>
                      ) : (
                        <button onClick={() => setConfirmKey(`note-${n.id}`)} className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 text-rose-500 text-[11px] font-extrabold cursor-pointer">Delete</button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* 2. PRO CBT TESTS */}
      {section === 'tests' && (
        <div className="space-y-2.5 max-h-[500px] overflow-y-auto">
          {(tests || []).map((test) => (
            <div key={test.id} className={`p-3.5 rounded-xl border text-xs space-y-2.5 ${t.surfaceSoft}`}>
              {editingTestId === test.id ? (
                <div className="space-y-2.5">
                  <div className="grid sm:grid-cols-3 gap-2">
                    <input value={testDraft.title} onChange={(e) => setTestDraft((p) => ({ ...p, title: e.target.value }))} placeholder="Test Title" className={`sm:col-span-2 px-3 py-2 rounded-xl text-xs font-bold border ${t.input}`} />
                    <input type="number" min={5} value={testDraft.duration} onChange={(e) => setTestDraft((p) => ({ ...p, duration: Number(e.target.value) }))} placeholder="Duration" className={`px-3 py-2 rounded-xl text-xs font-mono border ${t.input}`} />
                  </div>
                  <input value={testDraft.pack} onChange={(e) => setTestDraft((p) => ({ ...p, pack: e.target.value }))} placeholder="Test Pack Label" className={`w-full px-3 py-2 rounded-xl text-xs border ${t.input}`} />
                  {testDraft.hasQuestions && (
                    <textarea rows={7} value={testDraft.questionsText} onChange={(e) => setTestDraft((p) => ({ ...p, questionsText: e.target.value }))} className={`w-full px-3 py-2 rounded-xl text-[11px] font-mono border ${t.input}`} />
                  )}
                  <div className="flex gap-2">
                    <button onClick={async () => { const ok = await onUpdateTest?.(test.id, testDraft.hasQuestions ? testDraft : { title: testDraft.title, pack: testDraft.pack, duration: testDraft.duration }); if (ok) setEditingTestId(null); }} className="px-4 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-extrabold cursor-pointer">Save Test ✓</button>
                    <button onClick={() => setEditingTestId(null)} className={`px-3 py-1.5 rounded-lg text-xs cursor-pointer ${t.chipBtn}`}>Cancel</button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-extrabold">{test.title}</div>
                    <div className={`text-[11px] font-mono ${t.muted}`}>ID: {test.id} • {test.pack || 'Pro Series'} • {test.duration} mins • {test.question_count || test.questions?.length || 0} Qs</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button onClick={() => { setEditingTestId(test.id); setTestDraft({ title: test.title || '', pack: test.pack || 'NEET Pro Test Series', duration: test.duration || 180, hasQuestions: Array.isArray(test.questions), questionsText: Array.isArray(test.questions) ? JSON.stringify(test.questions, null, 2) : '[]' }); }} className={`px-2.5 py-1.5 rounded-lg bg-[#0088FF]/20 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${t.accent}`}><Edit3 className="w-3 h-3" /> Edit</button>
                    {confirmKey === `test-${test.id}` ? (
                      <div className="flex gap-1.5">
                        <button onClick={() => { onDeleteTest(test.id); setConfirmKey(null); }} className="px-3 py-1 rounded-lg bg-rose-500 text-white text-[10px] font-extrabold cursor-pointer">Confirm</button>
                        <button onClick={() => setConfirmKey(null)} className={`px-2 py-1 rounded-lg text-[10px] cursor-pointer ${t.chipBtn}`}>No</button>
                      </div>
                    ) : (
                      <button onClick={() => setConfirmKey(`test-${test.id}`)} className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 text-rose-500 text-[11px] font-extrabold cursor-pointer">Delete</button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 3. Q-BANK */}
      {section === 'qbank' && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={qSearch} onChange={(e) => setQSearch(e.target.value)} placeholder="Search by subject, chapter, or question..." className={`w-full pl-9 pr-3 py-2 rounded-xl text-xs border ${t.input}`} />
          </div>
          <div className="space-y-2 max-h-[480px] overflow-y-auto">
            {filteredQbank.map((q) => (
              <div key={q.id} className={`p-3.5 rounded-xl border text-xs space-y-2 ${t.surfaceSoft}`}>
                {editingQId === q.id ? (
                  <div className="space-y-2">
                    <div className="grid sm:grid-cols-3 gap-2">
                      <select value={qDraft.subject} onChange={(e) => setQDraft((p) => ({ ...p, subject: e.target.value }))} className={`px-2.5 py-1.5 rounded-lg text-xs border ${t.input}`}>
                        <option>Biology</option><option>Physics</option><option>Chemistry</option>
                      </select>
                      <input value={qDraft.chapter} onChange={(e) => setQDraft((p) => ({ ...p, chapter: e.target.value }))} placeholder="Chapter" className={`px-2.5 py-1.5 rounded-lg text-xs border ${t.input}`} />
                      <select value={qDraft.difficulty} onChange={(e) => setQDraft((p) => ({ ...p, difficulty: e.target.value }))} className={`px-2.5 py-1.5 rounded-lg text-xs border ${t.input}`}>
                        <option>Easy</option><option>Medium</option><option>Hard</option>
                      </select>
                    </div>
                    <textarea rows={2} value={qDraft.q} onChange={(e) => setQDraft((p) => ({ ...p, q: e.target.value }))} className={`w-full px-3 py-1.5 rounded-lg text-xs font-bold border ${t.input}`} />
                    <div className="grid sm:grid-cols-2 gap-2">
                      {(qDraft.opts || []).map((opt, oi) => (
                        <input key={oi} value={opt} onChange={(e) => setQDraft((p) => ({ ...p, opts: p.opts.map((x, i) => (i === oi ? e.target.value : x)) }))} placeholder={`Option ${String.fromCharCode(65 + oi)}`} className={`px-2.5 py-1.5 rounded-lg text-xs border ${t.input}`} />
                      ))}
                    </div>
                    <div className="grid sm:grid-cols-3 gap-2">
                      <select value={qDraft.ans} onChange={(e) => setQDraft((p) => ({ ...p, ans: Number(e.target.value) }))} className={`px-2.5 py-1.5 rounded-lg text-xs border ${t.input}`}>
                        <option value={0}>Correct: A</option><option value={1}>Correct: B</option><option value={2}>Correct: C</option><option value={3}>Correct: D</option>
                      </select>
                      <input value={qDraft.exp} onChange={(e) => setQDraft((p) => ({ ...p, exp: e.target.value }))} placeholder="Explanation" className={`sm:col-span-2 px-2.5 py-1.5 rounded-lg text-xs border ${t.input}`} />
                    </div>
                    <div className="flex gap-2">
                      <button onClick={async () => { const ok = await onUpdateQbank?.(q.id, qDraft); if (ok) setEditingQId(null); }} className="px-4 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-extrabold cursor-pointer">Save Question ✓</button>
                      <button onClick={() => setEditingQId(null)} className={`px-3 py-1.5 rounded-lg text-xs cursor-pointer ${t.chipBtn}`}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5 max-w-2xl">
                      <div className={`text-[10px] font-mono font-bold ${t.accent}`}>{q.subject} • {q.chapter} ({q.difficulty})</div>
                      <div className="font-bold">{q.q}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button onClick={() => { setEditingQId(q.id); setQDraft({ subject: q.subject || 'Biology', chapter: q.chapter || '', difficulty: q.difficulty || 'Medium', q: q.q || '', opts: Array.isArray(q.opts) && q.opts.length >= 4 ? [...q.opts] : ['', '', '', ''], ans: q.ans ?? 0, exp: q.exp || '' }); }} className={`px-2.5 py-1.5 rounded-lg bg-[#0088FF]/20 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${t.accent}`}><Edit3 className="w-3 h-3" /> Edit</button>
                      {confirmKey === `qb-${q.id}` ? (
                        <div className="flex gap-1.5">
                          <button onClick={() => { onDeleteQbank(q.id); setConfirmKey(null); }} className="px-3 py-1 rounded-lg bg-rose-500 text-white text-[10px] font-extrabold cursor-pointer">Confirm</button>
                          <button onClick={() => setConfirmKey(null)} className={`px-2 py-1 rounded-lg text-[10px] cursor-pointer ${t.chipBtn}`}>No</button>
                        </div>
                      ) : (
                        <button onClick={() => setConfirmKey(`qb-${q.id}`)} className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 text-rose-500 text-[11px] font-extrabold cursor-pointer">Delete</button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. POLLS */}
      {section === 'polls' && (
        <div className="space-y-2.5 max-h-[480px] overflow-y-auto">
          {(polls || []).map((p) => (
            <div key={p.id} className={`p-3.5 rounded-xl border text-xs space-y-2 ${t.surfaceSoft}`}>
              {editingPollId === p.id ? (
                <div className="space-y-2">
                  <div className="grid sm:grid-cols-2 gap-2">
                    <select value={pollDraft.subject} onChange={(e) => setPollDraft((x) => ({ ...x, subject: e.target.value }))} className={`px-2.5 py-1.5 rounded-lg text-xs border ${t.input}`}>
                      <option>Biology</option><option>Physics</option><option>Chemistry</option>
                    </select>
                    <input value={pollDraft.chapter} onChange={(e) => setPollDraft((x) => ({ ...x, chapter: e.target.value }))} placeholder="Chapter" className={`px-2.5 py-1.5 rounded-lg text-xs border ${t.input}`} />
                  </div>
                  <input value={pollDraft.q} onChange={(e) => setPollDraft((x) => ({ ...x, q: e.target.value }))} className={`w-full px-3 py-1.5 rounded-lg text-xs font-bold border ${t.input}`} />
                  <div className="grid sm:grid-cols-2 gap-2">
                    {(pollDraft.opts || []).map((opt, oi) => (
                      <input key={oi} value={opt} onChange={(e) => setPollDraft((x) => ({ ...x, opts: x.opts.map((v, i) => (i === oi ? e.target.value : v)) }))} className={`px-2.5 py-1.5 rounded-lg text-xs border ${t.input}`} />
                    ))}
                  </div>
                  <div className="grid sm:grid-cols-3 gap-2">
                    <select value={pollDraft.ans} onChange={(e) => setPollDraft((x) => ({ ...x, ans: Number(e.target.value) }))} className={`px-2.5 py-1.5 rounded-lg text-xs border ${t.input}`}>
                      <option value={0}>Correct: A</option><option value={1}>Correct: B</option><option value={2}>Correct: C</option><option value={3}>Correct: D</option>
                    </select>
                    <input value={pollDraft.exp} onChange={(e) => setPollDraft((x) => ({ ...x, exp: e.target.value }))} placeholder="Explanation" className={`sm:col-span-2 px-2.5 py-1.5 rounded-lg text-xs border ${t.input}`} />
                  </div>
                  <div className="flex gap-2">
                    <button onClick={async () => { const ok = await onUpdatePoll?.(p.id, pollDraft); if (ok) setEditingPollId(null); }} className="px-4 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-extrabold cursor-pointer">Save Poll ✓</button>
                    <button onClick={() => setEditingPollId(null)} className={`px-3 py-1.5 rounded-lg text-xs cursor-pointer ${t.chipBtn}`}>Cancel</button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className={`text-[10px] font-mono font-bold ${t.accent}`}>{p.subject} • {p.chapter}</div>
                    <div className="font-bold">{p.q}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button onClick={() => { setEditingPollId(p.id); setPollDraft({ subject: p.subject || 'Biology', chapter: p.chapter || 'General', q: p.q || '', opts: Array.isArray(p.opts) && p.opts.length >= 4 ? [...p.opts] : ['', '', '', ''], ans: p.ans ?? 0, exp: p.exp || '' }); }} className={`px-2.5 py-1.5 rounded-lg bg-[#0088FF]/20 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${t.accent}`}><Edit3 className="w-3 h-3" /> Edit</button>
                    {confirmKey === `poll-${p.id}` ? (
                      <div className="flex gap-1.5">
                        <button onClick={() => { onDeletePoll(p.id); setConfirmKey(null); }} className="px-3 py-1 rounded-lg bg-rose-500 text-white text-[10px] font-extrabold cursor-pointer">Confirm</button>
                        <button onClick={() => setConfirmKey(null)} className={`px-2 py-1 rounded-lg text-[10px] cursor-pointer ${t.chipBtn}`}>No</button>
                      </div>
                    ) : (
                      <button onClick={() => setConfirmKey(`poll-${p.id}`)} className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 text-rose-500 text-[11px] font-extrabold cursor-pointer">Delete Poll</button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function MentorHubPanel({
  actualRole, mentors, bookings, interests, checkins, polls, canDeletePolls, canPinNotifs,
  currentEmail, coupons, commissions, announcements,
  onUploadOwnPhoto, onMarkInterestStatus, onSendBroadcast, onUpdateBroadcast, onDeleteBroadcast, onTogglePinBroadcast,
  onDeletePoll, notify, onAddPoll, t,
}) {
  const [q, setQ] = useState('');
  const [opts, setOpts] = useState(['', '', '', '']);
  const [ans, setAns] = useState(0);
  const [sub, setSub] = useState('Biology');
  const [exp, setExp] = useState('');
  const [confirmPollDelId, setConfirmPollDelId] = useState(null);
  const [photoBusy, setPhotoBusy] = useState(false);

  const myMentorProfile = (mentors || []).find((m) => currentEmail && normEmail(m.email) === currentEmail);
  const canSelfUploadPhoto = actualRole === 'mentor' || actualRole === 'super_admin';

  const handleMyPhotoChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoBusy(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, 320, 0.82);
      await onUploadOwnPhoto?.(dataUrl);
    } catch (err) {
      notify?.(err?.message || 'Photo upload failed.', 'error');
    } finally {
      setPhotoBusy(false);
      e.target.value = '';
    }
  };

  const myCodes = (coupons || []).filter((c) => !currentEmail || normEmail(c.mentor_email) === currentEmail);
  const myComms = (commissions || []).filter((c) => !currentEmail || normEmail(c.mentor_email) === currentEmail);
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://mentorbuddy.in';

  return (
    <div className="space-y-4">
      {/* Mentor Self Profile Photo Upload */}
      {canSelfUploadPhoto && (
        <div className={`rounded-2xl border p-5 flex flex-wrap items-center justify-between gap-4 ${t.surface}`}>
          <div className="flex items-center gap-3.5">
            {myMentorProfile?.photo_url ? (
              <MentorPhotoAvatar photoUrl={myMentorProfile.photo_url} name={myMentorProfile.name} size="md" />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-slate-800 border border-white/10 flex items-center justify-center text-[#00D4FF] shrink-0">
                <Camera className="w-6 h-6" />
              </div>
            )}
            <div className="space-y-0.5">
              <span className={`text-[10px] font-mono font-extrabold uppercase ${t.accent}`}>Mentor Profile Photo</span>
              <h3 className="text-sm font-extrabold">
                {myMentorProfile ? `${myMentorProfile.name} (${myMentorProfile.college || 'Mentor'})` : 'Your Public Mentor Profile'}
              </h3>
              <p className={`text-[11px] ${t.muted}`}>
                {myMentorProfile
                  ? 'Upload or update your profile photo shown to students on the 1-on-1 Mentors page.'
                  : `No mentor card linked to ${currentEmail || 'your email'} yet. Ask Super Admin to create your mentor profile first.`}
              </p>
            </div>
          </div>

          {myMentorProfile && (
            <div className="flex items-center gap-2">
              <label className="px-3.5 py-2 rounded-xl bg-[#0088FF] hover:bg-[#0077e6] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer">
                <Camera className="w-3.5 h-3.5" /> {photoBusy ? 'Uploading...' : myMentorProfile.photo_url ? 'Change My Photo' : 'Upload My Photo'}
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleMyPhotoChange} className="hidden" />
              </label>
              {myMentorProfile.photo_url && (
                <button type="button" disabled={photoBusy} onClick={() => onUploadOwnPhoto?.('')} className="px-3 py-2 rounded-xl bg-rose-500/15 text-rose-500 text-xs font-bold cursor-pointer">Remove</button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Referral Codes & 35% Earnings */}
      <div className={`rounded-2xl p-5 space-y-3 border border-[#00D4FF]/30 ${t.surface}`}>
        <h3 className="text-sm font-extrabold">My Mentor Promo Links (15% Student Off • 35% Commission)</h3>
        {myCodes.length === 0 ? (
          <div className={`text-xs ${t.muted}`}>No promo codes assigned to your email yet.</div>
        ) : (
          <div className="grid md:grid-cols-2 gap-3">
            {myCodes.map((c) => {
              const link = `${origin}?ref=${encodeURIComponent(c.code)}`;
              return (
                <div key={c.code} className={`p-3.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${t.surfaceSoft}`}>
                  <div>
                    <div className={`font-mono font-extrabold ${t.accent}`}>{c.code} ({c.discount_percent}% OFF)</div>
                    <div className={`text-[10px] font-mono ${t.muted}`}>Commission: {c.commission_percent ?? 35}% • Uses: {c.total_uses ?? 0}</div>
                  </div>
                  <button
                    onClick={async () => {
                      const ok = await copyToClipboard(link);
                      notify(ok ? `Copied ${link}` : `Link: ${link}`, ok ? 'success' : 'info');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#0088FF] text-white text-[11px] font-extrabold cursor-pointer"
                  >
                    Copy Link
                  </button>
                </div>
              );
            })}
          </div>
        )}
        {myComms.length > 0 && (
          <div className="pt-2 space-y-1.5">
            <div className={`text-[10px] font-mono font-extrabold uppercase ${t.muted}`}>My 35% Commission Payouts</div>
            {myComms.slice(0, 5).map((cm) => (
              <div key={cm.id} className={`p-2.5 rounded-xl border flex items-center justify-between text-xs ${t.surfaceSoft}`}>
                <span className="font-mono">{cm.promo_code} • Sale ₹{cm.sale_amount}</span>
                <span className="font-mono font-extrabold text-emerald-500">+₹{cm.commission_amount} ({cm.status || 'pending'})</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 1-on-1 Bookings & Incoming Interested Students */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className={`rounded-2xl border p-4 space-y-2.5 ${t.surface}`}>
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-extrabold">Interested Students & Messages ({(interests || []).length})</h4>
            <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
          </div>
          {(interests || []).length === 0 ? (
            <div className={`text-[11px] ${t.muted}`}>No student interest messages yet.</div>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {(interests || []).map((lead) => (
                <div key={lead.id} className={`p-3 rounded-xl border text-[11px] space-y-1 ${lead.status === 'new' ? 'border-emerald-500/40 bg-emerald-500/10' : t.surfaceSoft}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold">{lead.student_name}</span>
                    {lead.status === 'new' ? (
                      <button onClick={() => onMarkInterestStatus?.(lead.id, 'contacted')} className="px-2 py-0.5 rounded bg-emerald-500 text-slate-950 text-[10px] font-extrabold cursor-pointer">Mark Contacted ✓</button>
                    ) : (
                      <span className="text-[10px] font-mono text-emerald-500 uppercase">{lead.status}</span>
                    )}
                  </div>
                  <div className={t.textStrong}>"{lead.message}"</div>
                  <div className={`text-[10px] font-mono ${t.muted}`}>{lead.student_email}{lead.student_phone ? ` • ${lead.student_phone}` : ''}</div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className={`rounded-2xl border p-4 space-y-2 ${t.surface}`}>
          <h4 className="text-xs font-extrabold">Student Check-Ins Snapshot ({(checkins || []).length})</h4>
          {(checkins || []).length === 0 ? (
            <div className={`text-[11px] ${t.muted}`}>No daily check-ins logged yet.</div>
          ) : (
            (checkins || []).slice(0, 5).map((c) => (
              <div key={c.id} className={`p-2.5 rounded-xl border text-[11px] flex items-center justify-between gap-2 ${t.surfaceSoft}`}>
                <span className="truncate font-bold">{c.note}</span>
                <span className="font-mono text-emerald-500 font-bold shrink-0">{c.hours}h • {c.qsDone} Qs</span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Daily Poll Publisher & Manager */}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className={`rounded-2xl border p-5 space-y-3 ${t.surface}`}>
          <h3 className="text-sm font-extrabold">Publish Daily NEET Poll</h3>
          <select value={sub} onChange={(e) => setSub(e.target.value)} className={`w-full px-3 py-2 rounded-xl text-xs border ${t.input}`}>
            <option>Biology</option><option>Chemistry</option><option>Physics</option>
          </select>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Poll Question" className={`w-full px-3 py-2 rounded-xl text-xs border ${t.input}`} />
          <div className="grid grid-cols-2 gap-2">
            {opts.map((o, i) => (
              <input key={i} value={o} onChange={(e) => setOpts((p) => p.map((x, idx) => (idx === i ? e.target.value : x)))} placeholder={`Option ${String.fromCharCode(65 + i)}`} className={`px-3 py-2 rounded-xl text-xs border ${t.input}`} />
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select value={ans} onChange={(e) => setAns(Number(e.target.value))} className={`px-3 py-2 rounded-xl text-xs border ${t.input}`}>
              <option value={0}>Correct: A</option><option value={1}>Correct: B</option><option value={2}>Correct: C</option><option value={3}>Correct: D</option>
            </select>
            <input value={exp} onChange={(e) => setExp(e.target.value)} placeholder="NCERT Explanation" className={`px-3 py-2 rounded-xl text-xs border ${t.input}`} />
          </div>
          <button
            onClick={async () => {
              if (!q.trim()) return notify('Enter poll question.', 'error');
              const ok = await onAddPoll({ subject: sub, chapter: 'Daily Sprint', q: q.trim(), opts, ans, exp });
              if (ok) { setQ(''); setOpts(['', '', '', '']); setExp(''); }
            }}
            className="w-full py-2.5 rounded-xl bg-[#0088FF] text-white text-xs font-extrabold cursor-pointer"
          >
            Publish Poll →
          </button>
        </div>

        <div className={`rounded-2xl border p-5 space-y-3 ${t.surface}`}>
          <h3 className="text-sm font-extrabold">Active Polls ({(polls || []).length})</h3>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {(polls || []).map((p) => (
              <div key={p.id} className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs ${t.surfaceSoft}`}>
                <div className="truncate font-bold">{p.q}</div>
                {canDeletePolls && (
                  confirmPollDelId === p.id ? (
                    <div className="flex gap-1 shrink-0">
                      <button onClick={() => { onDeletePoll(p.id); setConfirmPollDelId(null); }} className="px-2 py-1 rounded bg-rose-500 text-white text-[10px] font-extrabold cursor-pointer">Confirm</button>
                      <button onClick={() => setConfirmPollDelId(null)} className={`px-2 py-1 rounded text-[10px] cursor-pointer ${t.chipBtn}`}>No</button>
                    </div>
                  ) : (
                    <button onClick={() => setConfirmPollDelId(p.id)} className="px-2 py-1 rounded bg-rose-500/15 text-rose-500 text-[10px] font-extrabold shrink-0 cursor-pointer">Delete</button>
                  )
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Mentor / Moderator Broadcast Studio */}
      <BroadcastStudioPanel
        role={actualRole}
        isOwner={actualRole === 'super_admin'}
        canPinNotifs={canPinNotifs}
        announcements={announcements}
        onSendBroadcast={onSendBroadcast}
        onUpdateBroadcast={onUpdateBroadcast}
        onDeleteBroadcast={onDeleteBroadcast}
        onTogglePinBroadcast={onTogglePinBroadcast}
        t={t}
      />
    </div>
  );
}

function PromoStudioPanel({ coupons, commissions, onCreatePromo, onUpdatePromo, onTogglePromo, onDeletePromo, onMarkCommissionPaid, notify, t }) {
  const [code, setCode] = useState('');
  const [mentorEmail, setMentorEmail] = useState('');
  const [mentorName, setMentorName] = useState('');
  const [pct, setPct] = useState(15);
  const [commPct, setCommPct] = useState(35);
  const [days, setDays] = useState(30);
  const [editingCode, setEditingCode] = useState(null);
  const [editPromo, setEditPromo] = useState({ code: '', mentor_name: '', mentor_email: '', discount_percent: 15, commission_percent: 35, valid_days: 30 });

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://mentorbuddy.in';

  return (
    <div className="space-y-4">
      <div className="grid lg:grid-cols-12 gap-4">
        <div className={`lg:col-span-5 rounded-2xl border p-5 space-y-3 ${t.surface}`}>
          <h3 className="text-sm font-extrabold">Create Mentor Promo Code (15% Off / 35% Comm)</h3>
          <input value={mentorName} onChange={(e) => setMentorName(e.target.value)} placeholder="Mentor Name (e.g. Dr. Aarav)" className={`w-full px-3 py-2 rounded-xl text-xs border ${t.input}`} />
          <input type="email" value={mentorEmail} onChange={(e) => setMentorEmail(e.target.value)} placeholder="Mentor Email" className={`w-full px-3 py-2 rounded-xl text-xs border ${t.input}`} />
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="PROMO CODE (e.g. AARAV15)" className={`w-full px-3 py-2 rounded-xl text-xs font-mono uppercase border ${t.input}`} />
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className={`text-[10px] font-mono ${t.muted}`}>Student % Off</label>
              <input type="number" min={0} max={100} value={pct} onChange={(e) => setPct(Number(e.target.value))} className={`w-full mt-1 px-2.5 py-1.5 rounded-lg text-xs font-mono border ${t.input}`} />
            </div>
            <div>
              <label className={`text-[10px] font-mono ${t.muted}`}>Mentor % Comm</label>
              <input type="number" min={0} max={100} value={commPct} onChange={(e) => setCommPct(Number(e.target.value))} className={`w-full mt-1 px-2.5 py-1.5 rounded-lg text-xs font-mono border ${t.input}`} />
            </div>
            <div>
              <label className={`text-[10px] font-mono ${t.muted}`}>Valid Days</label>
              <input type="number" min={1} value={days} onChange={(e) => setDays(Number(e.target.value))} className={`w-full mt-1 px-2.5 py-1.5 rounded-lg text-xs font-mono border ${t.input}`} />
            </div>
          </div>
          <button
            onClick={async () => {
              const ok = await onCreatePromo({ code, mentor_name: mentorName, mentor_email: mentorEmail, discount_percent: pct, commission_percent: commPct, valid_days: days });
              if (ok) { setCode(''); setMentorName(''); setMentorEmail(''); }
            }}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 text-xs font-extrabold cursor-pointer"
          >
            Generate Mentor Promo & Link →
          </button>
        </div>

        <div className={`lg:col-span-7 rounded-2xl border p-5 space-y-3 ${t.surface}`}>
          <h3 className="text-sm font-extrabold">Active Promo Codes ({coupons.length})</h3>
          <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
            {coupons.map((c, idx) => {
              const active = c.is_active ?? c.active ?? true;
              const refLink = `${origin}?ref=${encodeURIComponent(c.code || '')}`;
              return (
                <div key={`${c.code || 'promo'}-${idx}`} className={`p-3.5 rounded-xl border space-y-2 text-xs ${t.surfaceSoft}`}>
                  {editingCode === c.code ? (
                    <div className="space-y-2">
                      <div className="grid sm:grid-cols-3 gap-2">
                        <input value={editPromo.code} onChange={(e) => setEditPromo((p) => ({ ...p, code: e.target.value.toUpperCase() }))} placeholder="CODE" className={`px-2.5 py-1.5 rounded-lg text-xs font-mono uppercase border ${t.input}`} />
                        <input value={editPromo.mentor_name} onChange={(e) => setEditPromo((p) => ({ ...p, mentor_name: e.target.value }))} placeholder="Mentor Name" className={`px-2.5 py-1.5 rounded-lg text-xs border ${t.input}`} />
                        <input value={editPromo.mentor_email} onChange={(e) => setEditPromo((p) => ({ ...p, mentor_email: e.target.value }))} placeholder="Mentor Email" className={`px-2.5 py-1.5 rounded-lg text-xs border ${t.input}`} />
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <input type="number" min={0} max={100} value={editPromo.discount_percent} onChange={(e) => setEditPromo((p) => ({ ...p, discount_percent: Number(e.target.value) }))} className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border ${t.input}`} />
                        <input type="number" min={0} max={100} value={editPromo.commission_percent} onChange={(e) => setEditPromo((p) => ({ ...p, commission_percent: Number(e.target.value) }))} className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border ${t.input}`} />
                        <input type="number" min={1} value={editPromo.valid_days} onChange={(e) => setEditPromo((p) => ({ ...p, valid_days: Number(e.target.value) }))} className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border ${t.input}`} />
                      </div>
                      <div className="flex gap-2">
                        <button onClick={async () => { const ok = await onUpdatePromo?.(c, editPromo); if (ok) setEditingCode(null); }} className="px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 text-[11px] font-extrabold cursor-pointer">Save Promo ✓</button>
                        <button onClick={() => setEditingCode(null)} className={`px-2.5 py-1 rounded-lg text-[11px] cursor-pointer ${t.chipBtn}`}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`font-mono text-sm font-extrabold ${t.accent}`}>{c.code}</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-500">{c.discount_percent}% OFF</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/20 text-amber-500">Mentor {c.commission_percent ?? 35}%</span>
                          <span className={`font-mono text-[10px] ${t.muted}`}>Uses: {c.total_uses ?? c.used ?? 0}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={async () => {
                              const ok = await copyToClipboard(refLink);
                              notify(ok ? `Copied link: ${refLink}` : `Link: ${refLink}`, ok ? 'success' : 'info');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#0088FF] text-white text-[10px] font-extrabold cursor-pointer"
                          >
                            Copy Link
                          </button>
                          <button onClick={() => { setEditingCode(c.code); setEditPromo({ code: c.code || '', mentor_name: c.mentor_name || '', mentor_email: c.mentor_email || '', discount_percent: c.discount_percent ?? 15, commission_percent: c.commission_percent ?? 35, valid_days: 30 }); }} className={`px-2 py-1 rounded-lg bg-[#0088FF]/20 text-[10px] font-extrabold cursor-pointer ${t.accent}`}>Edit</button>
                          <button onClick={() => onTogglePromo(c)} className={`px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${active ? 'bg-emerald-500/20 text-emerald-500' : 'bg-slate-500/20 text-slate-500'}`}>{active ? 'Active' : 'Paused'}</button>
                          <button onClick={() => onDeletePromo(c)} className="px-2 py-1 rounded-lg bg-rose-500/15 text-rose-500 text-[10px] font-bold cursor-pointer">Del</button>
                        </div>
                      </div>
                      <div className={`text-[11px] flex flex-wrap justify-between gap-1 ${t.muted}`}>
                        <span>Mentor: <strong className={t.textStrong}>{c.mentor_name || 'General'}</strong> {c.mentor_email ? `(${c.mentor_email})` : ''}</span>
                        <span className="font-mono truncate max-w-[240px]">{refLink}</span>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Mentor 35% Commission Payout Ledger */}
      <div className={`rounded-2xl border p-5 space-y-3 ${t.surface}`}>
        <h3 className="text-sm font-extrabold">Mentor Commission Payout Ledger ({(commissions || []).length})</h3>
        {(commissions || []).length === 0 ? (
          <div className={`text-xs ${t.muted}`}>Commission entries appear automatically when a student payment with a mentor promo code is approved.</div>
        ) : (
          <div className="space-y-2">
            {commissions.map((cm) => (
              <div key={cm.id} className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${t.surfaceSoft}`}>
                <div>
                  <div className="font-bold">{cm.mentor_email} • Code: <span className={`font-mono ${t.accent}`}>{cm.promo_code}</span></div>
                  <div className={`text-[10px] font-mono ${t.muted}`}>Sale: ₹{cm.sale_amount} → Mentor 35%: ₹{cm.commission_amount}</div>
                </div>
                {cm.status === 'paid' ? (
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-500 text-[10px] font-extrabold uppercase">Paid ✓</span>
                ) : (
                  <button onClick={() => onMarkCommissionPaid(cm.id)} className="px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 text-[11px] font-extrabold cursor-pointer">Mark Paid ✓</button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ProfilePanel({
  sessionUser, profile, actualRole, solvingStats, examHistory, studySecs,
  myPaymentsCount, onUpdateProfile, onOpenLogin, onLogout, onOpenPurchases, t,
}) {
  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setFullName(profile?.full_name || '');
    setPhone(profile?.phone || '');
  }, [profile]);

  if (!sessionUser) {
    return (
      <div className={`rounded-2xl border p-10 text-center space-y-3 max-w-lg mx-auto ${t.surface}`}>
        <User className={`w-10 h-10 mx-auto ${t.accent}`} />
        <h3 className="text-base font-extrabold">Sign In to View Your Profile</h3>
        <p className={`text-xs ${t.muted}`}>Manage your personal details, track your plan, and see all your unlocked courses.</p>
        <button onClick={onOpenLogin} className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 text-xs font-extrabold cursor-pointer">
          Sign In / Create Account →
        </button>
      </div>
    );
  }

  const initials = (profile?.full_name || sessionUser.email || 'S')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    await onUpdateProfile({ full_name: fullName, phone });
    setSaving(false);
  };

  return (
    <div className="grid lg:grid-cols-12 gap-5">
      {/* Left: Profile Card & Stats */}
      <div className={`lg:col-span-5 rounded-2xl border p-6 space-y-5 ${t.surface}`}>
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#0088FF] to-[#00D4FF] text-slate-950 font-black text-xl flex items-center justify-center shadow-lg shrink-0">
            {initials}
          </div>
          <div className="min-w-0 space-y-1">
            <h3 className="text-base font-black truncate">{profile?.full_name || 'Student'}</h3>
            <div className={`text-xs font-mono truncate ${t.muted}`}>{sessionUser.email}</div>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-extrabold uppercase bg-[#0088FF]/20 ${t.accent}`}>
                {actualRole}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-extrabold uppercase bg-emerald-500/20 text-emerald-500">
                Plan: {profile?.tier || 'free'}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-center">
          <div className={`p-3 rounded-xl border ${t.surfaceSoft}`}>
            <div className="text-lg font-black font-mono">{solvingStats.total}</div>
            <div className={`text-[10px] font-mono ${t.muted}`}>Qs Solved</div>
          </div>
          <div className={`p-3 rounded-xl border ${t.surfaceSoft}`}>
            <div className="text-lg font-black font-mono text-emerald-500">{solvingStats.accuracy}%</div>
            <div className={`text-[10px] font-mono ${t.muted}`}>Accuracy</div>
          </div>
          <div className={`p-3 rounded-xl border ${t.surfaceSoft}`}>
            <div className="text-lg font-black font-mono text-amber-500">{examHistory.length}</div>
            <div className={`text-[10px] font-mono ${t.muted}`}>Mocks Taken</div>
          </div>
          <div className={`p-3 rounded-xl border ${t.surfaceSoft}`}>
            <div className={`text-lg font-black font-mono ${t.accent}`}>
              {Math.floor(studySecs / 3600)}h {String(Math.floor((studySecs % 3600) / 60)).padStart(2, '0')}m
            </div>
            <div className={`text-[10px] font-mono ${t.muted}`}>Study Time</div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <button
            onClick={onOpenPurchases}
            className="flex-1 py-2.5 rounded-xl bg-[#0088FF]/15 hover:bg-[#0088FF]/25 text-[#00D4FF] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" /> My Purchases ({myPaymentsCount})
          </button>
          <button
            onClick={onLogout}
            className="flex-1 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Logout
          </button>
        </div>
      </div>

      {/* Right: Edit Profile Form */}
      <form onSubmit={handleSave} className={`lg:col-span-7 rounded-2xl border p-6 space-y-4 ${t.surface}`}>
        <div>
          <span className={`text-[10px] font-mono font-extrabold uppercase ${t.accent}`}>Account Settings</span>
          <h3 className="text-sm font-extrabold">Edit Profile Details</h3>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className={`text-[10px] font-mono ${t.muted}`}>Full Name</label>
            <input
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your Full Name"
              className={`w-full mt-1 px-3.5 py-2.5 rounded-xl border ${t.input}`}
            />
          </div>
          <div>
            <label className={`text-[10px] font-mono ${t.muted}`}>Email Address (Verified)</label>
            <input
              disabled
              value={sessionUser.email || ''}
              className={`w-full mt-1 px-3.5 py-2.5 rounded-xl font-mono border opacity-70 cursor-not-allowed ${t.input}`}
            />
          </div>
          <div>
            <label className={`text-[10px] font-mono ${t.muted}`}>WhatsApp / Phone Number (Optional)</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98XXXXXXXX"
              className={`w-full mt-1 px-3.5 py-2.5 rounded-xl font-mono border ${t.input}`}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            disabled={saving}
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 text-xs font-extrabold cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Profile Changes ✓'}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="px-4 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out of Account
          </button>
        </div>
      </form>
    </div>
  );
}

function MyPurchasesPanel({
  sessionUser, profile, isStaffMember, studentAccess, myPayments,
  onOpenLogin, onNavigate, onRefresh, t,
}) {
  if (!sessionUser) {
    return (
      <div className={`rounded-2xl border p-10 text-center space-y-3 max-w-lg mx-auto ${t.surface}`}>
        <ShoppingBag className={`w-10 h-10 mx-auto ${t.accent}`} />
        <h3 className="text-base font-extrabold">Sign In to View Your Purchases</h3>
        <p className={`text-xs ${t.muted}`}>All your unlocked test series, notes bundles, and UPI payment statuses appear here.</p>
        <button onClick={onOpenLogin} className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 text-xs font-extrabold cursor-pointer">
          Sign In →
        </button>
      </div>
    );
  }

  const tier = String(profile?.tier || 'free').toLowerCase();
  const unlockedItems = [];
  if (isStaffMember) {
    unlockedItems.push({ title: 'Staff All-Access Pass', desc: 'All CBT Tests, Pro Notes & Q-Bank unlocked automatically.', target: 'cbt' });
  } else {
    if (tier === 'mentorship_pro') unlockedItems.push({ title: '1-on-1 Mentorship Pro (All Access)', desc: 'Full CBT Test Series + All Notes + Q-Bank + Mentor Calls', target: 'cbt' });
    if (tier === 'test_series') unlockedItems.push({ title: 'NEET 2027 Precision CBT Test Series', desc: 'All Pro Grand Tests & Part Tests unlocked', target: 'cbt' });
    if (tier === 'notes_bundle') unlockedItems.push({ title: 'Complete NCERT & Pro Notes Bundle', desc: 'All High-Yield Notes & Formula Sheets unlocked', target: 'notes' });
    (studentAccess || []).forEach((a, idx) => {
      const iType = String(a?.item_type || '').toLowerCase();
      const target = iType === 'note' ? 'notes' : iType === 'qbank' ? 'qbank' : iType === 'mentorship_call' ? 'mentors' : 'cbt';
      unlockedItems.push({
        title: iType === 'all' ? 'All-Access Unlock' : iType === 'mentorship_call' ? `1-on-1 Mentor Call — ${a.item_key || 'Booked'}` : `${iType.toUpperCase()} — ${a.item_key || 'Unlocked'}`,
        desc: a.created_at ? `Unlocked on ${new Date(a.created_at).toLocaleDateString()}` : 'Active Lifetime Access',
        target,
        id: a.id || idx,
      });
    });
  }

  const statusBadge = (st) => {
    const s = String(st || '').toLowerCase();
    if (s === 'approved') return 'bg-emerald-500/20 text-emerald-500';
    if (s === 'rejected') return 'bg-rose-500/20 text-rose-500';
    return 'bg-amber-500/20 text-amber-500';
  };

  return (
    <div className="space-y-5">
      {/* Active Unlocked Items */}
      <div className={`rounded-2xl border p-5 space-y-4 ${t.surface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className={`text-[10px] font-mono font-extrabold uppercase ${t.accent}`}>Active Library</span>
            <h3 className="text-sm font-extrabold">Your Unlocked Courses & Bundles ({unlockedItems.length})</h3>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => onRefresh?.()} className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${t.chipBtn}`}>
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
            <button onClick={() => onNavigate('pricing')} className="px-3.5 py-1.5 rounded-xl bg-[#0088FF] text-white text-xs font-extrabold cursor-pointer">
              + Browse Bundles
            </button>
          </div>
        </div>

        {unlockedItems.length === 0 ? (
          <div className={`p-6 rounded-xl border text-center space-y-2.5 ${t.surfaceSoft}`}>
            <ShoppingBag className={`w-7 h-7 mx-auto ${t.muted}`} />
            <div className="text-xs font-bold">No paid courses unlocked yet.</div>
            <p className={`text-[11px] ${t.muted}`}>Unlock any Test Series or Notes Bundle from Pricing & Bundles and it will appear here instantly.</p>
            <button onClick={() => onNavigate('pricing')} className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#0088FF] to-[#00D4FF] text-slate-950 text-xs font-extrabold cursor-pointer">
              Explore Pricing & Bundles →
            </button>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-3">
            {unlockedItems.map((u, i) => (
              <div key={u.id || i} className={`p-4 rounded-xl border flex items-center justify-between gap-3 ${t.surfaceSoft}`}>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-emerald-500 text-[10px] font-mono font-extrabold uppercase">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Unlocked
                  </div>
                  <div className="text-xs font-extrabold truncate mt-0.5">{u.title}</div>
                  <div className={`text-[11px] ${t.muted}`}>{u.desc}</div>
                </div>
                <button
                  onClick={() => onNavigate(u.target)}
                  className="px-3.5 py-2 rounded-xl bg-[#0088FF] text-white text-[11px] font-extrabold shrink-0 cursor-pointer"
                >
                  Open →
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* UPI Payment / Order History */}
      <div className={`rounded-2xl border p-5 space-y-3 ${t.surface}`}>
        <div className="flex items-center justify-between">
          <div>
            <span className="text-[10px] font-mono font-extrabold uppercase text-amber-500">Order & UPI History</span>
            <h3 className="text-sm font-extrabold">Your Payment Requests ({(myPayments || []).length})</h3>
          </div>
          <Clock className={`w-4 h-4 ${t.muted}`} />
        </div>

        {(myPayments || []).length === 0 ? (
          <div className={`text-xs py-4 text-center ${t.muted}`}>No UPI orders placed yet.</div>
        ) : (
          <div className="space-y-2.5">
            {myPayments.map((p) => {
              const iType = String(p.item_type || '').toLowerCase();
              const target = iType === 'note' ? 'notes' : iType === 'qbank' ? 'qbank' : iType === 'mentorship_call' ? 'mentors' : 'cbt';
              return (
                <div key={p.id} className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${t.surfaceSoft}`}>
                  <div className="space-y-0.5">
                    <div className="font-extrabold">{p.item_title || p.item_key} — ₹{p.amount}</div>
                    <div className={`text-[11px] font-mono ${t.muted}`}>
                      UTR: <strong className={t.accent}>{p.utr_number}</strong>
                      {p.promo_code ? ` • Promo: ${p.promo_code}` : ''}
                      {p.created_at ? ` • ${new Date(p.created_at).toLocaleDateString()}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-extrabold uppercase ${statusBadge(p.status)}`}>
                      {p.status === 'approved' ? 'Approved ✓' : p.status === 'rejected' ? 'Rejected' : 'Pending Verification'}
                    </span>
                    {p.status === 'approved' && (
                      <button
                        onClick={() => onNavigate(target)}
                        className="px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 text-[10px] font-extrabold cursor-pointer"
                      >
                        Open →
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default MentorBuddyApp;