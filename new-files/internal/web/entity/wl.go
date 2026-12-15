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
	TitleKey   string     `json:"titleKey"`
	Path       string     `json:"path"`
	Available  bool       `json:"available"`
	Error      string     `json:"error,omitempty"`
	Result     string     `json:"result,omitempty"`
	SourceHost string     `json:"sourceHost,omitempty"`
	UpdatedAt  string     `json:"updatedAt,omitempty"`
	PushedAt   string     `json:"pushedAt,omitempty"`
	Count      int        `json:"count"`
	Servers    []WlServer `json:"servers"`
}

// WlOverview powers the White Lists panel tab. It is read straight from the
// checker state files and never changes the database or Xray configuration.
type WlOverview struct {
	GeneratedAt        string         `json:"generatedAt"`
	StatusDir          string         `json:"statusDir"`
	Sources            []WlSource     `json:"sources"`
	Freshness          map[string]any `json:"freshness,omitempty"`
	FreshnessAvailable bool           `json:"freshnessAvailable"`
}
