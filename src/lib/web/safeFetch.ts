import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";
import zlib from "node:zlib";
import type { Readable } from "node:stream";

// Fetches a page from a URL a user typed in (their website). Because the
// server makes the request, a crafted URL could otherwise reach internal
// services (cloud metadata at 169.254.169.254, localhost admin ports, the
// private network). Every hostname is resolved and checked before connecting,
// and the connection uses the checked address (custom `lookup`), so a DNS
// answer can't change between the check and the connect. Redirects are
// followed manually and each hop is checked again.

export class UnsafeUrlError extends Error {}

const MAX_REDIRECTS = 5;
const DEFAULT_TIMEOUT_MS = 12_000;
const DEFAULT_MAX_BYTES = 3 * 1024 * 1024;
const USER_AGENT = "Mozilla/5.0 (compatible; DeployraSiteScanner/1.0; +https://deployra.in)";

export function isPublicIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
    if (a === 169 && b === 254) return false; // link-local, cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && (b === 168 || b === 0)) return false;
    if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
    if (a >= 224) return false; // multicast + reserved
    return true;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::" || lower === "::1") return false;
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPublicIp(mapped[1]);
    if (lower.startsWith("::ffff:")) return false; // hex-form IPv4-mapped
    if (/^f[cd]/.test(lower)) return false; // unique local
    if (/^fe[89ab]/.test(lower)) return false; // link-local
    if (lower.startsWith("ff")) return false; // multicast
    if (lower.startsWith("64:ff9b") || lower.startsWith("2001:db8") || lower.startsWith("2002:")) return false;
    return true;
  }
  return false;
}

/** Accepts "example.com", "www.example.com/path" or a full URL; returns a checked http(s) URL. */
export function normalizeWebsiteUrl(input: string): URL {
  let raw = input.trim();
  if (!raw) throw new UnsafeUrlError("Enter your website address");
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError("That doesn't look like a website address");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new UnsafeUrlError("Only http and https websites can be connected");
  if (url.username || url.password) throw new UnsafeUrlError("Remove the username/password from the address");
  if (url.port && url.port !== "80" && url.port !== "443") throw new UnsafeUrlError("Only standard web ports (80/443) are allowed");

  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (net.isIP(host)) {
    if (!isPublicIp(host)) throw new UnsafeUrlError("That address isn't a public website");
  } else if (!host.includes(".") || host === "localhost" || /\.(local|localhost|internal|lan|home|corp)$/.test(host)) {
    throw new UnsafeUrlError("That address isn't a public website");
  }
  url.hash = "";
  return url;
}

export function domainOf(url: URL): string {
  return url.hostname.toLowerCase().replace(/^www\./, "");
}

type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void;

function checkedLookup(hostname: string, options: dns.LookupOptions, callback: LookupCallback): void {
  dns.lookup(hostname, { all: true, family: options.family ?? 0 }, (err, addresses) => {
    if (err) return callback(err, "");
    const list = addresses as dns.LookupAddress[];
    if (list.length === 0) return callback(new UnsafeUrlError(`${hostname} has no address`) as NodeJS.ErrnoException, "");
    if (list.some((a) => !isPublicIp(a.address))) {
      return callback(new UnsafeUrlError(`${hostname} points to a private network address`) as NodeJS.ErrnoException, "");
    }
    if (options.all) return callback(null, list);
    return callback(null, list[0].address, list[0].family);
  });
}

export interface FetchedPage {
  requestedUrl: string;
  finalUrl: string;
  status: number;
  contentType: string;
  body: string;
  truncated: boolean;
}

function requestOnce(url: URL, timeoutMs: number, maxBytes: number): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer; truncated: boolean }> {
  const lib = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.request(
      url,
      {
        method: "GET",
        lookup: checkedLookup as unknown as net.LookupFunction,
        timeout: timeoutMs,
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/xhtml+xml,application/javascript;q=0.9,*/*;q=0.5",
          "accept-encoding": "gzip, deflate, br",
          "accept-language": "en-IN,en;q=0.9",
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          return resolve({ status, headers: res.headers, body: Buffer.alloc(0), truncated: false });
        }

        let stream: Readable = res;
        const encoding = (res.headers["content-encoding"] ?? "").toLowerCase();
        if (encoding === "gzip") stream = res.pipe(zlib.createGunzip());
        else if (encoding === "deflate") stream = res.pipe(zlib.createInflate());
        else if (encoding === "br") stream = res.pipe(zlib.createBrotliDecompress());

        const chunks: Buffer[] = [];
        let size = 0;
        let truncated = false;
        stream.on("data", (chunk: Buffer) => {
          if (truncated) return;
          size += chunk.length;
          if (size > maxBytes) {
            truncated = true;
            chunks.push(chunk.subarray(0, chunk.length - (size - maxBytes)));
            res.destroy();
            resolve({ status, headers: res.headers, body: Buffer.concat(chunks), truncated });
            return;
          }
          chunks.push(chunk);
        });
        stream.on("end", () => {
          if (!truncated) resolve({ status, headers: res.headers, body: Buffer.concat(chunks), truncated });
        });
        stream.on("error", (err) => {
          if (!truncated) reject(err);
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error("The website took too long to respond")));
    req.on("error", reject);
    req.end();
  });
}

/** GETs a public page, following up to 5 redirects, each checked. Throws UnsafeUrlError for private targets. */
export async function fetchPublicPage(
  input: string | URL,
  options: { timeoutMs?: number; maxBytes?: number } = {},
): Promise<FetchedPage> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const requested = typeof input === "string" ? normalizeWebsiteUrl(input) : normalizeWebsiteUrl(input.toString());
  let current = requested;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await requestOnce(current, timeoutMs, maxBytes);
    if (res.status >= 300 && res.status < 400 && res.headers.location) {
      current = normalizeWebsiteUrl(new URL(res.headers.location, current).toString());
      continue;
    }
    return {
      requestedUrl: requested.toString(),
      finalUrl: current.toString(),
      status: res.status,
      contentType: String(res.headers["content-type"] ?? ""),
      body: res.body.toString("utf8"),
      truncated: res.truncated,
    };
  }
  throw new Error("The website redirected too many times");
}

/**
 * Downloads a file (image, video clip) from a URL that came from a request,
 * with the same private-network checks as fetchPublicPage. Rejects anything
 * over `maxBytes` instead of returning a cut-off file.
 */
export async function fetchPublicBytes(
  input: string,
  options: { timeoutMs?: number; maxBytes?: number } = {},
): Promise<{ bytes: Buffer; contentType: string }> {
  const timeoutMs = options.timeoutMs ?? 60_000;
  const maxBytes = options.maxBytes ?? 50 * 1024 * 1024;
  let current = normalizeWebsiteUrl(input);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await requestOnce(current, timeoutMs, maxBytes);
    if (res.status >= 300 && res.status < 400 && res.headers.location) {
      current = normalizeWebsiteUrl(new URL(res.headers.location, current).toString());
      continue;
    }
    if (res.status < 200 || res.status >= 300) throw new Error(`Download failed (${res.status})`);
    if (res.truncated) throw new Error(`The file is larger than ${Math.round(maxBytes / 1024 / 1024)} MB`);
    return { bytes: res.body, contentType: String(res.headers["content-type"] ?? "") };
  }
  throw new Error("The file URL redirected too many times");
}
