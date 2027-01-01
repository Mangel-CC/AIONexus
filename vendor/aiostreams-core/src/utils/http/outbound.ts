// AIONexus: per-destination proxy selection.
import { fetch as undiciFetch } from 'undici';
import { getProxyAgent } from './dispatcher.js';

export interface Outbound {
  proxy: string;
  /** Retry directly when the proxy itself cannot be used. */
  fallback?: boolean;
}
type OutboundSelector = (url: URL) => Outbound | undefined;

let selector: OutboundSelector | undefined;

/** Registers the function that maps a destination to its proxy. */
export function setOutboundSelector(next: OutboundSelector | undefined): void {
  selector = next;
}

/** Proxy selected for `url`; `undefined` when it goes out directly. */
export function outboundFor(url: URL): Outbound | undefined {
  return selector?.(url);
}

const CONNECTION_ERRORS =
  /^(ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|EPIPE|UND_ERR_CONNECT_TIMEOUT|UND_ERR_SOCKET|UND_ERR_PRX_TLS)$/;

/** Whether the request failed to connect, so nothing reached the destination. */
export function isConnectionError(error: unknown): boolean {
  for (let e = error as any, i = 0; e && i < 5; e = e.cause, i++) {
    if (CONNECTION_ERRORS.test(String(e.code ?? ''))) return true;
    if (/Proxy response \(\d+\)|Socks5? |Proxy authentication/i.test(String(e.message ?? '')))
      return true;
  }
  return false;
}

/** `fetch` through `proxyUrl`; rejects when the proxy fails. */
export function fetchThroughProxy(
  url: string | URL,
  init: RequestInit | undefined,
  proxyUrl: string
): Promise<Response> {
  return undiciFetch(url, {
    ...(init as object),
    dispatcher: getProxyAgent(proxyUrl),
  }) as unknown as Promise<Response>;
}
