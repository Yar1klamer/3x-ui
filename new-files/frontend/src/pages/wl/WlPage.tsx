import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  Button,
  Card,
  Col,
  ConfigProvider,
  Layout,
  Result,
  Row,
  Segmented,
  Space,
  Spin,
  Statistic,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import type { TableColumnsType } from 'antd';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CopyOutlined,
  ExclamationCircleOutlined,
  GlobalOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  ThunderboltOutlined,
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
  titleKey: string;
  path: string;
  available: boolean;
  error?: string;
  result?: string;
  sourceHost?: string;
  updatedAt?: string;
  pushedAt?: string;
  count: number;
  servers: WlServer[];
};

type WlOverview = {
  generatedAt: string;
  statusDir: string;
  sources: WlSource[];
  freshness?: Record<string, unknown>;
  freshnessAvailable: boolean;
};

type WlRow = WlServer & {
  key: string;
  sources: string[];
};

type Filter = 'all' | 'home' | 'reserve';

const STALE_AFTER_SECONDS = 45 * 60;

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

export default function WlPage() {
  usePageTitle();
  const { t } = useTranslation();
  const [messageApi, messageContextHolder] = message.useMessage();
  const { isDark, isUltra, antdThemeConfig } = useTheme();
  const [filter, setFilter] = useState<Filter>('all');

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['wl', 'servers'],
    queryFn: fetchOverview,
    refetchInterval: 30_000,
    retry: false,
  });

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

  const sourceCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const source of sources) counts[source.id] = source.servers?.length ?? 0;
    return counts;
  }, [sources]);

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
  const client = freshness?.client;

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
              <Typography.Text strong>{withoutFlag(row.label) || `${row.host}:${row.port}`}</Typography.Text>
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
        width: 100,
        render: (v: boolean) =>
          v ? (
            <Tag color="gold">{t('pages.wl.table.cacheHit')}</Tag>
          ) : (
            <Tag color="green">{t('pages.wl.table.cacheMiss')}</Tag>
          ),
      },
      {
        title: t('pages.wl.table.source'),
        key: 'sources',
        width: 150,
        render: (_v, row) => (
          <Space size={4} wrap>
            {row.sources.map((id) => (
              <Tag key={id} color={id === 'home' ? 'geekblue' : 'cyan'}>
                {t(`pages.wl.sources.${id}`)}
              </Tag>
            ))}
          </Space>
        ),
      },
      {
        title: t('pages.wl.table.link'),
        key: 'link',
        width: 118,
        render: (_v, row) =>
          row.uri ? (
            <Space size={4}>
              <Tooltip title={t('pages.wl.table.copyLink')}>
                <Button
                  size="small"
                  icon={<CopyOutlined aria-hidden />}
                  onClick={() => copyText(row.uri || '', t('copied'))}
                >
                  {t('copy')}
                </Button>
              </Tooltip>
            </Space>
          ) : (
            <Typography.Text type="secondary">{t('pages.wl.table.noLink')}</Typography.Text>
          ),
      },
    ],
    [copyText, t],
  );

  const pageClass = useMemo(() => {
    const classes = ['wl-page'];
    if (isDark) classes.push('is-dark');
    if (isUltra) classes.push('is-ultra');
    return classes.join(' ');
  }, [isDark, isUltra]);

  const filterOptions = [
    { label: `${t('pages.wl.filter.all')} (${uniqueRows.length})`, value: 'all' },
    { label: `${t('pages.wl.sources.home')} (${sourceCounts.home ?? 0})`, value: 'home' },
    { label: `${t('pages.wl.sources.reserve')} (${sourceCounts.reserve ?? 0})`, value: 'reserve' },
  ];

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
                      <Tag icon={<GlobalOutlined aria-hidden />} color="default">
                        {data?.statusDir || '—'}
                      </Tag>
                      <Button
                        icon={<ReloadOutlined aria-hidden />}
                        loading={isFetching}
                        onClick={() => refetch()}
                      >
                        {t('refresh')}
                      </Button>
                    </Space>
                  </div>

                  {data?.freshnessAvailable && publication ? (
                    <Alert
                      className="wl-freshness-alert"
                      type={pubStale ? 'warning' : 'success'}
                      showIcon
                      icon={pubStale ? <ExclamationCircleOutlined aria-hidden /> : <CheckCircleOutlined aria-hidden />}
                      message={
                        <Space wrap size={8}>
                          <span>{t('pages.wl.freshness.title')}</span>
                          <Tag color={pubStale ? 'orange' : 'green'}>
                            {pubStale
                              ? t('pages.wl.freshness.stale')
                              : t('pages.wl.freshness.fresh')}
                          </Tag>
                          {pubAge !== undefined ? (
                            <Typography.Text type="secondary">
                              {t('pages.wl.freshness.age')}: {Math.round(pubAge / 60)} {t('pages.wl.freshness.min')}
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
                              {t('pages.wl.freshness.homeLastSeen')}:{' '}
                              {fmtTime(homeLastSeen.last_success_at_utc)}
                            </span>
                          ) : null}
                          {client && typeof client.checked_at_utc === 'string' ? (
                            <span>
                              {t('pages.wl.freshness.client')}: {fmtTime(client.checked_at_utc)}
                              {typeof client.wl_count === 'number'
                                ? ` (${client.wl_count} WL / ${typeof client.base_count === 'number' ? client.base_count : 0})`
                                : ''}
                            </span>
                          ) : null}
                        </Space>
                      }
                    />
                  ) : null}

                  <Row gutter={[16, 12]} className="wl-summary-row">
                    <Col xs={12} md={6}>
                      <Card size="small" className="summary-card">
                        <Statistic
                          title={t('pages.wl.summary.unique')}
                          value={uniqueRows.length}
                          prefix={<SafetyCertificateOutlined aria-hidden />}
                        />
                      </Card>
                    </Col>
                    {(['home', 'reserve'] as const).map((id) => {
                      const src = sourceById.get(id);
                      return (
                        <Col xs={12} md={6} key={id}>
                          <Card size="small" className="summary-card">
                            <Statistic
                              title={t(`pages.wl.sources.${id}`)}
                              value={src?.available ? src.servers?.length ?? 0 : '—'}
                              prefix={<ThunderboltOutlined aria-hidden />}
                            />
                            <Typography.Text type="secondary" className="wl-summary-note">
                              {src?.available
                                ? `${t('pages.wl.summary.updated')}: ${fmtTime(src.updatedAt || src.pushedAt)}`
                                : t('pages.wl.summary.unavailable')}
                            </Typography.Text>
                          </Card>
                        </Col>
                      );
                    })}
                    <Col xs={12} md={6}>
                      <Card size="small" className="summary-card">
                        <Statistic
                          title={t('pages.wl.summary.freshness')}
                          value={pubResult ? pubResult.toUpperCase() : '—'}
                          prefix={<ClockCircleOutlined aria-hidden />}
                          valueStyle={{ color: pubStale ? '#faad14' : undefined }}
                        />
                        <Typography.Text type="secondary" className="wl-summary-note">
                          {pubAge !== undefined
                            ? `${t('pages.wl.freshness.age')}: ${Math.round(pubAge / 60)} ${t('pages.wl.freshness.min')}`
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
                          onChange={(v) => setFilter(v as Filter)}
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
              )}
            </Spin>
          </Layout.Content>
        </Layout>
      </Layout>
    </ConfigProvider>
  );
}
