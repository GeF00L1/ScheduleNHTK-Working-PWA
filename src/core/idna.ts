/**
 * Преобразование интернационализированных доменных имён (IDN, например `.рф`)
 * в ASCII-представление Punycode (RFC 3492 / RFC 5890).
 * Точный порт `lib/core/network/idna.dart`.
 */

const BASE = 36;
const TMIN = 1;
const TMAX = 26;
const SKEW = 38;
const DAMP = 700;
const INITIAL_BIAS = 72;
const INITIAL_N = 0x80;

function adapt(delta: number, numPoints: number, firstTime: boolean): number {
  let d = firstTime ? Math.trunc(delta / DAMP) : delta >> 1;
  d += Math.trunc(d / numPoints);
  let k = 0;
  while (d > Math.trunc(((BASE - TMIN) * TMAX) / 2)) {
    d = Math.trunc(d / (BASE - TMIN));
    k += BASE;
  }
  return k + Math.trunc(((BASE - TMIN + 1) * d) / (d + SKEW));
}

function encodeDigit(d: number): number {
  return d + 22 + (d < 26 ? 75 : 0);
}

function punycodeEncode(label: string): string {
  const cps = Array.from(label, (ch) => ch.codePointAt(0) ?? 0);
  const output: number[] = [];
  for (const c of cps) {
    if (c < 0x80) output.push(c);
  }

  const b = output.length;
  let h = b;
  if (b > 0) {
    output.push(0x2d); // '-'
  }

  let n = INITIAL_N;
  let delta = 0;
  let bias = INITIAL_BIAS;

  while (h < cps.length) {
    let m = 0x10ffff + 1;
    for (const c of cps) {
      if (c >= n && c < m) m = c;
    }

    delta += (m - n) * (h + 1);
    n = m;

    for (const c of cps) {
      if (c < n) {
        delta++;
      } else if (c === n) {
        let q = delta;
        let k = BASE;
        while (true) {
          const t = k <= bias ? TMIN : k >= bias + TMAX ? TMAX : k - bias;
          if (q < t) break;
          output.push(encodeDigit(t + ((q - t) % (BASE - t))));
          q = Math.trunc((q - t) / (BASE - t));
          k += BASE;
        }
        output.push(encodeDigit(q));
        bias = adapt(delta, h + 1, h === b);
        delta = 0;
        h++;
      }
    }
    delta++;
    n++;
  }

  return String.fromCharCode(...output);
}

/** Конвертирует доменное имя (включая percent-encoded) в ASCII Punycode. */
export function domainToAscii(rawHost: string): string {
  if (!rawHost || rawHost.includes(':')) return rawHost;

  let host = rawHost;
  if (host.includes('%')) {
    try {
      host = decodeURIComponent(host);
    } catch {
      // Оставляем исходную строку, если последовательность некорректна.
    }
  }

  host = host
    .trim()
    .toLowerCase()
    .replace(/\u3002|\uFF0E|\uFF61/g, '.');

  const labels = host.split('.');
  let changed = host !== rawHost;
  const encoded: string[] = [];

  for (const label of labels) {
    if (!label || label.startsWith('xn--')) {
      encoded.push(label);
      continue;
    }
    let isAscii = true;
    for (let i = 0; i < label.length; i++) {
      if (label.charCodeAt(i) >= 0x80) {
        isAscii = false;
        break;
      }
    }
    if (isAscii) {
      encoded.push(label);
    } else {
      changed = true;
      encoded.push(`xn--${punycodeEncode(label)}`);
    }
  }

  return changed ? encoded.join('.') : host;
}

/** Нормализует строковый URL (заменяет кириллический IDN-хост на Punycode). */
export function normalizeUrlString(rawUrl: string): string {
  if (!rawUrl) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    const asciiHost = domainToAscii(parsed.hostname);
    if (asciiHost && asciiHost !== parsed.hostname) {
      parsed.hostname = asciiHost;
    }
    return parsed.toString();
  } catch {
    const match = rawUrl.match(/^(https?:\/\/)([^/?#]+)(.*)$/i);
    if (!match) return rawUrl;
    const [, scheme, authority, rest] = match;
    return `${scheme}${domainToAscii(authority)}${rest}`;
  }
}
