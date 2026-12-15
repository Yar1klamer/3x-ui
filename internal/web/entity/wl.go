package entity

// WlServer is one white-list proxy selected by a checker.
type WlServer struct {
	Label     string  `json:"label"`
	Host      string  `json:"host"`
	Port      int     `json:"port"`
	Net       string  `json:"net"`
	Sec       string  `json:"sec"`
	ExitISO   string  `json:"exitIso"`
	TcpMs     float64 `json:"tcpMs"`
	TtfbMs    float64 `json:"ttfbMs"`
	SpeedMbps float64 `json:"speedMbps"`
	FromCache bool    `json:"fromCache"`
	URI       string  `json:"uri,omitempty"`
}

// WlSource is the last published status of one checker.
type WlSource struct {
	ID         string     `json:"id"`
	Title      string     `json:"title,omitempty"`
	TitleKey   string     `json:"titleKey"`
	Type       string     `json:"type,omitempty"`
	Location   string     `json:"location,omitempty"`
	Path       string     `json:"path"`
	Enabled    bool       `json:"enabled"`
	Builtin    bool       `json:"builtin,omitempty"`
	Available  bool       `json:"available"`
	Error      string     `json:"error,omitempty"`
	Result     string     `json:"result,omitempty"`
	SourceHost string     `json:"sourceHost,omitempty"`
	UpdatedAt  string     `json:"updatedAt,omitempty"`
	PushedAt   string     `json:"pushedAt,omitempty"`
	Count      int        `json:"count"`
	Servers    []WlServer `json:"servers"`
}

// WlCheckerSource is a checker whose status file or URL is shown in the panel.
type WlCheckerSource struct {
	ID       string `json:"id"`
	Title    string `json:"title,omitempty"`
	TitleKey string `json:"titleKey,omitempty"`
	Type     string `json:"type"`
	Location string `json:"location"`
	Enabled  bool   `json:"enabled"`
	Builtin  bool   `json:"builtin,omitempty"`
}

// WlExtraSource is one custom white-list subscription checked by wl-checker.
type WlExtraSource struct {
	ID      string   `json:"id"`
	URLs    []string `json:"urls"`
	Enabled bool     `json:"enabled"`
}

// WlCheckerSettings mirrors wl-checker's Config fields so the panel can write
// checker_config.json in the exact shape the Python checker accepts.
type WlCheckerSettings struct {
	StateDir           string          `json:"state_dir,omitempty"`
	XrayBin            string          `json:"xray_bin"`
	SourceHost         string          `json:"source_host"`
	MinSpeedMbps       float64         `json:"min_speed_mbps"`
	MaxServers         int             `json:"max_servers"`
	Max204Test         int             `json:"max_204_test"`
	PayloadBytes       int             `json:"payload_bytes"`
	PassCacheTTL       int             `json:"pass_cache_ttl"`
	FailCacheTTL       int             `json:"fail_cache_ttl"`
	MaxFreshCold       int             `json:"max_fresh_cold"`
	MaxFreshWarm       int             `json:"max_fresh_warm"`
	TargetAlivePool    int             `json:"target_alive_pool"`
	BatchSize          int             `json:"batch_size"`
	ProbeThreads       int             `json:"probe_threads"`
	SpeedThreads       int             `json:"speed_threads"`
	TCPWorkers         int             `json:"tcp_workers"`
	TCPTimeout         float64         `json:"tcp_timeout"`
	V2WhitelistURL     string          `json:"v2whitelist_url"`
	ExtraSources       []WlExtraSource `json:"extra_sources"`
	PriorityOrder      []string        `json:"priority_order"`
	PushURL            string          `json:"push_url"`
	PushToken          string          `json:"push_token"`
	PushTimeout        int             `json:"push_timeout"`
	UseIndex           bool            `json:"use_index"`
	WhitelistSourceIDs []string        `json:"whitelist_source_ids"`
}

// WlPriorityWeights are relative weights for the subscription ranking preset.
type WlPriorityWeights struct {
	Ping    float64 `json:"ping"`
	Country float64 `json:"country"`
	Speed   float64 `json:"speed"`
}

// WlPriorityPreset is a named way to combine ping, country and speed.
type WlPriorityPreset struct {
	ID         string            `json:"id"`
	Name       string            `json:"name"`
	Weights    WlPriorityWeights `json:"weights"`
	Countries  []string          `json:"countries"`
	MaxServers int               `json:"maxServers"`
}

// WlPriorityConfig holds the selectable ranking presets.
type WlPriorityConfig struct {
	DefaultPreset    string             `json:"defaultPreset"`
	AllowQueryPreset bool               `json:"allowQueryPreset"`
	Presets          []WlPriorityPreset `json:"presets"`
}

// WlUserSetting controls white lists for one subscription id.
type WlUserSetting struct {
	WLEnabled bool   `json:"wlEnabled"`
	Preset    string `json:"preset,omitempty"`
}

// WlPanelSettings is persisted as panel-settings.json in the WL status dir.
type WlPanelSettings struct {
	Version        int                      `json:"version"`
	UpdatedAt      string                   `json:"updatedAt,omitempty"`
	DefaultEnabled bool                     `json:"defaultEnabled"`
	Checkers       []WlCheckerSource        `json:"checkers"`
	Checker        WlCheckerSettings        `json:"checker"`
	Priority       WlPriorityConfig         `json:"priority"`
	Users          map[string]WlUserSetting `json:"users"`
}

// WlClient is one panel client that can receive white lists in its subscription.
type WlClient struct {
	SubID     string `json:"subId"`
	Email     string `json:"email"`
	Enable    bool   `json:"enable"`
	WLEnabled bool   `json:"wlEnabled"`
	Preset    string `json:"preset,omitempty"`
}

// WlUsageUser aggregates subscription fetches for one subId.
type WlUsageUser struct {
	Email         string `json:"email,omitempty"`
	Requests      int    `json:"requests"`
	WLRequests    int    `json:"wlRequests"`
	LastRequestAt string `json:"lastRequestAt,omitempty"`
	LastWLAt      string `json:"lastWlAt,omitempty"`
	LastWLCount   int    `json:"lastWlCount"`
	LastPreset    string `json:"lastPreset,omitempty"`
	LastIP        string `json:"lastIp,omitempty"`
	LastUserAgent string `json:"lastUserAgent,omitempty"`
}

// WlUsageEvent is one subscription fetch (with or without white lists).
type WlUsageEvent struct {
	At        string `json:"at"`
	SubID     string `json:"subId"`
	Email     string `json:"email,omitempty"`
	WL        bool   `json:"wl"`
	Count     int    `json:"count"`
	Preset    string `json:"preset,omitempty"`
	Format    string `json:"format,omitempty"`
	IP        string `json:"ip,omitempty"`
	UserAgent string `json:"userAgent,omitempty"`
}

// WlUsage is the persisted delivery log for the White Lists tab.
type WlUsage struct {
	UpdatedAt string                 `json:"updatedAt,omitempty"`
	Users     map[string]WlUsageUser `json:"users"`
	Events    []WlUsageEvent         `json:"events"`
}

// WlOverview powers the White Lists panel tab.
type WlOverview struct {
	GeneratedAt        string           `json:"generatedAt"`
	StatusDir          string           `json:"statusDir"`
	Sources            []WlSource       `json:"sources"`
	Freshness          map[string]any   `json:"freshness,omitempty"`
	FreshnessAvailable bool             `json:"freshnessAvailable"`
	Config             *WlPanelSettings `json:"config,omitempty"`
	Clients            []WlClient       `json:"clients,omitempty"`
	Usage              *WlUsage         `json:"usage,omitempty"`
	SettingsError      string           `json:"settingsError,omitempty"`
}
