import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Button,
  Card,
  Col,
  ConfigProvider,
  Divider,
  Input,
  InputNumber,
  Layout,
  Popconfirm,
  Result,
  Row,
  Segmented,
  Select,
  Space,
  Spin,
  Statistic,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import type { TableColumnsType } from 'antd';
import {
  BarChartOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CopyOutlined,
  DeleteOutlined,
  ExclamationCircleOutlined,
  GlobalOutlined,
  PlusOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SaveOutlined,
  SettingOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  UndoOutlined,
} from '@ant-design/icons';

import { useTheme } from '@/hooks/useTheme';
import { usePageTitle } from '@/hooks/usePageTitle';
import { HttpUtil } from '@/utils';
import AppSidebar from '@/layouts/AppSidebar';
import './WlPage.css';

type WlServer = {
  label: string;
  host: string;
  port: number;
  net: string;
  sec: string;
  exitIso: string;
  tcpMs: number;
  ttfbMs: number;
  speedMbps: number;
  fromCache: boolean;
  uri?: string;
};

type WlSource = {
  id: string;
  title?: string;
  titleKey: string;
  type?: string;
  location?: string;
  path: string;
  enabled?: boolean;
  builtin?: boolean;
  available: boolean;
  error?: string;
  result?: string;
  sourceHost?: string;
  updatedAt?: string;
  pushedAt?: string;
  count: number;
  servers: WlServer[];
};

type WlCheckerSource = {
  id: string;
  title?: string;
  titleKey?: string;
  type: string;
  location: string;
  enabled: boolean;
  builtin?: boolean;
};

type WlExtraSource = {
  id: string;
  urls: string[];
  enabled: boolean;
};

type WlCheckerSettings = {
  state_dir?: string;
  xray_bin: string;
  source_host: string;
  min_speed_mbps: number;
  max_servers: number;
  max_204_test: number;
  payload_bytes: number;
  pass_cache_ttl: number;
  fail_cache_ttl: number;
  max_fresh_cold: number;
  max_fresh_warm: number;
  target_alive_pool: number;
  batch_size: number;
  probe_threads: number;
  speed_threads: number;
  tcp_workers: number;
  tcp_timeout: number;
  v2whitelist_url: string;
  extra_sources: WlExtraSource[];
  priority_order: string[];
  push_url: string;
  push_token: string;
  push_timeout: number;
  use_index: boolean;
  whitelist_source_ids: string[];
};

type WlPriorityWeights = {
  ping: number;
  country: number;
  speed: number;
};

type WlPriorityPreset = {
  id: string;
  name: string;
  weights: WlPriorityWeights;
  countries: string[];
  maxServers: number;
};

type WlPriorityConfig = {
  defaultPreset: string;
  allowQueryPreset: boolean;
  presets: WlPriorityPreset[];
};

type WlUserSetting = {
  wlEnabled: boolean;
  preset: string;
};

type WlPanelSettings = {
  version?: number;
  updatedAt?: string;
  defaultEnabled: boolean;
  checkers: WlCheckerSource[];
  checker: WlCheckerSettings;
  priority: WlPriorityConfig;
  users: Record<string, WlUserSetting>;
};

type WlClient = {
  subId: string;
  email: string;
  enable: boolean;
  wlEnabled: boolean;
  preset?: string;
};

type WlUsageUser = {
  email?: string;
  requests: number;
  wlRequests: number;
  lastRequestAt?: string;
  lastWlAt?: string;
  lastWlCount: number;
  lastPreset?: string;
  lastIp?: string;
  lastUserAgent?: string;
};

type WlUsageEvent = {
  at: string;
  subId: string;
  email?: string;
  wl: boolean;
  count: number;
  preset?: string;
  format?: string;
  ip?: string;
  userAgent?: string;
};

type WlUsage = {
  updatedAt?: string;
  users: Record<string, WlUsageUser>;
  events: WlUsageEvent[];
};

type WlOverview = {
  generatedAt: string;
  statusDir: string;
  sources: WlSource[];
  freshness?: Record<string, unknown>;
  freshnessAvailable: boolean;
  config?: WlPanelSettings;
  clients?: WlClient[];
  usage?: WlUsage;
  settingsError?: string;
};

type WlRow = WlServer & {
  key: string;
  sources: string[];
};

type Filter = string;

const STALE_AFTER_SECONDS = 45 * 60;
const BUILTIN_SOURCE_KEYS: Record<string, string> = {
  home: 'pages.wl.sources.home',
  reserve: 'pages.wl.sources.reserve',
};
const COUNTRY_OPTIONS = ['RU', 'DE', 'NL', 'FI', 'TR', 'US', 'GB', 'FR', 'SE', 'PL', 'AE', 'KZ'].map(
  (code) => ({ label: code, value: code }),
);

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function flagFor(iso?: string): string {
  const code = (iso || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '🌐';
  return String.fromCodePoint(...code.split('').map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

function withoutFlag(label?: string): string {
  const raw = (label || '').trim();
  if (!raw) return '';
  const stripped = raw
    .replace(/[\u{1F1E6}-\u{1F1FF}]{2}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped || raw;
}

function fmtTime(value?: string): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString();
}

function fmtNumber(value?: number, digits = 1): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '—';
  return value.toFixed(digits);
}

async function fetchOverview(): Promise<WlOverview> {
  const msg = await HttpUtil.get<WlOverview>('/panel/api/wl/servers', undefined, {
    silent: true,
  });
  if (!msg?.success || !msg.obj) {
    throw new Error(msg?.msg || 'Failed to load white lists');
  }
  return msg.obj;
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="wl-field">
      <Typography.Text type="secondary" className="wl-field-label">
        {label}
      </Typography.Text>
      {children}
      {hint ? (
        <Typography.Text type="secondary" className="wl-field-hint">
          {hint}
        </Typography.Text>
      ) : null}
    </div>
  );
}

export default function WlPage() {
  usePageTitle();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [messageApi, messageContextHolder] = message.useMessage();
  const { isDark, isUltra, antdThemeConfig } = useTheme();
  const [filter, setFilter] = useState<Filter>('all');
  const [tab, setTab] = useState('overview');
  const [draft, setDraft] = useState<WlPanelSettings | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const [scanSource, setScanSource] = useState('all');
  const [startingScan, setStartingScan] = useState(false);
  type ScanState = { state: string; source: string; count: number };
  const scan = useQuery({
    queryKey: ['wl', 'rescan'],
    queryFn: async () => {
      const result = await HttpUtil.get<ScanState>('/panel/api/wl/rescan', undefined, { silent: true });
      if (!result?.success || !result.obj) throw new Error('Coordinator unavailable');
      return result.obj;
    },
    retry: false,
    refetchInterval: (query) => query.state.data?.state === 'running' ? 3000 : 30000,
  });
  const startScan = async () => {
    setStartingScan(true);
    try {
      const result = await HttpUtil.post<ScanState>(
        '/panel/api/wl/rescan',
        { source: scanSource },
        { headers: { 'Content-Type': 'application/json' }, silent: true },
      );
      if (!result?.success || !result.obj) throw new Error();
      queryClient.setQueryData(['wl', 'rescan'], result.obj);
    } catch {
      messageApi.error(t('pages.wl.rescan.failed'));
    } finally {
      setStartingScan(false);
    }
  };
  useEffect(() => {
    if (scan.data?.state === 'done') void queryClient.invalidateQueries({ queryKey: ['wl', 'servers'] });
  }, [scan.data, queryClient]);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['wl', 'servers'],
    queryFn: fetchOverview,
    refetchInterval: 30_000,
    retry: false,
  });

  useEffect(() => {
    if (!dirty && data?.config) {
      setDraft(clone(data.config));
    }
  }, [data?.config, dirty]);

  const sourceName = useCallback(
    (src?: WlSource) => {
      if (!src) return '';
      if (src.title) return src.title;
      if (src.titleKey) return t(src.titleKey);
      const key = BUILTIN_SOURCE_KEYS[src.id];
      return key ? t(key) : src.id;
    },
    [t],
  );

  const sources = useMemo(() => data?.sources ?? [], [data]);
  const availableSources = useMemo(() => sources.filter((s) => s.available), [sources]);
  const sourceById = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);

  const uniqueRows = useMemo<WlRow[]>(() => {
    const merged = new Map<string, WlRow>();
    for (const source of availableSources) {
      for (const server of source.servers || []) {
        const key = server.uri || `${server.host}:${server.port}:${server.net}:${server.sec}`;
        const existing = merged.get(key);
        if (existing) {
          if (!existing.sources.includes(source.id)) existing.sources.push(source.id);
          continue;
        }
        merged.set(key, { ...server, key, sources: [source.id] });
      }
    }
    return [...merged.values()];
  }, [availableSources]);

  const rows = useMemo<WlRow[]>(() => {
    if (filter === 'all') return uniqueRows;
    const source = sourceById.get(filter);
    return (source?.servers ?? []).map((server) => ({
      ...server,
      key: `${source?.id || filter}:${server.uri || `${server.host}:${server.port}:${server.net}:${server.sec}`}`,
      sources: [source?.id || filter],
    }));
  }, [filter, sourceById, uniqueRows]);

  const freshness = data?.freshness as
    | {
        home_last_seen?: Record<string, unknown>;
        publication?: Record<string, unknown>;
        client?: Record<string, unknown>;
      }
    | undefined;
  const publication = freshness?.publication;
  const pubResult = typeof publication?.result === 'string' ? publication.result : '';
  const pubAge =
    typeof publication?.age_seconds === 'number' ? publication.age_seconds : undefined;
  const pubStale = pubResult !== '' && (pubResult !== 'ok' || (pubAge ?? 0) > STALE_AFTER_SECONDS);
  const pubPublishedAt =
    typeof publication?.published_at_utc === 'string' ? publication.published_at_utc : undefined;
  const pubCount =
    typeof publication?.published_count === 'number' ? publication.published_count : undefined;
  const homeLastSeen = freshness?.home_last_seen;
  const clientProbe = freshness?.client;

  const presetOptions = useMemo(
    () =>
      (draft?.priority.presets ?? []).map((p) => ({
        value: p.id,
        label: `${p.name} (${p.id})`,
      })),
    [draft?.priority.presets],
  );

  const presetName = useCallback(
    (id?: string) => {
      if (!id) return t('pages.wl.users.defaultPreset');
      const found = draft?.priority.presets.find((p) => p.id === id);
      return found ? found.name : id;
    },
    [draft?.priority.presets, t],
  );

  const copyText = useCallback(
    async (text: string, okMessage: string) => {
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }
        messageApi.success(okMessage);
      } catch {
        messageApi.error(t('pages.wl.copyFailed'));
      }
    },
    [messageApi, t],
  );

  const patchDraft = useCallback((updater: (current: WlPanelSettings) => WlPanelSettings) => {
    setDraft((prev) => (prev ? updater(prev) : prev));
    setDirty(true);
  }, []);

  const patchChecker = useCallback(
    (patch: Partial<WlCheckerSettings>) => {
      patchDraft((current) => ({
        ...current,
        checker: { ...current.checker, ...patch },
      }));
    },
    [patchDraft],
  );

  const updateChecker = useCallback(
    (index: number, patch: Partial<WlCheckerSource>) => {
      patchDraft((current) => ({
        ...current,
        checkers: current.checkers.map((c, i) => (i === index ? { ...c, ...patch } : c)),
      }));
    },
    [patchDraft],
  );

  const addChecker = useCallback(() => {
    patchDraft((current) => {
      const id = `custom_${Date.now().toString(36)}`;
      return {
        ...current,
        checkers: [
          ...current.checkers,
          {
            id,
            title: t('pages.wl.settings.newCheckerTitle'),
            type: 'file',
            location: 'wl_custom_status.json',
            enabled: true,
            builtin: false,
          },
        ],
      };
    });
  }, [patchDraft, t]);

  const removeChecker = useCallback(
    (index: number) => {
      patchDraft((current) => ({
        ...current,
        checkers: current.checkers.filter((_, i) => i !== index),
      }));
    },
    [patchDraft],
  );

  const updateExtraSource = useCallback(
    (index: number, patch: Partial<WlExtraSource>) => {
      patchDraft((current) => ({
        ...current,
        checker: {
          ...current.checker,
          extra_sources: current.checker.extra_sources.map((e, i) =>
            i === index ? { ...e, ...patch } : e,
          ),
        },
      }));
    },
    [patchDraft],
  );

  const addExtraSource = useCallback(() => {
    patchDraft((current) => ({
      ...current,
      checker: {
        ...current.checker,
        extra_sources: [
          ...current.checker.extra_sources,
          { id: `source_${Date.now().toString(36)}`, urls: [], enabled: true },
        ],
      },
    }));
  }, [patchDraft]);

  const removeExtraSource = useCallback(
    (index: number) => {
      patchDraft((current) => ({
        ...current,
        checker: {
          ...current.checker,
          extra_sources: current.checker.extra_sources.filter((_, i) => i !== index),
        },
      }));
    },
    [patchDraft],
  );

  const updatePreset = useCallback(
    (index: number, patch: Partial<WlPriorityPreset>) => {
      patchDraft((current) => ({
        ...current,
        priority: {
          ...current.priority,
          presets: current.priority.presets.map((p, i) => (i === index ? { ...p, ...patch } : p)),
        },
      }));
    },
    [patchDraft],
  );

  const addPreset = useCallback(() => {
    patchDraft((current) => ({
      ...current,
      priority: {
        ...current.priority,
        presets: [
          ...current.priority.presets,
          {
            id: `preset_${Date.now().toString(36)}`,
            name: t('pages.wl.priority.newPresetName'),
            weights: { ping: 30, country: 10, speed: 60 },
            countries: [],
            maxServers: 0,
          },
        ],
      },
    }));
  }, [patchDraft, t]);

  const removePreset = useCallback(
    (index: number) => {
      patchDraft((current) => {
        const presets = current.priority.presets.filter((_, i) => i !== index);
        const removedId = current.priority.presets[index]?.id;
        const defaultPreset =
          current.priority.defaultPreset === removedId
            ? presets[0]?.id ?? ''
            : current.priority.defaultPreset;
        return { ...current, priority: { ...current.priority, presets, defaultPreset } };
      });
    },
    [patchDraft],
  );

  const setUser = useCallback(
    (subId: string, currentSetting: WlUserSetting, patch: Partial<WlUserSetting>) => {
      patchDraft((current) => ({
        ...current,
        users: {
          ...current.users,
          [subId]: { ...currentSetting, ...patch },
        },
      }));
    },
    [patchDraft],
  );

  const handleSave = useCallback(async () => {
    if (!draft) return;
    setSaving(true);
    const res = await HttpUtil.post<WlOverview>('/panel/api/wl/settings', draft, {
      headers: { 'Content-Type': 'application/json' },
      silent: true,
    });
    setSaving(false);
    if (!res.success || !res.obj) {
      messageApi.error(res.msg || t('pages.wl.settings.saveFailed'));
      return;
    }
    queryClient.setQueryData(['wl', 'servers'], res.obj);
    if (res.obj.config) setDraft(clone(res.obj.config));
    setDirty(false);
    messageApi.success(t('pages.wl.settings.saved'));
  }, [draft, messageApi, queryClient, t]);

  const handleReset = useCallback(() => {
    if (data?.config) {
      setDraft(clone(data.config));
      setDirty(false);
      messageApi.success(t('pages.wl.settings.resetDone'));
    }
  }, [data?.config, messageApi, t]);

  const columns: TableColumnsType<WlRow> = useMemo(
    () => [
      {
        title: '#',
        key: 'index',
        width: 44,
        render: (_v, _row, index) => index + 1,
      },
      {
        title: t('pages.wl.table.server'),
        dataIndex: 'label',
        key: 'label',
        width: 230,
        render: (_v, row) => (
          <Space size={8}>
            <span className="wl-flag" aria-hidden>
              {flagFor(row.exitIso)}
            </span>
            <div className="wl-server-cell">
              <Typography.Text strong>
                {withoutFlag(row.label) || `${row.host}:${row.port}`}
              </Typography.Text>
              {row.exitIso ? (
                <Typography.Text type="secondary" className="wl-server-iso">
                  {row.exitIso.toUpperCase()}
                </Typography.Text>
              ) : null}
            </div>
          </Space>
        ),
      },
      {
        title: t('pages.wl.table.address'),
        key: 'address',
        width: 185,
        render: (_v, row) => (
          <Typography.Text code>
            {row.host}
            {row.port ? `:${row.port}` : ''}
          </Typography.Text>
        ),
      },
      {
        title: t('pages.wl.table.protocol'),
        key: 'protocol',
        width: 120,
        render: (_v, row) => (
          <Space size={4} wrap>
            {row.net ? <Tag color="blue">{row.net}</Tag> : null}
            {row.sec ? <Tag color="purple">{row.sec}</Tag> : null}
            {!row.net && !row.sec ? '—' : null}
          </Space>
        ),
      },
      {
        title: t('pages.wl.table.speed'),
        dataIndex: 'speedMbps',
        key: 'speedMbps',
        width: 104,
        align: 'right',
        sorter: (a, b) => (a.speedMbps || 0) - (b.speedMbps || 0),
        render: (v: number) => (
          <Typography.Text strong>
            {fmtNumber(v)}
            {v > 0 ? ` ${t('pages.wl.table.mbps')}` : ''}
          </Typography.Text>
        ),
      },
      {
        title: t('pages.wl.table.tcp'),
        dataIndex: 'tcpMs',
        key: 'tcpMs',
        width: 76,
        align: 'right',
        sorter: (a, b) => (a.tcpMs || 0) - (b.tcpMs || 0),
        render: (v: number) =>
          v > 0 ? `${fmtNumber(v, 0)} ${t('pages.wl.table.ms')}` : '—',
      },
      {
        title: t('pages.wl.table.ttfb'),
        dataIndex: 'ttfbMs',
        key: 'ttfbMs',
        width: 76,
        align: 'right',
        sorter: (a, b) => (a.ttfbMs || 0) - (b.ttfbMs || 0),
        render: (v: number) =>
          v > 0 ? `${fmtNumber(v, 0)} ${t('pages.wl.table.ms')}` : '—',
      },
      {
        title: t('pages.wl.table.cache'),
        dataIndex: 'fromCache',
        key: 'fromCache',
        width: 104,
        render: (cached: boolean) =>
          cached ? (
            <Tag color="gold">{t('pages.wl.table.cacheHit')}</Tag>
          ) : (
            <Tag color="green">{t('pages.wl.table.cacheMiss')}</Tag>
          ),
      },
      {
        title: t('pages.wl.table.source'),
        key: 'source',
        width: 180,
        render: (_v, row) => (
          <Space size={4} wrap>
            {row.sources.map((id) => (
              <Tag key={id}>{sourceName(sourceById.get(id)) || id}</Tag>
            ))}
          </Space>
        ),
      },
      {
        title: t('pages.wl.table.link'),
        key: 'link',
        width: 80,
        render: (_v, row) =>
          row.uri ? (
            <Tooltip title={t('pages.wl.table.copyLink')}>
              <Button
                size="small"
                icon={<CopyOutlined aria-hidden />}
                onClick={() => copyText(row.uri || '', t('pages.wl.table.copied'))}
              />
            </Tooltip>
          ) : (
            <Typography.Text type="secondary">{t('pages.wl.table.noLink')}</Typography.Text>
          ),
      },
    ],
    [copyText, sourceById, sourceName, t],
  );

  const filterOptions = useMemo(
    () => [
      { label: `${t('pages.wl.filter.all')} (${uniqueRows.length})`, value: 'all' },
      ...sources.map((src) => ({
        label: `${sourceName(src)} (${src.servers?.length ?? src.count ?? 0})`,
        value: src.id,
      })),
    ],
    [sourceName, sources, t, uniqueRows.length],
  );

  const clientRows = useMemo<WlClient[]>(() => {
    const clients = data?.clients ?? [];
    if (!draft) return clients;
    return clients.map((c) => {
      const saved = draft.users[c.subId];
      return {
        ...c,
        wlEnabled: saved ? saved.wlEnabled : draft.defaultEnabled,
        preset: saved ? saved.preset ?? '' : '',
      };
    });
  }, [data?.clients, draft]);

  const usage = data?.usage;
  const usageUserRows = useMemo(() => {
    if (!usage) return [];
    const clients = new Map((data?.clients ?? []).map((c) => [c.subId, c]));
    return Object.entries(usage.users)
      .map(([subId, info]) => ({
        subId,
        ...info,
        email: info.email || clients.get(subId)?.email || '',
      }))
      .sort((a, b) => (b.lastRequestAt || '').localeCompare(a.lastRequestAt || ''));
  }, [data?.clients, usage]);
  const usageEvents = useMemo(() => (usage?.events ?? []).slice(0, 100), [usage]);
  const totalRequests = usageUserRows.reduce((sum, u) => sum + (u.requests || 0), 0);
  const totalWLRequests = usageUserRows.reduce((sum, u) => sum + (u.wlRequests || 0), 0);

  const pageClass = `wl-page${isDark ? ' dark' : ''}${isUltra ? ' ultra' : ''}`;

  const overviewTab = (
    <>
      {data?.freshnessAvailable && publication ? (
        <Alert
          className="wl-freshness-alert"
          type={pubStale ? 'warning' : 'success'}
          showIcon
          icon={
            pubStale ? (
              <ExclamationCircleOutlined aria-hidden />
            ) : (
              <CheckCircleOutlined aria-hidden />
            )
          }
          message={
            <Space wrap size={8}>
              <span>{t('pages.wl.freshness.title')}</span>
              <Tag color={pubStale ? 'orange' : 'green'}>
                {pubStale ? t('pages.wl.freshness.stale') : t('pages.wl.freshness.fresh')}
              </Tag>
              {pubAge !== undefined ? (
                <Typography.Text type="secondary">
                  {t('pages.wl.freshness.age')}: {Math.round(pubAge / 60)}{' '}
                  {t('pages.wl.freshness.min')}
                </Typography.Text>
              ) : null}
            </Space>
          }
          description={
            <Space wrap size={[16, 4]}>
              {pubPublishedAt ? (
                <span>
                  {t('pages.wl.freshness.publication')}: {fmtTime(pubPublishedAt)}
                </span>
              ) : null}
              {pubCount !== undefined ? (
                <span>
                  {t('pages.wl.freshness.publishedCount')}: {pubCount}
                </span>
              ) : null}
              {homeLastSeen && typeof homeLastSeen.last_success_at_utc === 'string' ? (
                <span>
                  {t('pages.wl.freshness.homeLastSeen')}: {fmtTime(homeLastSeen.last_success_at_utc)}
                </span>
              ) : null}
              {clientProbe && typeof clientProbe.checked_at_utc === 'string' ? (
                <span>
                  {t('pages.wl.freshness.client')}: {fmtTime(clientProbe.checked_at_utc)}
                  {typeof clientProbe.wl_count === 'number'
                    ? ` (${clientProbe.wl_count} WL / ${
                        typeof clientProbe.base_count === 'number' ? clientProbe.base_count : 0
                      })`
                    : ''}
                </span>
              ) : null}
            </Space>
          }
        />
      ) : null}

      <Row gutter={[16, 12]} className="wl-summary-row">
        <Col xs={12} md={6} xl={4}>
          <Card size="small" className="summary-card">
            <Statistic
              title={t('pages.wl.summary.unique')}
              value={uniqueRows.length}
              prefix={<SafetyCertificateOutlined aria-hidden />}
            />
          </Card>
        </Col>
        {sources.map((src) => (
          <Col xs={12} md={6} xl={4} key={src.id}>
            <Card size="small" className="summary-card">
              <Statistic
                title={sourceName(src)}
                value={src.available ? src.servers?.length ?? src.count ?? 0 : '—'}
                prefix={<ThunderboltOutlined aria-hidden />}
              />
              <Typography.Text type="secondary" className="wl-summary-note">
                {src.available
                  ? `${t('pages.wl.summary.updated')}: ${fmtTime(src.updatedAt || src.pushedAt)}`
                  : t('pages.wl.summary.unavailable')}
              </Typography.Text>
            </Card>
          </Col>
        ))}
        <Col xs={12} md={6} xl={4}>
          <Card size="small" className="summary-card">
            <Statistic
              title={t('pages.wl.summary.freshness')}
              value={pubResult ? pubResult.toUpperCase() : '—'}
              prefix={<ClockCircleOutlined aria-hidden />}
              valueStyle={{ color: pubStale ? '#faad14' : undefined }}
            />
            <Typography.Text type="secondary" className="wl-summary-note">
              {pubAge !== undefined
                ? `${t('pages.wl.freshness.age')}: ${Math.round(pubAge / 60)} ${t(
                    'pages.wl.freshness.min',
                  )}`
                : t('pages.wl.summary.noFreshness')}
            </Typography.Text>
          </Card>
        </Col>
      </Row>

      {availableSources.length === 0 ? (
        <Alert
          type="info"
          showIcon
          message={t('pages.wl.empty.title')}
          description={
            <span>
              {t('pages.wl.empty.hint')} <Typography.Text code>{data?.statusDir}</Typography.Text>
            </span>
          }
        />
      ) : (
        <Card size="small" className="wl-table-card">
          <div className="wl-toolbar">
            <Segmented
              value={filter}
              options={filterOptions}
              onChange={(v) => setFilter(String(v))}
            />
            <Typography.Text type="secondary">
              {t('pages.wl.table.total')}: {rows.length}
            </Typography.Text>
          </div>
          <Table<WlRow>
            rowKey="key"
            columns={columns}
            dataSource={rows}
            pagination={false}
            size="middle"
            scroll={{ x: 1179 }}
            locale={{ emptyText: t('noData') }}
          />
        </Card>
      )}
    </>
  );

  const settingsTab = draft ? (
    <Space direction="vertical" size={12} className="wl-tab-stack">
      {data?.settingsError ? (
        <Alert type="warning" showIcon message={data.settingsError} />
      ) : null}
      <Card
        size="small"
        title={t('pages.wl.settings.checkerSourcesTitle')}
        extra={
          <Button size="small" icon={<PlusOutlined aria-hidden />} onClick={addChecker}>
            {t('pages.wl.settings.addChecker')}
          </Button>
        }
      >
        <Space direction="vertical" size={8} className="wl-tab-stack">
          {draft.checkers.map((checker, index) => (
            <Card size="small" key={`${checker.id}-${index}`} className="wl-item-card">
              <Row gutter={[12, 8]}>
                <Col xs={24} md={4}>
                  <Field label={t('pages.wl.settings.checkerId')}>
                    <Input
                      value={checker.id}
                      disabled={Boolean(checker.builtin)}
                      onChange={(e) => updateChecker(index, { id: e.target.value })}
                    />
                  </Field>
                </Col>
                <Col xs={24} md={5}>
                  <Field label={t('pages.wl.settings.checkerName')}>
                    <Input
                      value={checker.title ?? ''}
                      placeholder={
                        checker.titleKey
                          ? sourceName({
                              ...(sourceById.get(checker.id) || {
                                id: checker.id,
                                titleKey: checker.titleKey,
                                path: '',
                                available: false,
                                count: 0,
                                servers: [],
                              }),
                            })
                          : checker.id
                      }
                      onChange={(e) => updateChecker(index, { title: e.target.value })}
                    />
                  </Field>
                </Col>
                <Col xs={12} md={3}>
                  <Field label={t('pages.wl.settings.checkerType')}>
                    <Select
                      className="wl-full-width"
                      value={checker.type || 'file'}
                      options={[
                        { value: 'file', label: t('pages.wl.settings.typeFile') },
                        { value: 'http', label: t('pages.wl.settings.typeHttp') },
                      ]}
                      onChange={(value) => updateChecker(index, { type: value })}
                    />
                  </Field>
                </Col>
                <Col xs={24} md={8}>
                  <Field
                    label={t('pages.wl.settings.checkerLocation')}
                    hint={checker.builtin ? t('pages.wl.settings.builtin') : undefined}
                  >
                    <Input
                      value={checker.location}
                      placeholder={
                        checker.type === 'http'
                          ? 'https://example.org/wl_status.json'
                          : 'wl_status.json'
                      }
                      onChange={(e) => updateChecker(index, { location: e.target.value })}
                    />
                  </Field>
                </Col>
                <Col xs={12} md={2}>
                  <Field label={t('pages.wl.settings.checkerEnabled')}>
                    <Switch
                      checked={checker.enabled}
                      onChange={(checked) => updateChecker(index, { enabled: checked })}
                    />
                  </Field>
                </Col>
                <Col xs={12} md={2}>
                  <Field label=" ">
                    <Popconfirm
                      title={t('pages.wl.settings.deleteChecker')}
                      onConfirm={() => removeChecker(index)}
                      disabled={Boolean(checker.builtin)}
                    >
                      <Button
                        danger
                        size="small"
                        icon={<DeleteOutlined aria-hidden />}
                        disabled={Boolean(checker.builtin)}
                      />
                    </Popconfirm>
                  </Field>
                </Col>
              </Row>
            </Card>
          ))}
        </Space>
      </Card>

      <Card size="small" title={t('pages.wl.settings.extraSourcesTitle')}>
        <Space direction="vertical" size={8} className="wl-tab-stack">
          <Typography.Text type="secondary">
            {t('pages.wl.settings.extraSourcesHint')}
          </Typography.Text>
          {draft.checker.extra_sources.map((source, index) => (
            <Card size="small" key={`${source.id}-${index}`} className="wl-item-card">
              <Row gutter={[12, 8]} align="top">
                <Col xs={12} md={4}>
                  <Field label={t('pages.wl.settings.extraSourceId')}>
                    <Input
                      value={source.id}
                      onChange={(e) => updateExtraSource(index, { id: e.target.value })}
                    />
                  </Field>
                </Col>
                <Col xs={24} md={16}>
                  <Field label={t('pages.wl.settings.extraSourceUrls')}>
                    <Input.TextArea
                      value={(source.urls || []).join('\n')}
                      autoSize={{ minRows: 1, maxRows: 5 }}
                      placeholder="https://example.org/whitelist.txt"
                      onChange={(e) =>
                        updateExtraSource(index, { urls: e.target.value.split('\n') })
                      }
                    />
                  </Field>
                </Col>
                <Col xs={12} md={2}>
                  <Field label={t('pages.wl.settings.checkerEnabled')}>
                    <Switch
                      checked={source.enabled}
                      onChange={(checked) => updateExtraSource(index, { enabled: checked })}
                    />
                  </Field>
                </Col>
                <Col xs={12} md={2}>
                  <Field label=" ">
                    <Button
                      danger
                      size="small"
                      icon={<DeleteOutlined aria-hidden />}
                      onClick={() => removeExtraSource(index)}
                    />
                  </Field>
                </Col>
              </Row>
            </Card>
          ))}
          <Button icon={<PlusOutlined aria-hidden />} onClick={addExtraSource}>
            {t('pages.wl.settings.addExtraSource')}
          </Button>
        </Space>
      </Card>

      <Card size="small" title={t('pages.wl.settings.checkerConfigTitle')}>
        <Row gutter={[12, 8]}>
          <Col xs={24} md={8}>
            <Field label={t('pages.wl.settings.xrayBin')}>
              <Input
                value={draft.checker.xray_bin}
                onChange={(e) => patchChecker({ xray_bin: e.target.value })}
              />
            </Field>
          </Col>
          <Col xs={24} md={8}>
            <Field label={t('pages.wl.settings.sourceHost')}>
              <Input
                value={draft.checker.source_host}
                onChange={(e) => patchChecker({ source_host: e.target.value })}
              />
            </Field>
          </Col>
          <Col xs={12} md={4}>
            <Field label={t('pages.wl.settings.minSpeed')}>
              <InputNumber
                className="wl-full-width"
                min={0}
                value={draft.checker.min_speed_mbps}
                onChange={(value) => patchChecker({ min_speed_mbps: Number(value ?? 0) })}
              />
            </Field>
          </Col>
          <Col xs={12} md={4}>
            <Field label={t('pages.wl.settings.maxServers')}>
              <InputNumber
                className="wl-full-width"
                min={1}
                max={200}
                value={draft.checker.max_servers}
                onChange={(value) => patchChecker({ max_servers: Number(value ?? 0) })}
              />
            </Field>
          </Col>
          <Col xs={12} md={4}>
            <Field label={t('pages.wl.settings.max204Test')}>
              <InputNumber
                className="wl-full-width"
                min={1}
                value={draft.checker.max_204_test}
                onChange={(value) => patchChecker({ max_204_test: Number(value ?? 0) })}
              />
            </Field>
          </Col>
          <Col xs={12} md={4}>
            <Field label={t('pages.wl.settings.payloadBytes')}>
              <InputNumber
                className="wl-full-width"
                min={0}
                value={draft.checker.payload_bytes}
                onChange={(value) => patchChecker({ payload_bytes: Number(value ?? 0) })}
              />
            </Field>
          </Col>
          <Col xs={12} md={4}>
            <Field label={t('pages.wl.settings.passCacheTtl')}>
              <InputNumber
                className="wl-full-width"
                min={0}
                value={draft.checker.pass_cache_ttl}
                onChange={(value) => patchChecker({ pass_cache_ttl: Number(value ?? 0) })}
              />
            </Field>
          </Col>
          <Col xs={12} md={4}>
            <Field label={t('pages.wl.settings.failCacheTtl')}>
              <InputNumber
                className="wl-full-width"
                min={0}
                value={draft.checker.fail_cache_ttl}
                onChange={(value) => patchChecker({ fail_cache_ttl: Number(value ?? 0) })}
              />
            </Field>
          </Col>
          <Col xs={12} md={4}>
            <Field label={t('pages.wl.settings.maxFreshCold')}>
              <InputNumber
                className="wl-full-width"
                min={0}
                value={draft.checker.max_fresh_cold}
                onChange={(value) => patchChecker({ max_fresh_cold: Number(value ?? 0) })}
              />
            </Field>
          </Col>
          <Col xs={12} md={4}>
            <Field label={t('pages.wl.settings.maxFreshWarm')}>
              <InputNumber
                className="wl-full-width"
                min={0}
                value={draft.checker.max_fresh_warm}
                onChange={(value) => patchChecker({ max_fresh_warm: Number(value ?? 0) })}
              />
            </Field>
          </Col>
          <Col xs={12} md={4}>
            <Field label={t('pages.wl.settings.targetAlivePool')}>
              <InputNumber
                className="wl-full-width"
                min={1}
                value={draft.checker.target_alive_pool}
                onChange={(value) => patchChecker({ target_alive_pool: Number(value ?? 0) })}
              />
            </Field>
          </Col>
          <Col xs={12} md={4}>
            <Field label={t('pages.wl.settings.batchSize')}>
              <InputNumber
                className="wl-full-width"
                min={1}
                value={draft.checker.batch_size}
                onChange={(value) => patchChecker({ batch_size: Number(value ?? 0) })}
              />
            </Field>
          </Col>
          <Col xs={12} md={4}>
            <Field label={t('pages.wl.settings.probeThreads')}>
              <InputNumber
                className="wl-full-width"
                min={1}
                value={draft.checker.probe_threads}
                onChange={(value) => patchChecker({ probe_threads: Number(value ?? 0) })}
              />
            </Field>
          </Col>
          <Col xs={12} md={4}>
            <Field label={t('pages.wl.settings.speedThreads')}>
              <InputNumber
                className="wl-full-width"
                min={1}
                value={draft.checker.speed_threads}
                onChange={(value) => patchChecker({ speed_threads: Number(value ?? 0) })}
              />
            </Field>
          </Col>
          <Col xs={12} md={4}>
            <Field label={t('pages.wl.settings.tcpWorkers')}>
              <InputNumber
                className="wl-full-width"
                min={1}
                value={draft.checker.tcp_workers}
                onChange={(value) => patchChecker({ tcp_workers: Number(value ?? 0) })}
              />
            </Field>
          </Col>
          <Col xs={12} md={4}>
            <Field label={t('pages.wl.settings.tcpTimeout')}>
              <InputNumber
                className="wl-full-width"
                min={0.1}
                step={0.1}
                value={draft.checker.tcp_timeout}
                onChange={(value) => patchChecker({ tcp_timeout: Number(value ?? 0) })}
              />
            </Field>
          </Col>
          <Col xs={24} md={8}>
            <Field label={t('pages.wl.settings.pushUrl')}>
              <Input
                value={draft.checker.push_url}
                placeholder="https://example.org/wl_push"
                onChange={(e) => patchChecker({ push_url: e.target.value })}
              />
            </Field>
          </Col>
          <Col xs={24} md={8}>
            <Field label={t('pages.wl.settings.pushToken')}>
              <Input
                value={draft.checker.push_token}
                onChange={(e) => patchChecker({ push_token: e.target.value })}
              />
            </Field>
          </Col>
          <Col xs={12} md={4}>
            <Field label={t('pages.wl.settings.pushTimeout')}>
              <InputNumber
                className="wl-full-width"
                min={1}
                value={draft.checker.push_timeout}
                onChange={(value) => patchChecker({ push_timeout: Number(value ?? 0) })}
              />
            </Field>
          </Col>
          <Col xs={12} md={4}>
            <Field label={t('pages.wl.settings.useIndex')} hint={t('pages.wl.settings.useIndexHint')}>
              <Switch
                checked={draft.checker.use_index}
                onChange={(checked) => patchChecker({ use_index: checked })}
              />
            </Field>
          </Col>
          <Col xs={24} md={12}>
            <Field label={t('pages.wl.settings.v2whitelistUrl')}>
              <Input
                value={draft.checker.v2whitelist_url}
                disabled={!draft.checker.use_index}
                onChange={(e) => patchChecker({ v2whitelist_url: e.target.value })}
              />
            </Field>
          </Col>
          <Col xs={24} md={12}>
            <Field
              label={t('pages.wl.settings.whitelistSourceIds')}
              hint={t('pages.wl.settings.whitelistSourceIdsHint')}
            >
              <Select
                className="wl-full-width"
                mode="tags"
                value={draft.checker.whitelist_source_ids}
                options={draft.checker.extra_sources.map((s) => ({
                  value: s.id,
                  label: s.id,
                }))}
                onChange={(values) => patchChecker({ whitelist_source_ids: values })}
              />
            </Field>
          </Col>
          <Col xs={24} md={12}>
            <Field
              label={t('pages.wl.settings.priorityOrder')}
              hint={t('pages.wl.settings.priorityOrderHint')}
            >
              <Input.TextArea
                rows={4}
                value={(draft.checker.priority_order || []).join('\n')}
                onChange={(e) =>
                  patchChecker({ priority_order: e.target.value.split('\n') })
                }
              />
            </Field>
          </Col>
        </Row>
      </Card>
    </Space>
  ) : (
    <Alert type="info" showIcon message={t('pages.wl.settings.noConfig')} />
  );

  const priorityTab = draft ? (
    <Space direction="vertical" size={12} className="wl-tab-stack">
      <Card size="small" title={t('pages.wl.priority.title')}>
        <Row gutter={[12, 8]} align="middle">
          <Col xs={24} md={8}>
            <Field label={t('pages.wl.priority.defaultPreset')}>
              <Select
                className="wl-full-width"
                value={draft.priority.defaultPreset}
                options={presetOptions}
                onChange={(value) =>
                  patchDraft((current) => ({
                    ...current,
                    priority: { ...current.priority, defaultPreset: value },
                  }))
                }
              />
            </Field>
          </Col>
          <Col xs={24} md={8}>
            <Field label={t('pages.wl.priority.allowQueryPreset')}>
              <Switch
                checked={draft.priority.allowQueryPreset}
                onChange={(checked) =>
                  patchDraft((current) => ({
                    ...current,
                    priority: { ...current.priority, allowQueryPreset: checked },
                  }))
                }
              />
            </Field>
          </Col>
        </Row>
        <Divider className="wl-divider" />
        <Typography.Text type="secondary">{t('pages.wl.priority.weightHint')}</Typography.Text>
        <Space direction="vertical" size={8} className="wl-tab-stack">
          {draft.priority.presets.map((preset, index) => (
            <Card
              size="small"
              key={`${preset.id}-${index}`}
              className="wl-item-card"
              title={
                <Space size={8}>
                  <span>{preset.name || preset.id}</span>
                  {draft.priority.defaultPreset === preset.id ? (
                    <Tag color="blue">{t('pages.wl.priority.defaultBadge')}</Tag>
                  ) : null}
                </Space>
              }
            >
              <Row gutter={[12, 8]}>
                <Col xs={24} md={5}>
                  <Field label={t('pages.wl.priority.name')}>
                    <Input
                      value={preset.name}
                      onChange={(e) => updatePreset(index, { name: e.target.value })}
                    />
                  </Field>
                </Col>
                <Col xs={12} md={3}>
                  <Field label={t('pages.wl.priority.ping')}>
                    <InputNumber
                      className="wl-full-width"
                      min={0}
                      value={preset.weights.ping}
                      onChange={(value) =>
                        updatePreset(index, {
                          weights: { ...preset.weights, ping: Number(value ?? 0) },
                        })
                      }
                    />
                  </Field>
                </Col>
                <Col xs={12} md={3}>
                  <Field label={t('pages.wl.priority.country')}>
                    <InputNumber
                      className="wl-full-width"
                      min={0}
                      value={preset.weights.country}
                      onChange={(value) =>
                        updatePreset(index, {
                          weights: { ...preset.weights, country: Number(value ?? 0) },
                        })
                      }
                    />
                  </Field>
                </Col>
                <Col xs={12} md={3}>
                  <Field label={t('pages.wl.priority.speed')}>
                    <InputNumber
                      className="wl-full-width"
                      min={0}
                      value={preset.weights.speed}
                      onChange={(value) =>
                        updatePreset(index, {
                          weights: { ...preset.weights, speed: Number(value ?? 0) },
                        })
                      }
                    />
                  </Field>
                </Col>
                <Col xs={12} md={3}>
                  <Field label={t('pages.wl.priority.maxServers')}>
                    <InputNumber
                      className="wl-full-width"
                      min={0}
                      max={200}
                      value={preset.maxServers}
                      onChange={(value) =>
                        updatePreset(index, { maxServers: Number(value ?? 0) })
                      }
                    />
                  </Field>
                </Col>
                <Col xs={24} md={5}>
                  <Field
                    label={t('pages.wl.priority.countries')}
                    hint={t('pages.wl.priority.countriesHint')}
                  >
                    <Select
                      className="wl-full-width"
                      mode="tags"
                      value={preset.countries}
                      options={COUNTRY_OPTIONS}
                      tokenSeparators={[',', ' ']}
                      onChange={(values) =>
                        updatePreset(index, {
                          countries: values.map((v) => v.trim().toUpperCase()).filter(Boolean),
                        })
                      }
                    />
                  </Field>
                </Col>
                <Col xs={24} md={2}>
                  <Field label=" ">
                    <Popconfirm
                      title={t('pages.wl.priority.removePreset')}
                      onConfirm={() => removePreset(index)}
                      disabled={draft.priority.presets.length <= 1}
                    >
                      <Button
                        danger
                        size="small"
                        icon={<DeleteOutlined aria-hidden />}
                        disabled={draft.priority.presets.length <= 1}
                      />
                    </Popconfirm>
                  </Field>
                </Col>
              </Row>
            </Card>
          ))}
        </Space>
        <Button icon={<PlusOutlined aria-hidden />} onClick={addPreset}>
          {t('pages.wl.priority.addPreset')}
        </Button>
      </Card>
    </Space>
  ) : (
    <Alert type="info" showIcon message={t('pages.wl.settings.noConfig')} />
  );

  const usersColumns: TableColumnsType<WlClient> = [
    {
      title: t('pages.wl.users.email'),
      key: 'email',
      render: (_v, row) => (
        <Space direction="vertical" size={0}>
          <Typography.Text strong>{row.email || row.subId}</Typography.Text>
          {row.email ? (
            <Typography.Text type="secondary" className="wl-small-text">
              {row.subId}
            </Typography.Text>
          ) : null}
        </Space>
      ),
    },
    {
      title: t('pages.wl.users.active'),
      dataIndex: 'enable',
      key: 'enable',
      width: 100,
      render: (enabled: boolean) =>
        enabled ? (
          <Tag color="green">{t('pages.wl.users.yes')}</Tag>
        ) : (
          <Tag>{t('pages.wl.users.no')}</Tag>
        ),
    },
    {
      title: t('pages.wl.users.wl'),
      key: 'wl',
      width: 120,
      render: (_v, row) => {
        const setting: WlUserSetting = {
          wlEnabled: row.wlEnabled,
          preset: row.preset ?? '',
        };
        return (
          <Switch
            checked={row.wlEnabled}
            onChange={(checked) => setUser(row.subId, setting, { wlEnabled: checked })}
          />
        );
      },
    },
    {
      title: t('pages.wl.users.preset'),
      key: 'preset',
      width: 240,
      render: (_v, row) => {
        const setting: WlUserSetting = {
          wlEnabled: row.wlEnabled,
          preset: row.preset ?? '',
        };
        return (
          <Select
            className="wl-full-width"
            value={row.preset ?? ''}
            options={[
              { value: '', label: `${t('pages.wl.users.defaultPreset')} (${presetName(draft?.priority.defaultPreset)})` },
              ...presetOptions,
            ]}
            onChange={(value) => setUser(row.subId, setting, { preset: value })}
          />
        );
      },
    },
  ];

  const usersTab = draft ? (
    <Space direction="vertical" size={12} className="wl-tab-stack">
      <Card size="small">
        <Space direction="vertical" size={4}>
          <Space size={12} align="center">
            <Typography.Text strong>{t('pages.wl.users.defaultEnabled')}</Typography.Text>
            <Switch
              checked={draft.defaultEnabled}
              onChange={(checked) => patchDraft((current) => ({ ...current, defaultEnabled: checked }))}
            />
          </Space>
          <Typography.Text type="secondary">{t('pages.wl.users.defaultEnabledHint')}</Typography.Text>
        </Space>
      </Card>
      {clientRows.length === 0 ? (
        <Alert
          type="info"
          showIcon
          message={t('pages.wl.users.noUsers')}
          description={t('pages.wl.users.noUsersHint')}
        />
      ) : (
        <Card size="small">
          <Table<WlClient>
            rowKey="subId"
            columns={usersColumns}
            dataSource={clientRows}
            pagination={{ pageSize: 20, hideOnSinglePage: true }}
            size="small"
          />
        </Card>
      )}
    </Space>
  ) : (
    <Alert type="info" showIcon message={t('pages.wl.settings.noConfig')} />
  );

  const usageUserColumns: TableColumnsType<(typeof usageUserRows)[number]> = [
    {
      title: t('pages.wl.users.email'),
      key: 'email',
      render: (_v, row) => (
        <Space direction="vertical" size={0}>
          <Typography.Text strong>{row.email || row.subId}</Typography.Text>
          <Typography.Text type="secondary" className="wl-small-text">
            {row.subId}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: t('pages.wl.usage.totalRequests'),
      dataIndex: 'requests',
      key: 'requests',
      width: 110,
      align: 'right',
    },
    {
      title: t('pages.wl.usage.wlRequests'),
      dataIndex: 'wlRequests',
      key: 'wlRequests',
      width: 110,
      align: 'right',
    },
    {
      title: t('pages.wl.usage.lastRequest'),
      dataIndex: 'lastRequestAt',
      key: 'lastRequestAt',
      width: 180,
      render: (v: string) => fmtTime(v),
    },
    {
      title: t('pages.wl.usage.lastWl'),
      key: 'lastWl',
      width: 200,
      render: (_v, row) =>
        row.lastWlAt ? (
          <Space size={4} wrap>
            <span>{fmtTime(row.lastWlAt)}</span>
            <Tag color="blue">{row.lastWlCount}</Tag>
          </Space>
        ) : (
          '—'
        ),
    },
    {
      title: t('pages.wl.usage.lastPreset'),
      key: 'lastPreset',
      width: 130,
      render: (_v, row) => (row.lastPreset ? presetName(row.lastPreset) : '—'),
    },
    {
      title: t('pages.wl.usage.lastIp'),
      dataIndex: 'lastIp',
      key: 'lastIp',
      width: 150,
      render: (v: string) => (v ? <Typography.Text code>{v}</Typography.Text> : '—'),
    },
    {
      title: t('pages.wl.usage.lastUserAgent'),
      dataIndex: 'lastUserAgent',
      key: 'lastUserAgent',
      ellipsis: true,
      render: (v: string) =>
        v ? (
          <Tooltip title={v}>
            <Typography.Text>{v}</Typography.Text>
          </Tooltip>
        ) : (
          '—'
        ),
    },
  ];

  const usageEventColumns: TableColumnsType<WlUsageEvent> = [
    {
      title: t('pages.wl.usage.eventTime'),
      dataIndex: 'at',
      key: 'at',
      width: 180,
      render: (v: string) => fmtTime(v),
    },
    {
      title: t('pages.wl.usage.eventUser'),
      key: 'user',
      width: 220,
      render: (_v, row) => (
        <Space direction="vertical" size={0}>
          <Typography.Text>{row.email || row.subId}</Typography.Text>
          {row.email ? (
            <Typography.Text type="secondary" className="wl-small-text">
              {row.subId}
            </Typography.Text>
          ) : null}
        </Space>
      ),
    },
    {
      title: t('pages.wl.usage.eventWl'),
      key: 'wl',
      width: 160,
      render: (_v, row) =>
        row.wl ? (
          <Space size={4}>
            <Tag color="green">{t('pages.wl.usage.eventWl')}</Tag>
            <Tag color="blue">{row.count}</Tag>
            {row.preset ? <Tag>{presetName(row.preset)}</Tag> : null}
          </Space>
        ) : (
          <Tag>{t('pages.wl.usage.eventBase')}</Tag>
        ),
    },
    {
      title: t('pages.wl.usage.eventFormat'),
      dataIndex: 'format',
      key: 'format',
      width: 90,
      render: (v: string) => v || '—',
    },
    {
      title: t('pages.wl.usage.eventIp'),
      dataIndex: 'ip',
      key: 'ip',
      width: 150,
      render: (v: string) => (v ? <Typography.Text code>{v}</Typography.Text> : '—'),
    },
    {
      title: t('pages.wl.usage.eventUserAgent'),
      dataIndex: 'userAgent',
      key: 'userAgent',
      ellipsis: true,
      render: (v: string) =>
        v ? (
          <Tooltip title={v}>
            <Typography.Text>{v}</Typography.Text>
          </Tooltip>
        ) : (
          '—'
        ),
    },
  ];

  const usageTab = (
    <>
      {usageUserRows.length === 0 && usageEvents.length === 0 ? (
        <Alert
          type="info"
          showIcon
          message={t('pages.wl.usage.noUsage')}
          description={t('pages.wl.usage.noUsageHint')}
        />
      ) : (
        <Space direction="vertical" size={12} className="wl-tab-stack">
          <Row gutter={[12, 12]}>
            <Col xs={12} md={6}>
              <Card size="small">
                <Statistic title={t('pages.wl.usage.totalRequests')} value={totalRequests} />
              </Card>
            </Col>
            <Col xs={12} md={6}>
              <Card size="small">
                <Statistic title={t('pages.wl.usage.wlRequests')} value={totalWLRequests} />
              </Card>
            </Col>
            <Col xs={12} md={6}>
              <Card size="small">
                <Statistic title={t('pages.wl.usage.uniqueUsers')} value={usageUserRows.length} />
              </Card>
            </Col>
            <Col xs={12} md={6}>
              <Card size="small">
                <Statistic title={t('pages.wl.usage.events')} value={usageEvents.length} />
              </Card>
            </Col>
          </Row>
          <Card size="small" title={t('pages.wl.usage.usersTable')}>
            <Table
              rowKey="subId"
              columns={usageUserColumns}
              dataSource={usageUserRows}
              pagination={{ pageSize: 20, hideOnSinglePage: true }}
              size="small"
              scroll={{ x: 1200 }}
              locale={{ emptyText: t('noData') }}
            />
          </Card>
          <Card size="small" title={t('pages.wl.usage.eventsTable')}>
            <Table
              rowKey={(row) => `${row.at}-${row.subId}-${row.wl}`}
              columns={usageEventColumns}
              dataSource={usageEvents}
              pagination={{ pageSize: 20, hideOnSinglePage: true }}
              size="small"
              scroll={{ x: 1200 }}
              locale={{ emptyText: t('noData') }}
            />
          </Card>
        </Space>
      )}
    </>
  );

  return (
    <ConfigProvider theme={antdThemeConfig}>
      {messageContextHolder}
      <Layout className={pageClass}>
        <AppSidebar />
        <Layout className="content-shell">
          <Layout.Content id="content-layout" className="content-area">
            <Spin aria-live="off" spinning={isLoading} delay={200} description={t('loading')}>
              {isLoading ? (
                <div className="loading-spacer" />
              ) : error ? (
                <Result
                  status="error"
                  title={t('somethingWentWrong')}
                  subTitle={(error as Error).message}
                  extra={
                    <Button type="primary" loading={isFetching} onClick={() => refetch()}>
                      {t('refresh')}
                    </Button>
                  }
                />
              ) : (
                <>
                  <div className="wl-header">
                    <div>
                      <Typography.Title level={3} className="wl-title">
                        <SafetyCertificateOutlined aria-hidden /> {t('pages.wl.title')}
                      </Typography.Title>
                      <Typography.Text type="secondary">{t('pages.wl.subtitle')}</Typography.Text>
                    </div>
                    <Space wrap>
                      {dirty ? <Tag color="orange">{t('pages.wl.settings.unsaved')}</Tag> : null}
                      <Tag icon={<GlobalOutlined aria-hidden />} color="default">
                        {data?.statusDir || '—'}
                      </Tag>
                      {draft ? (
                        <>
                          <Button
                            icon={<SaveOutlined aria-hidden />}
                            type="primary"
                            loading={saving}
                            onClick={handleSave}
                          >
                            {t('pages.wl.settings.save')}
                          </Button>
                          <Button
                            icon={<UndoOutlined aria-hidden />}
                            disabled={!dirty}
                            onClick={handleReset}
                          >
                            {t('pages.wl.settings.reset')}
                          </Button>
                        </>
                      ) : null}
                      <Select aria-label={t('pages.wl.rescan.source')} value={scanSource} onChange={setScanSource}
                        disabled={startingScan || scan.data?.state === 'running'}
                        options={['all', 'home', 'reserve'].map(value => ({ value, label: t(value === 'all' ? 'pages.wl.rescan.all' : 'pages.wl.sources.' + value) }))} />
                      <Button onClick={startScan} disabled={scan.isError || !scan.data} loading={startingScan || scan.data?.state === 'running'}>
                        {t('pages.wl.rescan.button')}
                      </Button>
                      <span role="status">{scan.isError ? t('pages.wl.rescan.unavailable') :
                        scan.data && scan.data.state !== 'idle' ? t('pages.wl.rescan.' + scan.data.state, { count: scan.data.count }) : ''}</span>
                      <Button
                        icon={<ReloadOutlined aria-hidden />}
                        loading={isFetching}
                        onClick={() => refetch()}
                      >
                        {t('refresh')}
                      </Button>
                    </Space>
                  </div>

                  <Tabs
                    activeKey={tab}
                    onChange={setTab}
                    className="wl-tabs"
                    items={[
                      {
                        key: 'overview',
                        label: (
                          <Space size={6}>
                            <SafetyCertificateOutlined aria-hidden />
                            {t('pages.wl.tabs.overview')}
                          </Space>
                        ),
                        children: overviewTab,
                      },
                      {
                        key: 'settings',
                        label: (
                          <Space size={6}>
                            <SettingOutlined aria-hidden />
                            {t('pages.wl.tabs.settings')}
                          </Space>
                        ),
                        children: settingsTab,
                      },
                      {
                        key: 'priority',
                        label: (
                          <Space size={6}>
                            <ThunderboltOutlined aria-hidden />
                            {t('pages.wl.tabs.priority')}
                          </Space>
                        ),
                        children: priorityTab,
                      },
                      {
                        key: 'users',
                        label: (
                          <Space size={6}>
                            <TeamOutlined aria-hidden />
                            {t('pages.wl.tabs.users')}
                          </Space>
                        ),
                        children: usersTab,
                      },
                      {
                        key: 'usage',
                        label: (
                          <Space size={6}>
                            <BarChartOutlined aria-hidden />
                            {t('pages.wl.tabs.usage')}
                          </Space>
                        ),
                        children: usageTab,
                      },
                    ]}
                  />
                </>
              )}
            </Spin>
          </Layout.Content>
        </Layout>
      </Layout>
    </ConfigProvider>
  );
}
