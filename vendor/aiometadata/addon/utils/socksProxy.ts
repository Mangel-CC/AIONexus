// SPDX-License-Identifier: AGPL-3.0-or-later
// AIONexus: dispatcher de undici para un proxy SOCKS4/5, con fetch-socks
// (misma forma de configurarlo que AIOMetadata v3.9.0 en getTmdb.ts). Escrito para AIONexus.
import { socksDispatcher } from 'fetch-socks';

export function socksProxyDispatcher(url: URL) {
  return socksDispatcher({
    type: url.protocol === 'socks5:' ? 5 : 4,
    host: url.hostname,
    port: parseInt(url.port, 10),
    userId: url.username ? decodeURIComponent(url.username) : undefined,
    password: url.password ? decodeURIComponent(url.password) : undefined,
  });
}
