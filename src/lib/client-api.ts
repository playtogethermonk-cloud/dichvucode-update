export type JsonRecord = Record<string, unknown>;

export type ApiResult<T = unknown> = JsonRecord & {
  ok?: boolean;
  error?: string;
  msg?: string;
  message?: string;
  url?: string;
  id?: number | string;
  data?: T;
};

export class ClientApiError extends Error {
  constructor(
    message: string,
    public readonly status = 0,
    public readonly payload: JsonRecord = {},
  ) {
    super(message);
    this.name = 'ClientApiError';
  }
}

const mutationCooldownUntil = new Map<string, number>();
const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function mutationCooldownKey(input: RequestInfo | URL, init?: RequestInit): string {
  const method = String(init?.method || (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')).toUpperCase();
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  try {
    const url = new URL(raw, typeof window !== 'undefined' ? window.location.origin : 'http://localhost');
    return `${method}:${url.pathname}`;
  } catch {
    return `${method}:${raw.split('?')[0]}`;
  }
}

function isAdminMutation(input: RequestInfo | URL, init?: RequestInit): boolean {
  const key = mutationCooldownKey(input, init);
  return /^(?:POST|PUT|PATCH|DELETE):\/(?:api\/admin(?:\/|$)|model\/admin(?:\/|$)|cpanel(?:\/|$)|adminPanel(?:\/|$))/.test(key);
}

function isReadOnlyMutation(input: RequestInfo | URL, init?: RequestInit): boolean {
  const key = mutationCooldownKey(input, init);
  if (/\/quote$/.test(key)) return true;
  const body = typeof init?.body === 'string' ? init.body.toLowerCase() : '';
  return body.includes('"action":"quote-upgrade"') || body.includes('"action":"quote-renew"');
}

function mutationMethod(input: RequestInfo | URL, init?: RequestInit): boolean {
  const method = String(init?.method || (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')).toUpperCase();
  return MUTATION_METHODS.has(method);
}

function assertClientMutationCooldown(input: RequestInfo | URL, init?: RequestInit): void {
  if (!mutationMethod(input, init) || isReadOnlyMutation(input, init) || isAdminMutation(input, init)) return;
  const key = mutationCooldownKey(input, init);
  const until = mutationCooldownUntil.get(key) || 0;
  const remaining = until - Date.now();
  if (remaining > 0) {
    const seconds = Math.max(1, Math.ceil(remaining / 1000));
    throw new ClientApiError(`Bạn thao tác quá nhanh. Vui lòng thử lại sau ${seconds} giây.`, 429, {
      code: 'CLIENT_API_COOLDOWN',
      retry_after: seconds,
    });
  }
}

function armClientMutationCooldown(response: Response, input: RequestInfo | URL, init?: RequestInit): void {
  if (!mutationMethod(input, init) || isReadOnlyMutation(input, init) || isAdminMutation(input, init)) return;
  const seconds = Number(response.headers.get('x-api-cooldown-seconds') || 0);
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  mutationCooldownUntil.set(mutationCooldownKey(input, init), Date.now() + Math.min(600, Math.trunc(seconds)) * 1000);
}

const messageKeys = [
  'message',
  'msg',
  'error_message',
  'errorMessage',
  'error_description',
  'errorDescription',
  'title',
  'description',
  'detail',
  'reason',
  'statusmsg',
  'status_message',
  'errors',
  'messages',
  'error',
] as const;

const nestedMessageKeys = [
  'data',
  'metadata',
  'result',
  'response',
  'body',
] as const;

function cleanMessage(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, 800);
}

function extractMessage(
  value: unknown,
  seen: Set<object>,
  depth: number,
): string {
  if (depth > 5 || value == null) return '';

  if (typeof value === 'string') {
    const text = cleanMessage(value);
    if (!text || /^(?:0|1|true|false|success|error|failed?)$/i.test(text)) return '';

    if (/^[\[{]/.test(text)) {
      try {
        const parsed = JSON.parse(text) as unknown;
        const nested = extractMessage(parsed, seen, depth + 1);
        if (nested) return nested;
      } catch {}
    }
    return text;
  }

  if (Array.isArray(value)) {
    const messages = value
      .map((item) => extractMessage(item, seen, depth + 1))
      .filter(Boolean);
    return [...new Set(messages)].slice(0, 3).join('; ');
  }

  if (typeof value !== 'object') return '';
  if (seen.has(value)) return '';
  seen.add(value);

  const object = value as JsonRecord;
  const entries = new Map(
    Object.entries(object).map(([key, item]) => [key.toLowerCase(), item]),
  );

  for (const key of messageKeys) {
    const direct = object[key] ?? entries.get(key.toLowerCase());
    const message = extractMessage(direct, seen, depth + 1);
    if (message) return message;
  }

  for (const key of nestedMessageKeys) {
    const nested = object[key] ?? entries.get(key.toLowerCase());
    const message = extractMessage(nested, seen, depth + 1);
    if (message) return message;
  }

  return '';
}

/** Lấy thông báo thực tế từ các kiểu response API phổ biến, kể cả khi bị lồng trong data/metadata. */
export function apiMessage(payload: unknown, fallback = 'Đã xảy ra lỗi'): string {
  return extractMessage(payload, new Set<object>(), 0) || fallback;
}

function responseFallback(response: Response, fallback: string): string {
  return response.status
    ? `${fallback} (HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''})`
    : fallback;
}

function htmlMessage(body: string, response: Response, fallback: string): string {
  const title = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
    || body.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]
    || '';
  const text = cleanMessage(title.replace(/<[^>]+>/g, ''));
  return text
    ? `${text} (HTTP ${response.status || 0})`
    : responseFallback(response, fallback);
}

export async function readJsonResponse<T extends JsonRecord = JsonRecord>(
  response: Response,
  fallbackMessage = 'Máy chủ phản hồi không hợp lệ',
): Promise<T> {
  const body = await response.text();
  let parsed: unknown = {};
  let payload: JsonRecord = {};

  if (body.trim()) {
    try {
      parsed = JSON.parse(body) as unknown;
      payload = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? parsed as JsonRecord
        : { data: parsed };
    } catch {
      const looksLikeHtml = /^\s*<!doctype|^\s*<html/i.test(body);
      const rawMessage = cleanMessage(body);
      const message = looksLikeHtml
        ? response.status === 401 || response.status === 403
          ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
          : htmlMessage(body, response, 'Máy chủ trả về trang lỗi HTML thay vì dữ liệu JSON')
        : rawMessage
          ? response.status && !response.ok
            ? `${rawMessage} (HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''})`
            : rawMessage
          : responseFallback(response, fallbackMessage);
      throw new ClientApiError(message, response.status);
    }
  }

  const failedPayload = payload.ok === false
    || ['error', 'failed', 'failure'].includes(String(payload.status || '').toLowerCase());

  if (!response.ok || failedPayload) {
    const message = apiMessage(parsed, '');
    throw new ClientApiError(
      message || responseFallback(response, fallbackMessage),
      response.status,
      payload,
    );
  }

  return payload as T;
}

export async function fetchJson<T extends JsonRecord = JsonRecord>(
  input: RequestInfo | URL,
  init?: RequestInit,
  fallbackMessage?: string,
): Promise<T> {
  assertClientMutationCooldown(input, init);
  const response = await fetch(input, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
    headers: {
      accept: 'application/json',
      'x-requested-with': 'XMLHttpRequest',
      ...init?.headers,
    },
  });
  armClientMutationCooldown(response, input, init);
  return readJsonResponse<T>(response, fallbackMessage);
}
