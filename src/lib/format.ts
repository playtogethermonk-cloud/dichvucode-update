export function displayTimeZone(fallback = 'Asia/Ho_Chi_Minh'): string {
  if (typeof document !== 'undefined') {
    const configured = document.documentElement.getAttribute('data-site-timezone')?.trim();
    if (configured) {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: configured }).format(new Date());
        return configured;
      } catch {}
    }
  }
  return fallback;
}

export function money(value: unknown, suffix = ' VNĐ'): string {
  const number = Number(value || 0);
  return `${Number.isFinite(number) ? Math.round(number).toLocaleString('vi-VN') : '0'}${suffix}`;
}

export function signedMoney(value: unknown, suffix = ' VNĐ'): string {
  const numeric = Number(value || 0);
  const amount = Number.isFinite(numeric) ? Math.round(numeric) : 0;
  const sign = amount > 0 ? '+' : '-';
  return `${sign}${Math.abs(amount).toLocaleString('vi-VN')}${suffix}`;
}

export function dateTime(value: unknown): string {
  if (value == null || value === '') return '—';
  const number = Number(value);
  const date = Number.isFinite(number) && number > 1000000000
    ? new Date(number < 10000000000 ? number * 1000 : number)
    : new Date(String(value));
  return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: displayTimeZone() }).format(date);
}

export function dateOnly(value: unknown): string {
  if (value == null || value === '') return '—';
  const number = Number(value);
  const date = Number.isFinite(number) && number > 1000000000
    ? new Date(number < 10000000000 ? number * 1000 : number)
    : new Date(String(value));
  return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeZone: displayTimeZone() }).format(date);
}

export function isoDate(value: unknown): string | undefined {
  if (value == null || value === '') return undefined;
  const number = Number(value);
  const date = Number.isFinite(number) && number > 1000000000
    ? new Date(number < 10000000000 ? number * 1000 : number)
    : new Date(String(value));
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function jsonObject<T extends Record<string, any> = Record<string, any>>(value: unknown, fallback = {} as T): T {
  if (value && typeof value === 'object') return value as T;
  if (typeof value !== 'string' || value.trim() === '') return fallback;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed as T : fallback;
  } catch {
    return fallback;
  }
}

export function htmlToText(value: unknown): string {
  const source = String(value ?? '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|iframe|object|embed|svg|math)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<(?:br|hr)\s*\/?\s*>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|tr|blockquote)\s*>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '• ')
    .replace(/<[^>]*>/g, ' ');

  const decoded = source
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, value) => {
      const point = Number(value);
      try { return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : ''; }
      catch { return ''; }
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, value) => {
      const point = Number.parseInt(value, 16);
      try { return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : ''; }
      catch { return ''; }
    });

  return decoded
    .replace(/[\t\f\v ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function plainText(value: unknown): string {
  return htmlToText(value).replace(/\s+/g, ' ').trim();
}

export function slug(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export function randomString(length = 16, alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#%'): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = crypto.getRandomValues(new Uint8Array(length));
    return Array.from(bytes, b => alphabet[b % alphabet.length]).join('');
  }
  let res = '';
  for (let i = 0; i < length; i++) {
    res += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return res;
}

export function strongPassword(length = 20): string {
  const size = Math.max(12, Math.min(64, Math.trunc(length)));
  const groups = [
    'ABCDEFGHJKLMNPQRSTUVWXYZ',
    'abcdefghijkmnopqrstuvwxyz',
    '23456789',
    '@#%!?_-+=',
  ];
  const all = groups.join('');
  const chars = groups.map((group) => randomString(1, group));
  chars.push(...randomString(size - chars.length, all));
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = crypto.getRandomValues(new Uint8Array(chars.length));
    for (let index = chars.length - 1; index > 0; index -= 1) {
      const swap = bytes[index] % (index + 1);
      [chars[index], chars[swap]] = [chars[swap], chars[index]];
    }
  }
  return chars.join('');
}
