import { InputError } from './validate.mjs';

export const PERSONAL_SECTIONS = Object.freeze(['schedule', 'focus', 'sports', 'places', 'home', 'money', 'meals', 'nutrition', 'fitness']);
export const PERSONAL_VISIBILITIES = Object.freeze(['private', 'household']);
export const PERSONAL_STATUSES = Object.freeze(['open', 'in_progress', 'done', 'dismissed', 'archived']);
export const PERSONAL_PRIORITIES = Object.freeze(['high', 'normal', 'low']);
export function isDismissedStatus(status) {
  return status === 'dismissed' || status === 'archived';
}
export const STAPLE_STATUSES = Object.freeze(['stocked', 'low', 'need', 'in_cart']);
export const STAPLE_STORES = Object.freeze([
  'Whole Foods',
  'Wild Fork',
  "Trader Joe's",
  'Costco',
  'Target',
  'Local Grocery',
  'Other',
]);
export const STAPLE_CATEGORIES = Object.freeze([
  'Produce',
  'Dairy & Eggs',
  'Meat & Protein',
  'Kids & Snacks',
  'Pantry',
  'Household',
  'Pets',
]);

export const PERSONAL_SKILL_PACKS = Object.freeze([
  {
    key: 'staffmor.customer45.personal-assistant-and-planner',
    name: 'Personal Assistant & Planner',
    tagline: 'Turn scattered commitments into a practical plan',
    section: 'focus',
  },
  {
    key: 'staffmor.customer45.family-organizer',
    name: 'Family Organizer',
    tagline: 'Coordinate family schedules, routines and handoffs',
    section: 'schedule',
  },
  {
    key: 'staffmor.customer45.cooking-and-nutrition-partner',
    name: 'Cooking & Nutrition',
    tagline: 'Match meals and staples to your pantry and week',
    section: 'groceries',
  },
  {
    key: 'staffmor.customer45.shopping-and-deal-scout',
    name: 'Shopping & Deal Scout',
    tagline: 'Compare products, total cost and return windows',
    section: 'groceries',
  },
  {
    key: 'staffmor.customer45.fitness-and-sports-coach',
    name: 'Fitness & Sports Coach',
    tagline: 'Plan youth sports, workouts and adaptable routines',
    section: 'sports',
  },
  {
    key: 'staffmor.customer45.travel-and-local-planner',
    name: 'Travel & Local Planner',
    tagline: 'Plan getaways, date nights and local outings',
    section: 'places',
  },
  {
    key: 'staffmor.customer45.home-and-garden-partner',
    name: 'Home & Garden Partner',
    tagline: 'Break repairs, quotes and upkeep into clear steps',
    section: 'home',
  },
  {
    key: 'staffmor.customer45.personal-finance',
    name: 'Personal Finance',
    tagline: 'Track shared splits, renewals and household milestones',
    section: 'money',
  },
]);

export const MONEY_RECOVERY_PLAYBOOKS = Object.freeze([
  {
    id: 'unclaimed-property',
    title: 'Unclaimed property (state & multi-state)',
    detail: 'Search free official state comptroller and NAUPA records under current and past addresses',
    url: 'https://missingmoney.com/',
    prompt: 'Help me search for unclaimed property I might be owed. Check my messages, notes, and any synced email for existing claim verification notices, ask which states I have lived or worked in, and walk me through the official free claim steps.',
  },
  {
    id: 'stalled-payouts',
    title: 'Stalled payouts, invoices & settlements',
    detail: 'Check for unpaid affiliate or freelance payouts, open settlements, deposits, and Venmo/Zelle splits',
    url: '',
    prompt: 'Sweep my messages, notes, and any synced email for stalled payouts, unpaid invoices, open legal/class settlements, security deposits, or reimbursements I may still be owed. Report only verbatim-verified leads with dates.',
  },
  {
    id: 'travel-credits',
    title: 'Unused travel credits & vouchers',
    detail: 'Catch expiring airline flight credits, rail vouchers, hotel points, or unposted travel refunds',
    url: '',
    prompt: 'Check my messages, notes, and any synced email for unused airline flight credits, rail or hotel vouchers, or pending travel refunds before they expire. Include exact dates and booking references.',
  },
  {
    id: 'returns-rebates',
    title: 'Class actions, rebates & pending returns',
    detail: 'Surface open settlement claims, unposted retail refunds, and closing return windows',
    url: '',
    prompt: 'Check my messages, notes, and any synced email for open class action claims, retail returns or refunds that never posted back, and unclaimed rebates.',
  },
  {
    id: 'subscription-audit',
    title: 'Recurring charges & forgotten subscriptions',
    detail: 'Spot trials, auto-renewing memberships, or duplicate bills quietly charging each month',
    url: '',
    prompt: 'Audit my messages, notes, and any synced email for recurring subscriptions, auto-renewing memberships, or billing errors I may want to cancel or dispute.',
  },
]);

const SECTION_SET = new Set(PERSONAL_SECTIONS);
const VISIBILITY_SET = new Set(PERSONAL_VISIBILITIES);
const STATUS_SET = new Set(PERSONAL_STATUSES);
const PRIORITY_SET = new Set(PERSONAL_PRIORITIES);
const STAPLE_STATUS_SET = new Set(STAPLE_STATUSES);
const DAY_MS = 24 * 60 * 60 * 1000;

function trimText(value, field, { max = 240, required = false, multiline = false } = {}) {
  if (value == null || value === '') {
    if (required) throw new InputError(`${field} is required.`);
    return '';
  }
  if (typeof value !== 'string') throw new InputError(`${field} must be text.`);
  let out = value.replace(/\r\n?/g, '\n');
  out = multiline ? out.trim() : out.replace(/\s+/g, ' ').trim();
  if (required && !out) throw new InputError(`${field} is required.`);
  if (out.length > max) throw new InputError(`${field} must be ${max} characters or fewer.`);
  return out;
}

export function safeHttpUrl(raw, field = 'Link') {
  if (raw == null || raw === '') return '';
  if (typeof raw !== 'string') throw new InputError(`${field} must be text.`);
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > 1000) throw new InputError(`${field} is too long.`);
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new InputError(`${field} must be a valid http or https address.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new InputError(`${field} must start with http:// or https://.`);
  }
  return parsed.toString();
}

export function cleanPhone(raw) {
  if (raw == null || raw === '') return '';
  if (typeof raw !== 'string') throw new InputError('Phone number must be text.');
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > 40 || !/^[0-9+().\-\s]{7,40}$/.test(trimmed)) {
    throw new InputError('Phone number looks invalid.');
  }
  return trimmed;
}

export function telHrefFor(phone) {
  if (!phone) return null;
  const digits = String(phone).replace(/[^0-9+]/g, '');
  return digits.length >= 7 ? 'tel:' + digits : null;
}

export function normalizeCalendarSpec(raw) {
  if (raw == null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new InputError('Calendar details must be an object.');
  }
  const title = trimText(raw.title, 'Calendar title', { max: 180 });
  const start = trimText(raw.start, 'Calendar start', { max: 40 });
  const end = trimText(raw.end, 'Calendar end', { max: 40 });
  const location = trimText(raw.location, 'Calendar location', { max: 200 });
  const details = trimText(raw.details, 'Calendar details', { max: 800, multiline: true });
  const allDay = Boolean(raw.allDay);
  if (!start) return null;
  if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(start)) {
    throw new InputError('Calendar start must be YYYY-MM-DD or an ISO date-time.');
  }
  if (end && !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(end)) {
    throw new InputError('Calendar end must be YYYY-MM-DD or an ISO date-time.');
  }
  return { title, start, end, allDay: allDay || start.length === 10, location, details };
}

function formatGcalStamp(iso, allDay) {
  if (!iso) return '';
  if (allDay || iso.length === 10) return iso.slice(0, 10).replace(/-/g, '');
  if (/(?:Z|[+-]\d{2}:?\d{2})$/.test(iso)) {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return '';
    return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  }
  const cleaned = iso.replace(/[-:]/g, '');
  return cleaned.length === 13 ? cleaned + '00' : cleaned.slice(0, 15);
}

function nextIsoDay(ymd) {
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return dt.toISOString().slice(0, 10);
}

export function buildGoogleCalendarUrl(cal, fallbackTitle = '', fallbackDetail = '') {
  if (!cal || !cal.start) return null;
  const allDay = Boolean(cal.allDay || cal.start.length === 10);
  const startFmt = formatGcalStamp(cal.start, allDay);
  if (!startFmt) return null;
  let endIso = cal.end;
  if (!endIso) {
    if (allDay) {
      endIso = nextIsoDay(cal.start);
    } else if (/(?:Z|[+-]\d{2}:?\d{2})$/.test(cal.start)) {
      const ms = Date.parse(cal.start);
      endIso = Number.isFinite(ms) ? new Date(ms + 60 * 60 * 1000).toISOString() : cal.start;
    } else {
      const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(cal.start);
      if (m) {
        const nextHour = Number(m[2]) + 1;
        const endDay = nextHour >= 24 ? nextIsoDay(m[1]) : m[1];
        const hh = String(nextHour % 24).padStart(2, '0');
        endIso = `${endDay}T${hh}:${m[3]}:00`;
      } else {
        endIso = cal.start;
      }
    }
  }
  const endFmt = formatGcalStamp(endIso, allDay) || startFmt;
  const params = new URLSearchParams();
  params.set('action', 'TEMPLATE');
  params.set('text', cal.title || fallbackTitle || 'Personal event');
  params.set('dates', `${startFmt}/${endFmt}`);
  if (cal.location) params.set('location', cal.location);
  const desc = cal.details || fallbackDetail || '';
  if (desc) params.set('details', desc.slice(0, 600));
  return 'https://calendar.google.com/calendar/render?' + params.toString();
}

export function buildWholeFoodsUrl(name, productUrl = '', asin = '') {
  if (productUrl) return productUrl;
  const cleanAsin = typeof asin === 'string' ? asin.trim().toUpperCase() : '';
  if (/^[A-Z0-9]{10}$/.test(cleanAsin)) {
    return `https://www.amazon.com/dp/${cleanAsin}?almBrandId=VUZHIFdob2xlIEZvb2Rz`;
  }
  const q = String(name || '').trim();
  if (!q) return 'https://www.amazon.com/alm/storefront?almBrandId=VUZHIFdob2xlIEZvb2Rz';
  return `https://www.amazon.com/s?k=${encodeURIComponent(q)}&i=wholefoods`;
}

export function normalizeItemInput(raw, { partial = false, forceVisibility = null, actor = 'owner' } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new InputError('Item payload must be a JSON object.');
  }
  const out = {};
  if (!partial || 'section' in raw) {
    const section = String(raw.section || 'focus').trim().toLowerCase();
    if (!SECTION_SET.has(section)) {
      throw new InputError(`Section must be one of: ${PERSONAL_SECTIONS.join(', ')}.`);
    }
    out.section = section;
  }
  if (forceVisibility) {
    out.visibility = forceVisibility;
  } else if (!partial || 'visibility' in raw) {
    const vis = String(raw.visibility || 'private').trim().toLowerCase();
    if (!VISIBILITY_SET.has(vis)) {
      throw new InputError('Visibility must be private or household.');
    }
    out.visibility = vis;
  }
  if (!partial || 'title' in raw) {
    out.title = trimText(raw.title, 'Title', { max: 180, required: true });
  }
  if (!partial || 'detail' in raw) {
    out.detail = trimText(raw.detail, 'Detail', { max: 1200, multiline: true });
  }
  if (!partial || 'status' in raw) {
    const st = String(raw.status || 'open').trim().toLowerCase();
    if (!STATUS_SET.has(st)) {
      throw new InputError(`Status must be one of: ${PERSONAL_STATUSES.join(', ')}.`);
    }
    out.status = st;
  }
  if (!partial || 'priority' in raw) {
    const pr = String(raw.priority || 'normal').trim().toLowerCase();
    if (!PRIORITY_SET.has(pr)) {
      throw new InputError(`Priority must be one of: ${PERSONAL_PRIORITIES.join(', ')}.`);
    }
    out.priority = pr;
  }
  if (!partial || 'dueAt' in raw) {
    const due = trimText(raw.dueAt, 'Due date', { max: 40 });
    if (due && !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(due)) {
      throw new InputError('Due date must be YYYY-MM-DD or an ISO date-time.');
    }
    out.dueAt = due || null;
  }
  if (!partial || 'dueLabel' in raw) {
    out.dueLabel = trimText(raw.dueLabel, 'Due label', { max: 60 });
  }
  if (!partial || 'phone' in raw) {
    out.phone = cleanPhone(raw.phone);
  }
  if (!partial || 'url' in raw) {
    out.url = safeHttpUrl(raw.url, 'Item URL');
  }
  if (!partial || 'calendar' in raw) {
    out.calendar = normalizeCalendarSpec(raw.calendar);
  }
  if (!partial || 'tags' in raw) {
    const list = Array.isArray(raw.tags) ? raw.tags : [];
    out.tags = list
      .map((t) => trimText(String(t || ''), 'Tag', { max: 32 }))
      .filter(Boolean)
      .slice(0, 8);
  }
  if (!partial || 'meta' in raw) {
    out.meta = raw.meta && typeof raw.meta === 'object' && !Array.isArray(raw.meta) ? raw.meta : {};
  }
  out.updatedBy = actor;
  return out;
}

export function normalizeNutritionInput(raw, { actor = 'owner', updatedAt = null } = {}) {
  if (raw == null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new InputError('Nutrition targets must be a JSON object.');
  }
  const parseOptInt = (val, label, min, max) => {
    if (val == null || val === '') return null;
    const n = Math.round(Number(val));
    if (!Number.isFinite(n) || n < min || n > max) {
      throw new InputError(`${label} must be between ${min} and ${max}.`);
    }
    return n;
  };
  const calories = parseOptInt(raw.calories, 'Daily calories', 500, 10000);
  const proteinG = parseOptInt(raw.proteinG, 'Protein (g)', 0, 600);
  const carbsG = parseOptInt(raw.carbsG, 'Carbs (g)', 0, 1200);
  const fatG = parseOptInt(raw.fatG, 'Fat (g)', 0, 400);
  const focus = trimText(raw.focus, 'Nutrition focus', { max: 240 });
  const seatName = trimText(raw.seatName, 'Seat name', { max: 48 });
  if (calories == null && proteinG == null && carbsG == null && fatG == null && !focus) {
    return null;
  }
  return {
    calories,
    proteinG,
    carbsG,
    fatG,
    focus,
    updatedBy: actor === 'agent' ? 'agent' : 'owner',
    ...(seatName ? { seatName } : {}),
    updatedAt: updatedAt || new Date().toISOString(),
  };
}

export function normalizeStapleInput(raw, { partial = false, actor = 'owner' } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new InputError('Grocery item payload must be a JSON object.');
  }
  const out = {};
  if (!partial || 'name' in raw) {
    out.name = trimText(raw.name, 'Item name', { max: 120, required: true });
  }
  if (!partial || 'store' in raw) {
    out.store = trimText(raw.store || 'Whole Foods', 'Store', { max: 48 }) || 'Whole Foods';
  }
  if (!partial || 'category' in raw) {
    out.category = trimText(raw.category || 'Pantry', 'Category', { max: 48 }) || 'Pantry';
  }
  if (!partial || 'qty' in raw) {
    out.qty = trimText(raw.qty, 'Quantity', { max: 40 });
  }
  if (!partial || 'cadenceDays' in raw) {
    if (raw.cadenceDays == null || raw.cadenceDays === '') {
      out.cadenceDays = null;
    } else {
      const n = Number(raw.cadenceDays);
      if (!Number.isInteger(n) || n < 1 || n > 365) {
        throw new InputError('contributor days must be a whole number between 1 and 365.');
      }
      out.cadenceDays = n;
    }
  }
  if (!partial || 'lastBoughtAt' in raw) {
    const lb = trimText(raw.lastBoughtAt, 'Last bought date', { max: 40 });
    if (lb && !Number.isFinite(Date.parse(lb))) {
      throw new InputError('Last bought date must be a valid date.');
    }
    out.lastBoughtAt = lb || null;
  }
  if (!partial || 'status' in raw) {
    const st = String(raw.status || 'need').trim().toLowerCase();
    if (!STAPLE_STATUS_SET.has(st)) {
      throw new InputError(`Staple status must be one of: ${STAPLE_STATUSES.join(', ')}.`);
    }
    out.status = st;
  }
  if (!partial || 'productUrl' in raw) {
    out.productUrl = safeHttpUrl(raw.productUrl, 'Product URL');
  }
  if (!partial || 'asin' in raw) {
    const a = trimText(raw.asin, 'ASIN', { max: 16 }).toUpperCase();
    if (a && !/^[A-Z0-9]{10}$/.test(a)) {
      throw new InputError('Amazon ASIN must be 10 letters/digits.');
    }
    out.asin = a;
  }
  if (!partial || 'note' in raw) {
    out.note = trimText(raw.note, 'Note', { max: 200 });
  }
  out.updatedBy = actor;
  return out;
}

export function computeStapleView(row, nowMs = Date.now()) {
  const cadenceDays = Number.isInteger(row.cadenceDays) ? row.cadenceDays : null;
  const boughtMs = row.lastBoughtAt ? Date.parse(row.lastBoughtAt) : NaN;
  const daysSinceBought = Number.isFinite(boughtMs)
    ? Math.max(0, Math.floor((nowMs - boughtMs) / DAY_MS))
    : null;
  const daysUntilLow =
    cadenceDays != null && daysSinceBought != null ? cadenceDays - daysSinceBought : null;
  const predictedLow = Boolean(
    row.status === 'stocked' && cadenceDays != null && daysUntilLow != null && daysUntilLow <= 1,
  );
  const bucket =
    row.status === 'need' || row.status === 'in_cart'
      ? 'need'
      : row.status === 'low' || predictedLow
        ? 'low'
        : 'stocked';

  const boughtPhrase =
    daysSinceBought == null
      ? ''
      : daysSinceBought === 0
        ? 'Bought today'
        : daysSinceBought === 1
          ? 'Bought yesterday'
          : `Bought ${daysSinceBought}d ago`;

  let cadenceHint = '';
  if (daysSinceBought != null && cadenceDays != null) {
    if (daysUntilLow <= 0) cadenceHint = `${boughtPhrase} · usually every ${cadenceDays}d`;
    else if (daysUntilLow === 1) cadenceHint = `Low tomorrow · ${boughtPhrase.toLowerCase()}`;
    else cadenceHint = `${daysUntilLow}d left · ${boughtPhrase.toLowerCase()}`;
  } else if (cadenceDays != null) {
    cadenceHint = `Every ${cadenceDays}d`;
  } else if (boughtPhrase) {
    cadenceHint = boughtPhrase;
  }

  return {
    id: row.id,
    name: row.name,
    store: row.store || 'Whole Foods',
    category: row.category || 'Pantry',
    qty: row.qty || '',
    cadenceDays,
    lastBoughtAt: row.lastBoughtAt || null,
    status: row.status,
    bucket,
    predictedLow,
    daysSinceBought,
    daysUntilLow,
    cadenceHint,
    productUrl: row.productUrl || '',
    asin: row.asin || '',
    wholeFoodsUrl: buildWholeFoodsUrl(row.name, row.productUrl, row.asin),
    note: row.note || '',
    updatedBy: row.updatedBy || 'owner',
    updatedAt: row.updatedAt,
  };
}

export function enrichItemView(row) {
  const calendar = row.calendar && row.calendar.start ? row.calendar : null;
  return {
    id: row.id,
    section: row.section,
    visibility: row.visibility,
    title: row.title,
    detail: row.detail || '',
    status: row.status,
    priority: row.priority || 'normal',
    dueAt: row.dueAt || null,
    dueLabel: row.dueLabel || '',
    phone: row.phone || '',
    telHref: telHrefFor(row.phone),
    url: row.url || '',
    calendar,
    calendarUrl: buildGoogleCalendarUrl(calendar, row.title, row.detail),
    calendarAddedAt: typeof row.meta?.calendarAddedAt === 'string' && row.meta.calendarAddedAt ? row.meta.calendarAddedAt : null,
    tags: Array.isArray(row.tags) ? row.tags : [],
    meta: row.meta && typeof row.meta === 'object' ? row.meta : {},
    updatedBy: row.updatedBy || 'owner',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function buildCartSummary(stapleViews) {
  const needed = stapleViews.filter((s) => s.bucket === 'need');
  const predictedLow = stapleViews.filter((s) => s.bucket === 'low');
  const byStore = new Map();
  for (const s of needed) {
    const key = s.store || 'Whole Foods';
    if (!byStore.has(key)) byStore.set(key, []);
    byStore.get(key).push(s);
  }
  const stores = [...byStore.entries()]
    .sort((a, b) => (a[0] === 'Whole Foods' ? -1 : b[0] === 'Whole Foods' ? 1 : a[0].localeCompare(b[0])))
    .map(([store, list]) => ({
      store,
      count: list.length,
      items: list.map((x) => ({
        id: x.id,
        name: x.name,
        qty: x.qty,
        url: x.wholeFoodsUrl,
        asin: x.asin,
      })),
    }));
  const wholeFoodsItems = byStore.get('Whole Foods') || [];
  const checklistText = stores
    .map(
      (g) =>
        `${g.store} (${g.count}):\n` +
        g.items.map((x) => `- ${x.name}${x.qty ? ' (' + x.qty + ')' : ''}`).join('\n'),
    )
    .join('\n\n');

  return {
    needCount: needed.length,
    lowCount: predictedLow.length,
    wholeFoodsCount: wholeFoodsItems.length,
    nonWholeFoodsCount: Math.max(0, needed.length - wholeFoodsItems.length),
    wholeFoodsOrderUrl: 'https://www.amazon.com/alm/storefront?almBrandId=VUZHIFdob2xlIEZvb2Rz',
    wholeFoodsStorefrontUrl: 'https://www.amazon.com/alm/storefront?almBrandId=VUZHIFdob2xlIEZvb2Rz',
    wholeFoodsCartUrl: 'https://www.amazon.com/cart/localmarket?almBrandId=VUZHIFdob2xlIEZvb2Rz',
    wholeFoodsQueue: wholeFoodsItems.map((x) => ({
      id: x.id,
      name: x.name,
      qty: x.qty || '1',
      asin: x.asin || null,
      url: x.wholeFoodsUrl,
    })),
    stores,
    checklistText,
  };
}

const ITEM_PRIORITY_RANK = { high: 0, normal: 1, low: 2 };
const ITEM_STATUS_RANK = { in_progress: 0, open: 1, done: 2, dismissed: 3, archived: 4 };

function sortHubItems(list) {
  return [...list].sort((a, b) => {
    const sd = (ITEM_STATUS_RANK[a.status] ?? 9) - (ITEM_STATUS_RANK[b.status] ?? 9);
    if (sd !== 0) return sd;
    if (a.section === 'schedule' && b.section === 'schedule') {
      const ad = a.dueAt || '9999-99-99';
      const bd = b.dueAt || '9999-99-99';
      if (ad !== bd) return ad.localeCompare(bd);
    }
    const pd = (ITEM_PRIORITY_RANK[a.priority] ?? 9) - (ITEM_PRIORITY_RANK[b.priority] ?? 9);
    if (pd !== 0) return pd;
    const ad = a.dueAt || '9999-99-99';
    const bd = b.dueAt || '9999-99-99';
    if (ad !== bd) return ad.localeCompare(bd);
    return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
  });
}

const BUCKET_RANK = { need: 0, low: 1, stocked: 2 };

function sortStaples(list) {
  return [...list].sort((a, b) => {
    const bd = (BUCKET_RANK[a.bucket] ?? 9) - (BUCKET_RANK[b.bucket] ?? 9);
    if (bd !== 0) return bd;
    if (a.store !== b.store) {
      if (a.store === 'Whole Foods') return -1;
      if (b.store === 'Whole Foods') return 1;
      return a.store.localeCompare(b.store);
    }
    return a.name.localeCompare(b.name);
  });
}

export function projectOwnerHub({ settings, items, staples, share, fitness = null, proposals = [], nowMs = Date.now() }) {
  const enrichedItems = sortHubItems(items.map(enrichItemView));
  const enrichedStaples = sortStaples(staples.map((s) => computeStapleView(s, nowMs)));
  const cartSummary = buildCartSummary(enrichedStaples);
  const activeItems = enrichedItems.filter((i) => i.status !== 'done' && !isDismissedStatus(i.status));
  const doneItems = enrichedItems.filter((i) => i.status === 'done');
  const dismissedItems = enrichedItems.filter((i) => isDismissedStatus(i.status));
  const pendingProposals = Array.isArray(proposals) ? proposals : [];
  const sources = { owner: 0, agent: 0, partner: 0, ics: 0 };
  for (const i of enrichedItems) {
    if (i.meta?.source === 'ics') sources.ics += 1;
    else if (i.updatedBy === 'agent') sources.agent += 1;
    else if (i.updatedBy === 'partner') sources.partner += 1;
    else sources.owner += 1;
  }

  return {
    householdName: settings?.householdName || 'Household',
    updatedAt: settings?.updatedAt || new Date(nowMs).toISOString(),
    summary: {
      openCount: activeItems.length,
      doneCount: doneItems.length,
      dismissedCount: dismissedItems.length,
      pendingProposals: pendingProposals.length,
      scheduleCount: activeItems.filter((i) => i.section === 'schedule').length,
      focusCount: activeItems.filter((i) => i.section === 'focus').length,
      sportsCount: activeItems.filter((i) => i.section === 'sports').length,
      placesCount: activeItems.filter((i) => i.section === 'places').length,
      homeCount: activeItems.filter((i) => i.section === 'home').length,
      moneyCount: activeItems.filter((i) => i.section === 'money').length,
      mealsCount: activeItems.filter((i) => i.section === 'meals').length,
      nutritionCount: activeItems.filter((i) => i.section === 'nutrition').length,
      fitnessCount: activeItems.filter((i) => i.section === 'fitness').length,
      privateCount: enrichedItems.filter((i) => i.visibility === 'private' && !isDismissedStatus(i.status)).length,
      householdCount: enrichedItems.filter((i) => i.visibility === 'household' && !isDismissedStatus(i.status)).length,
      needGroceries: cartSummary.needCount,
      lowGroceries: cartSummary.lowCount,
    },
    diagnostics: {
      totalItems: enrichedItems.length,
      openItems: activeItems.length,
      doneItems: doneItems.length,
      dismissedItems: dismissedItems.length,
      calendarItems: activeItems.filter((i) => Boolean(i.calendarUrl)).length,
      calendarAddedCount: activeItems.filter((i) => Boolean(i.calendarAddedAt)).length,
      totalStaples: enrichedStaples.length,
      needStaples: cartSummary.needCount,
      lowStaples: cartSummary.lowCount,
      stockedStaples: enrichedStaples.filter((s) => s.bucket === 'stocked').length,
      sources,
      lastUpdatedAt: settings?.updatedAt || new Date(nowMs).toISOString(),
    },
    items: enrichedItems,
    staples: enrichedStaples,
    proposals: pendingProposals,
    cartSummary,
    fridgeAudit: settings?.fridgeAudit || null,
    nutrition: settings?.nutrition || null,
    fitness: fitness || null,
    share: share
      ? {
          active: true,
          id: share.id,
          label: share.label || 'Partner link',
          token: share.tokenPlain || null,
          path: share.tokenPlain ? '/h/' + share.tokenPlain : null,
          createdAt: share.createdAt,
        }
      : { active: false, id: null, label: null, token: null, path: null, createdAt: null },
    recommendedSkills: PERSONAL_SKILL_PACKS,
    moneyPlaybooks: MONEY_RECOVERY_PLAYBOOKS,
  };
}

export function projectHouseholdView(ownerSnapshot) {
  const householdItems = (ownerSnapshot.items || [])
    .filter((i) => i.visibility === 'household' && i.section !== 'money' && i.section !== 'nutrition' && i.section !== 'fitness' && !isDismissedStatus(i.status))
    .map((i) => ({
      id: i.id,
      section: i.section,
      title: i.title,
      detail: i.detail,
      status: i.status,
      priority: i.priority,
      dueAt: i.dueAt,
      dueLabel: i.dueLabel,
      phone: i.phone,
      telHref: i.telHref,
      url: i.url,
      calendarUrl: i.calendarUrl,
      calendarAddedAt: i.calendarAddedAt || null,
      tags: i.tags,
      updatedBy: i.updatedBy,
      updatedAt: i.updatedAt,
    }));
  const active = householdItems.filter((i) => i.status !== 'done');
  const staples = ownerSnapshot.staples || [];
  const cartSummary = ownerSnapshot.cartSummary || buildCartSummary(staples);

  return {
    householdName: ownerSnapshot.householdName || 'Household',
    updatedAt: ownerSnapshot.updatedAt,
    summary: {
      openCount: active.length,
      scheduleCount: active.filter((i) => i.section === 'schedule').length,
      sportsCount: active.filter((i) => i.section === 'sports').length,
      placesCount: active.filter((i) => i.section === 'places').length,
      mealsCount: active.filter((i) => i.section === 'meals').length,
      needGroceries: cartSummary.needCount,
      lowGroceries: cartSummary.lowCount,
    },
    items: householdItems,
    staples,
    cartSummary,
    fridgeAudit: ownerSnapshot.fridgeAudit || null,
  };
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDueLabelFromIso(iso, allDay = false) {
  if (!iso || typeof iso !== 'string') return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(iso.trim());
  if (!m) return '';
  const mon = SHORT_MONTHS[Number(m[2]) - 1] || m[2];
  const day = Number(m[3]);
  const datePart = `${mon} ${day}`;
  if (allDay || !m[4]) return datePart;
  const hh = Number(m[4]);
  const mm = m[5];
  const ampm = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${datePart} · ${h12}:${mm} ${ampm}`;
}

function icsStampToIso(stamp) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(String(stamp || '').trim());
  if (!m) return { iso: null, allDay: false, ms: NaN };
  if (!m[4]) {
    return {
      iso: `${m[1]}-${m[2]}-${m[3]}`,
      allDay: true,
      ms: Date.UTC(+m[1], +m[2] - 1, +m[3]),
    };
  }
  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${m[7] === 'Z' ? 'Z' : ''}`;
  const ms =
    m[7] === 'Z'
      ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])
      : new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
  return { iso, allDay: false, ms };
}

export function parseIcsEvents(icsText, { nowMs = Date.now(), windowDays = 14 } = {}) {
  if (typeof icsText !== 'string' || !icsText.includes('BEGIN:VEVENT')) return [];
  const unfolded = icsText.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);
  const events = [];
  let cur = null;
  let inAlarm = false;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') {
      cur = {};
      inAlarm = false;
    } else if (line === 'END:VEVENT') {
      if (cur && cur.start && cur.summary && cur.status !== 'CANCELLED') events.push(cur);
      cur = null;
      inAlarm = false;
    } else if (cur && line === 'BEGIN:VALARM') {
      inAlarm = true;
    } else if (cur && line === 'END:VALARM') {
      inAlarm = false;
    } else if (cur && !inAlarm) {
      const colon = line.indexOf(':');
      if (colon <= 0) continue;
      const head = line.slice(0, colon);
      const key = head.split(';')[0].toUpperCase();
      const val = line
        .slice(colon + 1)
        .replace(/\\n/gi, ' ')
        .replace(/\\,/g, ',')
        .replace(/\\;/g, ';')
        .replace(/\\\\/g, '\\')
        .trim();
      if (key === 'SUMMARY') cur.summary = val;
      else if (key === 'DESCRIPTION') cur.description = val;
      else if (key === 'LOCATION') cur.location = val;
      else if (key === 'STATUS') cur.status = val.toUpperCase();
      else if (key === 'DTSTART') {
        cur.start = val;
        if (/;VALUE=DATE(?:;|$)/i.test(head)) cur.valueDate = true;
      } else if (key === 'DTEND') cur.end = val;
      else if (key === 'UID') cur.uid = val;
    }
  }
  const floorMs = nowMs - DAY_MS;
  const ceilMs = nowMs + windowDays * DAY_MS;
  return events
    .map((ev) => {
      const st = icsStampToIso(ev.start);
      const en = ev.end ? icsStampToIso(ev.end) : { iso: '', allDay: st.allDay, ms: NaN };
      const allDay = Boolean(ev.valueDate || st.allDay);
      return {
        ...ev,
        startMs: st.ms,
        isoStart: st.iso,
        isoEnd: en.iso || '',
        allDay,
        dueLabel: formatDueLabelFromIso(st.iso, allDay),
      };
    })
    .filter((ev) => Number.isFinite(ev.startMs) && ev.startMs >= floorMs && ev.startMs <= ceilMs)
    .sort((a, b) => a.startMs - b.startMs);
}

export function icsEventToHubItem(ev, { visibility = 'household', source = 'ics', verifiedAt = null } = {}) {
  const detailParts = [];
  if (ev.location) detailParts.push(ev.location);
  if (ev.description) detailParts.push(ev.description);
  const detail = detailParts.join(' · ').slice(0, 1200);
  const uid = ev.uid ? String(ev.uid).trim().slice(0, 160) : '';
  return {
    section: 'schedule',
    visibility,
    title: String(ev.summary || 'Calendar event').slice(0, 180),
    detail,
    status: 'open',
    priority: 'normal',
    dueAt: ev.isoStart || null,
    dueLabel: ev.dueLabel || '',
    calendar: ev.isoStart
      ? {
          title: String(ev.summary || 'Calendar event').slice(0, 180),
          start: ev.isoStart,
          end: ev.isoEnd || '',
          allDay: Boolean(ev.allDay),
          location: String(ev.location || '').slice(0, 200),
          details: String(ev.description || '').slice(0, 800),
        }
      : null,
    meta: {
      source,
      ...(uid ? { icsUid: uid } : {}),
      ...(verifiedAt ? { verifiedAt, calendarAddedAt: verifiedAt } : {}),
    },
  };
}

export function proposalCounts(payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  return {
    items: Array.isArray(p.items) ? p.items.length : 0,
    staples: Array.isArray(p.staples) ? p.staples.length : 0,
    workouts: Array.isArray(p.workouts) ? p.workouts.length : 0,
    metrics: Array.isArray(p.metrics) ? p.metrics.length : 0,
    hasNutrition: Boolean(p.nutrition && typeof p.nutrition === 'object' && !Array.isArray(p.nutrition)),
  };
}

export function normalizeProposalInput(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new InputError('Proposal payload must be a JSON object.');
  }
  const title = trimText(raw.title, 'Proposal title', { max: 180, required: true });
  const summary = trimText(raw.summary, 'Proposal summary', { max: 800, multiline: true });
  const channelId = trimText(raw.channelId, 'Channel ID', { max: 80 }) || null;
  const messageId = trimText(raw.messageId, 'Message ID', { max: 80 }) || null;
  const rawPayload = raw.payload !== undefined ? raw.payload : raw;
  if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
    throw new InputError('Proposal payload must be a JSON object.');
  }
  const cleanArray = (val, label, max) => {
    if (val === undefined || val === null) return [];
    if (!Array.isArray(val)) throw new InputError(`Proposal ${label} must be an array.`);
    if (val.length > max) throw new InputError(`Proposal ${label} is limited to ${max} entries.`);
    const out = [];
    for (const entry of val) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        throw new InputError(`Each proposal ${label} entry must be a JSON object.`);
      }
      out.push(entry);
    }
    return out;
  };
  const items = cleanArray(rawPayload.items, 'items', 100);
  const staples = cleanArray(rawPayload.staples, 'staples', 100);
  const workouts = cleanArray(rawPayload.workouts, 'workouts', 100);
  const metrics = cleanArray(rawPayload.metrics, 'metrics', 90);
  let nutrition;
  if (rawPayload.nutrition !== undefined && rawPayload.nutrition !== null) {
    nutrition = normalizeNutritionInput(rawPayload.nutrition, { actor: 'agent' });
  }
  let householdName;
  if (rawPayload.householdName !== undefined && rawPayload.householdName !== null && rawPayload.householdName !== '') {
    const hn = String(rawPayload.householdName).replace(/\s+/g, ' ').trim();
    if (!hn || hn.length > 60) throw new InputError('Household name must be 1 to 60 characters.');
    householdName = hn;
  }
  const source = trimText(rawPayload.source, 'Proposal source', { max: 48 });

  const payload = {};
  if (items.length) payload.items = items;
  if (staples.length) payload.staples = staples;
  if (workouts.length) payload.workouts = workouts;
  if (metrics.length) payload.metrics = metrics;
  if (nutrition) payload.nutrition = nutrition;
  if (householdName) payload.householdName = householdName;
  if (source) payload.source = source;

  const counts = proposalCounts(payload);
  if (
    counts.items === 0 &&
    counts.staples === 0 &&
    counts.workouts === 0 &&
    counts.metrics === 0 &&
    !counts.hasNutrition &&
    !householdName
  ) {
    throw new InputError(
      'Proposal must contain at least one actionable change (items, staples, workouts, metrics, nutrition, or householdName).',
    );
  }
  return { title, summary, channelId, messageId, payload, counts };
}

const RECEIPT_NOISE_PREFIX_RE =
  /^(?:sub-?total|grand\s+total|order\s+total|total(?:\s+(?:before|after)\s+tax|\s+charged|\s+due|\s+savings)?|estimated\s+tax|sales\s+tax|tax(?:\s+&\s+fees)?|delivery\s+fee|service\s+fee|bag\s+fee|bottle\s+deposit|crv\b|driver\s+tip|tip\b|gratuity|discount|savings|prime\s+savings|promo(?:\s+code)?|coupon|gift\s+card|rewards?|balance\s+due|amount\s+charged|payment(?:\s+method)?|paid\s+with|visa\b|mastercard\b|amex\b|american\s+express|discover\b|apple\s+pay|debit\b|credit\b|change\s+due|cash\b|order\s*(?:#|no\.?|number|id|date|placed|summary|confirmed|confirmation|details)|invoice\s*#|receipt\s*#|confirmation\s*#|transaction\s*#|tracking\s*#|delivered(?:\s+on|\s+today|\s+yesterday|\s+to)?|delivery\s+(?:window|address|instructions|date|time|fee)|arriving|ship(?:ping|ped)?\s+to|billing\s+address|sold\s+by|fulfilled\s+by|items?\s+(?:ordered|in\s+your\s+order|summary|subtotal)|thank\s+you\s+for\s+(?:shopping|your\s+order)|(?:whole\s+foods(?:\s+market)?|amazon\s+fresh|trader\s+joe'?s|costco(?:\s+wholesale)?|wild\s+fork|instacart)(?:\s+(?:order|receipt|delivery|summary|confirmation|invoice|store)\b.*)?$|view\s+order|track\s+order|buy\s+it\s+again|leave\s+feedback|replace\s+item|out\s+of\s+stock|refunded|unavailable)\b/i;
const RECEIPT_ORDER_LINE_RE = /\b(?:order|invoice|receipt|confirmation)\s*(?:#|no\.?|number|id)\s*[A-Z0-9-]{4,}/i;
const RECEIPT_PURE_PRICE_RE = /^[-+]?\s*\$?\s*\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:USD|ea|each|\/(?:lb|oz|ct|ea)|[FTN]))?$/i;
const RECEIPT_PURE_DATE_RE =
  /^(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:,?\s+\d{2,4})?|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2})(?:[\s,·-]+\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?)?$/i;
const RECEIPT_ORDER_NUM_RE = /^(?:#\s*[A-Z0-9-]{4,}|\d{3}-\d{7}-\d{7})$/i;
const RECEIPT_STANDALONE_QTY_RE = /^(?:qty|quantity)\s*[:#-]?\s*(\d+(?:\.\d+)?)\s*$/i;
const RECEIPT_STOP_WORDS = new Set([
  'organic',
  'fresh',
  'natural',
  'foods',
  'market',
  '365',
  'brand',
  'grade',
  'large',
  'medium',
  'small',
  'extra',
  'pack',
  'bag',
  'box',
  'bottle',
  'can',
  'jar',
  'carton',
  'ct',
  'oz',
  'lb',
  'lbs',
  'fl',
  'ml',
  'kg',
  'g',
  'count',
  'by',
  'the',
  'of',
  'and',
  'with',
  'in',
]);

export function parseGroceryReceiptText(rawText, { defaultStore = 'Whole Foods' } = {}) {
  void defaultStore;
  if (typeof rawText !== 'string' || !rawText.trim()) return [];
  const bounded = rawText.slice(0, 200000);
  const lines = bounded.split(/\r?\n/);
  const out = [];
  const seen = new Set();

  for (const raw of lines) {
    const rawLine = raw.replace(/\t+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!rawLine) continue;
    if (/^[-=_*•·\s|]+$/.test(rawLine)) continue;

    const standaloneQty = RECEIPT_STANDALONE_QTY_RE.exec(rawLine);
    if (standaloneQty) {
      if (out.length && !out[out.length - 1].qty) {
        out[out.length - 1].qty = standaloneQty[1];
      }
      continue;
    }

    if (RECEIPT_PURE_PRICE_RE.test(rawLine)) continue;
    if (RECEIPT_PURE_DATE_RE.test(rawLine)) continue;
    if (RECEIPT_ORDER_NUM_RE.test(rawLine)) continue;
    if (RECEIPT_ORDER_LINE_RE.test(rawLine)) continue;
    if (RECEIPT_NOISE_PREFIX_RE.test(rawLine)) continue;

    let work = rawLine.replace(/^[-*•·▪︎☐☑✓✔]+\s*/, '').trim();
    if (!work || RECEIPT_NOISE_PREFIX_RE.test(work)) continue;

    let qty = '';

    const leadQty =
      /^(?:qty|quantity)\s*[:#-]?\s*(\d+(?:\.\d+)?)\s+/i.exec(work) ||
      /^(\d+(?:\.\d+)?)\s*[x×]\s+/i.exec(work) ||
      /^[(\[]\s*(\d+(?:\.\d+)?)\s*[)\]]\s+/.exec(work);
    if (leadQty) {
      qty = leadQty[1];
      work = work.slice(leadQty[0].length).trim();
    }

    work = work.replace(/\b(\d+(?:\.\d+)?\s*(?:lb|lbs|oz|fl\s*oz|ct|count|pk|pack))\s*@\s*\$?\d[\d,]*(?:\.\d{1,2})?(?:\s*\/\s*[a-z]+)?/gi, (_, w) => {
      if (!qty) qty = w.replace(/\s+/g, ' ').trim();
      return ' ';
    });
    work = work.replace(/(?:\b\d+\s*)?@\s*(?:\d+\s*\/\s*)?\$\s*\d[\d,]*(?:\.\d{1,2})?(?:\s*\/\s*[a-z]+)?/gi, ' ');

    work = work.replace(/[-+]?\s*\$\s*\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:ea|each|\/\s*[a-z]+|[FTN](?=\s|$)))?/gi, ' ');

    const trailQty =
      /(?:[\s,·-]+)(?:qty|quantity)\s*[:#-]?\s*(\d+(?:\.\d+)?)\s*$/i.exec(work) ||
      /(?:[\s,·-]+)[x×]\s*(\d+(?:\.\d+)?)\s*$/i.exec(work) ||
      /\s*\(\s*(\d+(?:\.\d+)?)\s*\)\s*$/.exec(work);
    if (trailQty) {
      if (!qty) qty = trailQty[1];
      work = work.slice(0, trailQty.index).trim();
    }

    work = work
      .replace(/(?:\s+\d+\.\d{2}(?:\s*[FTN])?)+$/i, '')
      .replace(/^[\s\-–—:,·|]+|[\s\-–—:,·|]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!work || work.length < 2 || !/[a-zA-Z]/.test(work)) continue;
    if (RECEIPT_NOISE_PREFIX_RE.test(work) || RECEIPT_PURE_DATE_RE.test(work) || RECEIPT_ORDER_NUM_RE.test(work)) continue;

    const name = work.slice(0, 120);
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name, qty: String(qty || '').slice(0, 40), rawLine: rawLine.slice(0, 240) });
    if (out.length >= 80) break;
  }

  return out;
}

function singularizeGroceryToken(tok) {
  if (tok.length <= 3) return tok;
  if (tok.endsWith('ies') && tok.length >= 5) return tok.slice(0, -3) + 'y';
  if (tok.endsWith('oes') && tok.length >= 5) return tok.slice(0, -2);
  if (tok.endsWith('es') && /(?:ch|sh|x|z|s)es$/.test(tok)) return tok.slice(0, -2);
  if (tok.endsWith('s') && !tok.endsWith('ss') && !tok.endsWith('us') && tok.length >= 4) return tok.slice(0, -1);
  return tok;
}

export function normalizeGroceryTokens(text) {
  const cleaned = String(text || '')
    .toLowerCase()
    .replace(/\b(?:365\s+by\s+)?whole\s+foods(?:\s+market)?\b/g, ' ')
    .replace(/\bamazon\s+fresh\b/g, ' ')
    .replace(/\btrader\s+joe'?s\b/g, ' ')
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return { normalized: '', core: [], all: [] };
  const all = cleaned
    .split(' ')
    .filter((w) => w.length >= 2 && !/^\d+$/.test(w))
    .map(singularizeGroceryToken);
  const core = [...new Set(all.filter((w) => !RECEIPT_STOP_WORDS.has(w)))];
  return { normalized: cleaned, core: core.length ? core : [...new Set(all)], all: [...new Set(all)] };
}

export function scoreGroceryMatch(receiptName, stapleName) {
  const r = normalizeGroceryTokens(receiptName);
  const s = normalizeGroceryTokens(stapleName);
  if (!r.normalized || !s.normalized) return 0;
  if (r.normalized === s.normalized) return 1.0;
  if (r.core.length && s.core.length && r.core.join(' ') === s.core.join(' ')) return 0.98;
  if (!r.core.length || !s.core.length) return 0;

  const rSet = new Set(r.core);
  const sSet = new Set(s.core);
  let inter = 0;
  for (const tok of sSet) {
    if (rSet.has(tok)) inter += 1;
  }
  if (inter === 0) return 0;

  if (inter === sSet.size) {
    return 0.85 + 0.1 * (inter / Math.max(rSet.size, sSet.size));
  }
  if (inter === rSet.size && (rSet.size >= 2 || sSet.size === 1)) {
    return 0.8 + 0.1 * (inter / Math.max(rSet.size, sSet.size));
  }
  const minOverlap = inter / Math.min(rSet.size, sSet.size);
  const maxOverlap = inter / Math.max(rSet.size, sSet.size);
  if (inter >= 2 && (minOverlap >= 0.7 || maxOverlap >= 0.6)) {
    return 0.65 + 0.2 * maxOverlap;
  }
  return 0;
}
