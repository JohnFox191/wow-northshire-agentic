/**
 * free_port.cjs — prints one free 127.0.0.1 port that Chromium will actually navigate to.
 *
 * Why this exists: a smoke run of mine died on `net::ERR_UNSAFE_PORT` because the picker handed
 * out 5060 (SIP). Chromium refuses a list of well-known ports at the *network stack* level, so the
 * server binds fine, curl works fine, and only the browser fails — which looks exactly like a
 * broken page. Blocked list mirrored from Chromium's kRestrictedTCPPorts (the entries that actually
 * bite a local dev/preview server: 5060/5061 SIP, 6665-6669 IRC, 1755 MMS, 1900 SSDP, 2049 NFS…).
 *
 * Usage: PORT=$(node tools/free_port.cjs)
 */
const net = require('net');

const BLOCKED = new Set([
  7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95, 101, 102, 103,
  104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465, 512,
  513, 514, 515, 526, 530, 531, 532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993, 995,
  1719, 1720, 1723, 2049, 1755, 1900, 2000, 2001, 2049, 2222, 4222, 4600, 5060, 5061, 554, 6665,
  6666, 6667, 6668, 6669, 6697, 10080,
]);

const tryBind = (port) => new Promise((resolve) => {
  const s = net.createServer();
  s.once('error', () => resolve(false));
  s.once('listening', () => s.close(() => resolve(true)));
  s.listen(port, '127.0.0.1');
});

(async () => {
  const from = Number(process.argv[2] || 4100);
  for (let p = from; p < from + 1200; p++) {
    if (BLOCKED.has(p)) continue;
    if (await tryBind(p)) { console.log(p); return; }
  }
  console.error('free_port: no free non-blocked port found');
  process.exit(1);
})();
