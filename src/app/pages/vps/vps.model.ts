/** Effective disk IOPS and throughput limits reported by the portal API (read-only). */
export type VpsDiskLimits = {
  iopsRd: number | null;
  iopsWr: number | null;
  iopsRdMax: number | null;
  iopsWrMax: number | null;
  mbpsRd: number | null;
  mbpsWr: number | null;
  mbpsRdMax: number | null;
  mbpsWrMax: number | null;
  burstSeconds: number | null;
};

/** Display parts of a server's disk limits, ready for localized rendering. */
export type VpsDiskLimitsView = {
  iops: string | null;
  mbps: string | null;
  burstIops: string | null;
  burstMbps: string | null;
  burstSeconds: number | null;
};

/** A published server of the customer, as the portal API returns it (no provider data). */
export type VpsServer = {
  HviUUID: string;
  HviName: string;
  HviStatus: string | null;
  Provisioned: number;
  PowerHeld: number;
  PlanName: string | null;
  PublicIpv4: string | null;
  PublicIpv6: string | null;
  PrivateIpv4: string | null;
  Username: string | null;
  Vcpus: string | null;
  MemoryMb: string | null;
  DiskGb: string | null;
  DiskLimits?: VpsDiskLimits | null;
  GraphicalConsole: number;
  CanPower: number;
  CanConsole: number;
  CanSnapshots: number;
  CanNetwork: number;
  CanFirewall: number;
  DateCreated: string | null;
};

export type VpsPowerAction = 'start' | 'stop' | 'reboot';

const RUNNING = new Set(['running', 'active']);
const PENDING = new Set(['starting', 'stopping', 'rebooting', 'provisioning', 'new', 'resizing']);

/** Status family of a server, for the label, the colour and the actions offered. */
export function serverState(
  server: VpsServer,
): 'running' | 'stopped' | 'pending' | 'held' | 'unknown' {
  if (server.PowerHeld === 1) return 'held';
  const status = (server.HviStatus ?? '').toLowerCase();
  if (RUNNING.has(status)) return 'running';
  if (status === 'stopped' || status === 'off') return 'stopped';
  if (PENDING.has(status) || server.Provisioned !== 1) return 'pending';
  return 'unknown';
}

/** Power actions the customer may ask for now (the API checks again). */
export function powerActions(server: VpsServer): VpsPowerAction[] {
  if (server.CanPower !== 1 || server.Provisioned !== 1) return [];
  const state = serverState(server);
  if (state === 'stopped') return ['start'];
  if (state === 'running') return ['reboot', 'stop'];
  return [];
}

/** Memory in GB for display ("2 GB", "0.5 GB"). */
export function memoryLabel(memoryMb: string | null): string | null {
  const value = Number(memoryMb);
  if (!Number.isFinite(value) || value <= 0) return null;
  const gb = value / 1024;
  return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`;
}

function positiveLimit(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function limitPair(
  read: number | null | undefined,
  write: number | null | undefined,
): string | null {
  const rd = positiveLimit(read);
  const wr = positiveLimit(write);
  if (rd === null && wr === null) return null;
  return `${rd ?? '—'}/${wr ?? '—'}`;
}

/** Display parts of a server's disk limits, or null when no limit is set. */
export function diskLimitsView(limits: VpsDiskLimits | null | undefined): VpsDiskLimitsView | null {
  if (!limits) return null;
  const iops = limitPair(limits.iopsRd, limits.iopsWr);
  const mbps = limitPair(limits.mbpsRd, limits.mbpsWr);
  const burstIops = limitPair(limits.iopsRdMax, limits.iopsWrMax);
  const burstMbps = limitPair(limits.mbpsRdMax, limits.mbpsWrMax);
  const burstSeconds = positiveLimit(limits.burstSeconds);
  if (!iops && !mbps && !burstIops && !burstMbps) return null;
  return { iops, mbps, burstIops, burstMbps, burstSeconds };
}

/** Combined burst rate string ("4000/2000 IOPS · 200/100 MB/s"), or null when no burst is set. */
export function diskBurstRate(
  limits: Pick<VpsDiskLimitsView, 'burstIops' | 'burstMbps'>,
): string | null {
  const parts: string[] = [];
  if (limits.burstIops) parts.push(`${limits.burstIops} IOPS`);
  if (limits.burstMbps) parts.push(`${limits.burstMbps} MB/s`);
  return parts.length ? parts.join(' · ') : null;
}

/** A snapshot of a published server (no provider id or job details). */
export type VpsSnapshot = {
  HvsUUID: string;
  HvsName: string;
  HvsStatus: string;
  SizeGb: number | string | null;
  DateCreated: string | null;
  DateCompleted: string | null;
};

export type VpsSnapshotList = {
  items: VpsSnapshot[];
  canManage: number;
  activeCount: number;
  limit: number;
  capabilities: { create: boolean; restore: boolean };
};

/** States in which a snapshot job is running; nothing else may start meanwhile. */
const SNAPSHOT_BUSY = new Set(['queued', 'creating', 'restoring', 'deleting']);

export function snapshotBusy(snapshot: VpsSnapshot): boolean {
  return SNAPSHOT_BUSY.has((snapshot.HvsStatus ?? '').toLowerCase());
}

/** Label key of a snapshot state (unknown states read as failed). */
export function snapshotState(snapshot: VpsSnapshot): string {
  const status = (snapshot.HvsStatus ?? '').toLowerCase();
  if (status === 'available') return 'available';
  if (SNAPSHOT_BUSY.has(status)) return status;
  return 'failed';
}

export type VpsMetricPoint = {
  metricKey: string;
  unit: string;
  bucketEpoch: number;
  average: number | null;
  minimum: number | null;
  maximum: number | null;
};

export type VpsMetrics = {
  supported: boolean;
  windowHours: number;
  collectedAt: string | null;
  items: VpsMetricPoint[];
};

export type VpsMetricWindow = 1 | 24 | 168;

/** Charts of the portal: each line takes the first series key the provider reports. */
export const VPS_METRIC_CHARTS: ReadonlyArray<{
  key: string;
  lines: ReadonlyArray<readonly string[]>;
}> = [
  { key: 'cpu', lines: [['vps.cpu.usage_percent']] },
  { key: 'memory', lines: [['vps.memory.usage_percent']] },
  { key: 'disk', lines: [['vps.disk.usage_percent']] },
  {
    key: 'network',
    lines: [
      ['vps.network.inbound', 'vps.bandwidth.inbound'],
      ['vps.network.outbound', 'vps.bandwidth.outbound'],
    ],
  },
];

export type ChartLine = { unit: string; points: Array<{ x: number; y: number }> };

/** Points (time, average) of the first key that has data, oldest first. */
export function metricLine(items: VpsMetricPoint[], keys: readonly string[]): ChartLine | null {
  for (const key of keys) {
    const points = items
      .filter(
        (p) => p.metricKey === key && typeof p.average === 'number' && Number.isFinite(p.average),
      )
      .map((p) => ({ x: p.bucketEpoch, y: p.average as number }))
      .sort((a, b) => a.x - b.x);
    if (points.length) {
      return { unit: items.find((p) => p.metricKey === key)?.unit ?? '', points };
    }
  }
  return null;
}

/** SVG path of a line inside width x height, scaled to [minX, maxX] and [0, maxY]. */
export function chartPath(
  points: Array<{ x: number; y: number }>,
  width: number,
  height: number,
  minX: number,
  maxX: number,
  maxY: number,
): string {
  const spanX = maxX - minX || 1;
  const top = maxY > 0 ? maxY : 1;
  return points
    .map((p, i) => {
      const x = ((p.x - minX) / spanX) * width;
      const y = height - (Math.min(Math.max(p.y, 0), top) / top) * height;
      return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
}

/** Human value of a metric ("42.0%", "1.5 MB", "3.2 MB/s"). */
export function metricValue(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (unit === '%' || /percent/i.test(unit)) return `${value.toFixed(1)}%`;
  if (/byte/i.test(unit)) {
    const steps = ['B', 'KB', 'MB', 'GB', 'TB'];
    let n = Math.abs(value);
    let i = 0;
    while (n >= 1024 && i < steps.length - 1) {
      n /= 1024;
      i += 1;
    }
    const rate = /\/s|per.?s/i.test(unit) ? '/s' : '';
    return `${n.toFixed(n >= 100 || i === 0 ? 0 : 1)} ${steps[i]}${rate}`;
  }
  return `${Number(value.toFixed(2))} ${unit}`.trim();
}

/** V3: a firewall rule as the portal shows and edits it. */
export type VpsFirewallRule = {
  Direction: 'in' | 'out';
  Action: 'allow' | 'deny';
  Protocol: 'tcp' | 'udp' | 'icmp' | 'icmpv6' | 'all';
  PortFrom: number | null;
  PortTo: number | null;
  RemoteCidrs: string[];
  RemoteNetworkCount: number;
  Priority: number;
  Comment: string | null;
};

export type VpsNetwork = {
  publicIps: Array<{ HpiUUID: string; Address: string; PtrName: string | null }>;
  firewalls: Array<{
    HvfUUID: string;
    Name: string;
    Managed: number;
    Status: string;
    Pending: number;
    OutboundPolicy: string;
    Rules: VpsFirewallRule[];
  }>;
  canNetwork: number;
  canFirewall: number;
  firewall: { maxRules: number; outbound: boolean; deny: boolean; icmpv6: boolean } | null;
};

/** "TCP 22", "UDP 1000-2000", "ICMP", "All". */
export function ruleTraffic(
  rule: Pick<VpsFirewallRule, 'Protocol' | 'PortFrom' | 'PortTo'>,
): string {
  const protocol = rule.Protocol === 'all' ? 'All' : rule.Protocol.toUpperCase();
  if (rule.PortFrom === null || rule.PortFrom === undefined) return protocol;
  const ports =
    rule.PortTo && rule.PortTo !== rule.PortFrom
      ? `${rule.PortFrom}-${rule.PortTo}`
      : `${rule.PortFrom}`;
  return `${protocol} ${ports}`;
}

/** Body of the portal firewall API for a rule (no private networks). */
export function ruleInput(rule: VpsFirewallRule) {
  return {
    direction: rule.Direction,
    action: rule.Action,
    protocol: rule.Protocol,
    portFrom: rule.PortFrom,
    portTo: rule.PortTo,
    remoteCidrs: rule.RemoteCidrs,
    priority: rule.Priority,
    comment: rule.Comment,
  };
}

/** CIDR list typed by the customer ("203.0.113.0/24, ::/0"); empty means anywhere. */
export function parseSources(text: string): string[] {
  const items = text
    .split(/[\s,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length ? [...new Set(items)] : ['0.0.0.0/0', '::/0'];
}

/** True when no inbound allow rule is left: the server would accept no connection at all. */
export function blocksAllInbound(rules: VpsFirewallRule[]): boolean {
  return !rules.some((rule) => rule.Direction === 'in' && rule.Action === 'allow');
}

export type VpsVpnState = 'down' | 'connecting' | 'established';
export type VpsVpnVendor =
  'generic' | 'mikrotik7' | 'mikrotik6' | 'fortinet' | 'pfsense' | 'cisco' | 'huawei';

/** Site-to-site VPN connection the provider published to the customer (read only). */
export type VpsVpn = {
  HvcUUID: string;
  HvcName: string;
  HpiAddress: string | null;
  HvcRemoteAddress: string | null;
  HvcRemoteId: string | null;
  HvcLocalId: string | null;
  HvcProfile: 'recommended' | 'compatible' | 'performance';
  HvcStartAction: 'start' | 'on_demand' | 'responder';
  HvcMtu: number | null;
  HvcDpdSeconds: number | null;
  HvcTunnelState: VpsVpnState | null;
  HvcDateEstablished: string | null;
  HvcBytesIn: number | string | null;
  HvcBytesOut: number | string | null;
  HvcDateChecked: string | null;
  RemotePrefixes: string | null;
  LocalNetworkCidrs: string | null;
  /** 1 when the user has the key rule (hosting.vps.vpn.secret). */
  CanRevealKey?: number | null;
};

export const VPN_VENDORS: readonly VpsVpnVendor[] = [
  'mikrotik7',
  'mikrotik6',
  'fortinet',
  'pfsense',
  'cisco',
  'huawei',
  'generic',
];

/** Unknown or missing tunnel state counts as down. */
export function vpnState(vpn: VpsVpn): VpsVpnState {
  return vpn.HvcTunnelState === 'established' || vpn.HvcTunnelState === 'connecting'
    ? vpn.HvcTunnelState
    : 'down';
}

/** "a, b" → ['a','b']. */
export function splitList(value: string | null | undefined): string[] {
  return (value ?? '')
    .split(/[\s,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Bytes in human units (1024 base). */
export function bytesLabel(value: number | string | null | undefined): string {
  let n = Number(value ?? 0);
  if (!Number.isFinite(n) || n < 0) n = 0;
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${i === 0 ? n : n.toFixed(1)} ${units[i]}`;
}

/** NAT port forward published to the customer. */
export type VpsPortForward = {
  HpwUUID: string;
  HostingVpsPublicIpHpiUUID: string;
  HpiAddress: string;
  HpwProtocol: 'tcp' | 'udp';
  HpwPublicPortStart: number;
  HpwPublicPortEnd: number;
  HpwPrivateAddress: string;
  HpwPrivatePort: number | null;
  HpwSourceCidrs: string;
  HpwDescription: string | null;
  HpwIsActive: number;
  HostingVpsInstanceHviUUID?: string | null;
  InstanceName?: string | null;
};

/** Address and login rows of a server card, in display order; empty values are left out. */
export function addressRows(server: VpsServer): { label: string; value: string }[] {
  const rows: [string, string | null][] = [
    ['vps.publicIpv4', server.PublicIpv4],
    ['vps.publicIpv6', server.PublicIpv6],
    ['vps.privateIpv4', server.PrivateIpv4],
    ['vps.user', server.Username],
  ];
  return rows
    .filter((row): row is [string, string] => !!row[1])
    .map(([label, value]) => ({ label, value }));
}
