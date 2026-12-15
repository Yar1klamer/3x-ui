package service

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/web/entity"
)

const (
	defaultWlStatusDir  = "/var/lib/wl-sub"
	maxWlStatusFileSize = 8 << 20
)

// WlService reads white-list checker state, stores panel-side WL settings and
// enriches subscriptions with ranked white-list profiles.
type WlService struct{}

// WlStatusDir returns the directory with the checker state files. Operators can
// override it with XUI_WL_STATUS_DIR (used by tests and alternative layouts).
func (s *WlService) WlStatusDir() string {
	if dir := strings.TrimSpace(os.Getenv("XUI_WL_STATUS_DIR")); dir != "" {
		return dir
	}
	return defaultWlStatusDir
}

type wlSourceSpec struct {
	id       string
	titleKey string
	file     string
}

var wlSourceSpecs = []wlSourceSpec{
	{id: "home", titleKey: "pages.wl.sources.home", file: "wl_remote_status.json"},
	{id: "reserve", titleKey: "pages.wl.sources.reserve", file: "wl_status.json"},
}

// GetOverview reads the configured checker snapshots plus settings, clients and
// usage. Missing or malformed snapshot files are reported per source instead of
// failing the whole endpoint, so the tab still shows whatever is available.
func (s *WlService) GetOverview() (*entity.WlOverview, error) {
	dir := s.WlStatusDir()
	settings, settingsErr := s.loadSettings()
	if settingsErr != nil {
		settings = s.defaultSettings()
	}
	overview := &entity.WlOverview{
		GeneratedAt: time.Now().UTC().Format(time.RFC3339),
		StatusDir:   dir,
		Sources:     make([]entity.WlSource, 0, len(settings.Checkers)),
		Config:      &settings,
		SettingsError: func() string {
			if settingsErr != nil {
				return settingsErr.Error()
			}
			return ""
		}(),
	}

	for _, cfg := range settings.Checkers {
		if strings.TrimSpace(cfg.ID) == "" {
			continue
		}
		overview.Sources = append(overview.Sources, s.readConfiguredSource(dir, cfg))
	}

	if raw, err := readWlJSON(filepath.Join(dir, "wl_freshness.json")); err == nil {
		if m, ok := raw.(map[string]any); ok {
			overview.Freshness = m
			overview.FreshnessAvailable = true
		}
	}
	overview.Clients = s.listClients(&settings)
	overview.Usage = s.getUsage()
	return overview, nil
}

func (s *WlService) readSource(dir string, spec wlSourceSpec) entity.WlSource {
	path := filepath.Join(dir, spec.file)
	src := entity.WlSource{
		ID: spec.id, TitleKey: spec.titleKey, Type: "file", Location: spec.file,
		Path: path, Enabled: true, Builtin: true, Servers: []entity.WlServer{},
	}
	raw, err := readWlJSON(path)
	return populateWlSource(src, raw, err)
}

func populateWlSource(src entity.WlSource, raw any, err error) entity.WlSource {
	if src.Servers == nil {
		src.Servers = []entity.WlServer{}
	}
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			src.Error = "file not found"
		} else {
			src.Error = err.Error()
		}
		return src
	}
	root, ok := raw.(map[string]any)
	if !ok {
		src.Error = "unexpected JSON root"
		return src
	}
	src.Available = true
	src.Result = wlFirstString(root, "result", "status_text", "state")
	src.SourceHost = wlFirstString(root, "source_host", "sourceHost", "source", "checker", "checker_name")
	src.UpdatedAt = wlFirstTimestamp(root, "received_at_utc", "received_at", "updated_at_utc", "updated_at", "checked_at_utc", "checked_at", "generated_at_utc", "generated_at", "timestamp", "time", "date")
	src.PushedAt = wlFirstTimestamp(root, "pushed_at_utc", "pushed_at")

	// Metadata often lives next to the selected array inside "status".
	statusObj, _ := wlFirstValue(root, "status").(map[string]any)
	if statusObj != nil {
		if src.Result == "" {
			src.Result = wlFirstString(statusObj, "result", "status_text", "state")
		}
		if src.SourceHost == "" {
			src.SourceHost = wlFirstString(statusObj, "source_host", "sourceHost", "source", "checker", "checker_name")
		}
		if src.UpdatedAt == "" {
			src.UpdatedAt = wlFirstTimestamp(statusObj, "received_at_utc", "updated_at_utc", "updated_at", "checked_at_utc", "checked_at", "completed_at_utc", "generated_at_utc", "timestamp", "time", "date")
		}
		if src.PushedAt == "" {
			src.PushedAt = wlFirstTimestamp(statusObj, "pushed_at_utc", "pushed_at")
		}
	}

	entries := extractWlServerMaps(root)
	for _, m := range entries {
		server := parseWlServer(m)
		if server.Host == "" && server.URI == "" && server.Label == "" {
			continue
		}
		src.Servers = append(src.Servers, server)
	}
	src.Count = len(src.Servers)
	if src.Count == 0 {
		if n, ok := wlFirstNumber(root, "count", "selected_count"); ok && n > 0 {
			src.Count = int(n)
		}
	}
	if src.SourceHost == "" {
		src.SourceHost = "checker"
	}
	return src
}

func readWlJSON(path string) (any, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		return nil, err
	}
	if st.IsDir() {
		return nil, fmt.Errorf("is a directory")
	}
	if st.Size() > maxWlStatusFileSize {
		return nil, fmt.Errorf("file too large: %d bytes", st.Size())
	}
	dec := json.NewDecoder(f)
	dec.UseNumber()
	var raw any
	if err := dec.Decode(&raw); err != nil {
		return nil, err
	}
	return raw, nil
}

// extractWlServerMaps finds the selected-server array without binding to one
// exact schema: home pushes and the reserve checker have slightly different
// wrappers, and the UI must keep working through checker updates.
func extractWlServerMaps(root map[string]any) []map[string]any {
	candidates := make([]any, 0, 8)
	if statusObj, ok := wlFirstValue(root, "status").(map[string]any); ok {
		for _, k := range []string{"selected", "servers", "nodes", "items", "proxies"} {
			if v, ok := wlFirstValueOK(statusObj, k); ok {
				candidates = append(candidates, v)
			}
		}
	}
	for _, k := range []string{"selected", "servers", "nodes", "items", "proxies", "results"} {
		if v, ok := wlFirstValueOK(root, k); ok {
			candidates = append(candidates, v)
		}
	}
	for _, v := range candidates {
		if list := mapsFromList(v); len(list) > 0 {
			return list
		}
	}
	// Last resort: walk nested objects and pick the first array of server-like
	// maps. This covers custom checker status wrappers without hardcoding them.
	var found []map[string]any
	var walk func(any)
	walk = func(v any) {
		if found != nil {
			return
		}
		switch t := v.(type) {
		case map[string]any:
			keys := make([]string, 0, len(t))
			for k := range t {
				keys = append(keys, k)
			}
			sort.Strings(keys)
			for _, k := range keys {
				walk(t[k])
				if found != nil {
					return
				}
			}
		case []any:
			list := mapsFromList(t)
			if len(list) > 0 && mapsLookLikeServers(list) {
				found = list
			}
		}
	}
	walk(root)
	return found
}

func mapsFromList(v any) []map[string]any {
	arr, ok := v.([]any)
	if !ok || len(arr) == 0 {
		return nil
	}
	out := make([]map[string]any, 0, len(arr))
	for _, item := range arr {
		m, ok := item.(map[string]any)
		if !ok {
			return nil
		}
		out = append(out, m)
	}
	return out
}

func mapsLookLikeServers(list []map[string]any) bool {
	for _, m := range list {
		if s := wlFirstString(m, "host", "address", "server", "addr", "ip", "uri", "link"); s != "" {
			return true
		}
	}
	return false
}

func parseWlServer(m map[string]any) entity.WlServer {
	s := entity.WlServer{
		Label:   wlFirstString(m, "label", "name", "remark", "title", "tag", "profile", "comment"),
		Host:    wlFirstString(m, "host", "address", "server", "addr", "ip"),
		Net:     wlFirstString(m, "net", "network", "transport", "type"),
		Sec:     wlFirstString(m, "sec", "security", "tls"),
		ExitISO: wlFirstString(m, "exit_iso", "exitIso", "country", "country_iso", "countryIso", "country_code", "countryCode", "iso"),
		URI:     wlFirstString(m, "uri", "link", "url", "config"),
	}
	if p, ok := wlFirstNumber(m, "port", "server_port", "serverPort"); ok {
		s.Port = int(p)
	}
	if v, ok := wlFirstNumber(m, "tcp_ms", "tcpMs", "tcp", "connect_ms", "connectMs"); ok {
		s.TcpMs = v
	}
	if v, ok := wlFirstNumber(m, "ttfb_ms", "ttfbMs", "ttfb", "http_ms", "httpMs"); ok {
		s.TtfbMs = v
	}
	if v, ok := wlFirstNumber(m, "speed_mbps", "speedMbps", "speed", "mbps"); ok {
		s.SpeedMbps = v
	}
	if v, ok := wlFirstValueOK(m, "from_cache", "fromCache", "cached"); ok {
		s.FromCache = wlTruthy(v)
	}
	if s.URI != "" {
		fillWlServerFromURI(&s)
	}
	if s.Host == "" {
		if s.Label != "" {
			s.Host = s.Label
		} else if s.URI != "" {
			s.Host = "link"
		}
	}
	if s.Label == "" {
		if s.Port > 0 {
			s.Label = fmt.Sprintf("%s:%d", s.Host, s.Port)
		} else {
			s.Label = s.Host
		}
	}
	return s
}

func fillWlServerFromURI(s *entity.WlServer) {
	u, err := url.Parse(strings.TrimSpace(s.URI))
	if err != nil {
		return
	}
	if h := u.Hostname(); h != "" {
		if s.Host == "" {
			s.Host = h
		}
		if s.Port == 0 {
			if p, err := strconv.Atoi(u.Port()); err == nil {
				s.Port = p
			}
		}
	}
	if s.Net == "" {
		if q := u.Query().Get("type"); q != "" {
			s.Net = q
		}
	}
	if s.Sec == "" {
		if q := u.Query().Get("security"); q != "" {
			s.Sec = q
		}
	}
	if s.Label == "" && u.Fragment != "" {
		if decoded, err := url.QueryUnescape(u.Fragment); err == nil {
			s.Label = decoded
		} else {
			s.Label = u.Fragment
		}
	}
}

func wlFirstValueOK(m map[string]any, keys ...string) (any, bool) {
	for _, key := range keys {
		if v, ok := m[key]; ok && v != nil {
			return v, true
		}
	}
	lower := make(map[string]any, len(m))
	for k, v := range m {
		lower[strings.ToLower(k)] = v
	}
	for _, key := range keys {
		if v, ok := lower[strings.ToLower(key)]; ok && v != nil {
			return v, true
		}
	}
	return nil, false
}

func wlFirstValue(m map[string]any, keys ...string) any {
	v, _ := wlFirstValueOK(m, keys...)
	return v
}

func wlFirstString(m map[string]any, keys ...string) string {
	v, ok := wlFirstValueOK(m, keys...)
	if !ok {
		return ""
	}
	switch t := v.(type) {
	case string:
		return strings.TrimSpace(t)
	case json.Number:
		return t.String()
	case float64:
		if t == math.Trunc(t) {
			return strconv.FormatInt(int64(t), 10)
		}
		return strconv.FormatFloat(t, 'f', -1, 64)
	default:
		return ""
	}
}

func wlFirstTimestamp(m map[string]any, keys ...string) string {
	for _, key := range keys {
		if s := wlFirstString(m, key); s != "" {
			return s
		}
	}
	return ""
}

func wlFirstNumber(m map[string]any, keys ...string) (float64, bool) {
	v, ok := wlFirstValueOK(m, keys...)
	if !ok {
		return 0, false
	}
	switch t := v.(type) {
	case json.Number:
		f, err := t.Float64()
		return f, err == nil
	case float64:
		return t, true
	case int:
		return float64(t), true
	case int64:
		return float64(t), true
	case string:
		s := strings.TrimSpace(strings.TrimSuffix(strings.ToLower(t), "ms"))
		s = strings.TrimSuffix(s, "mbps")
		s = strings.TrimSpace(s)
		f, err := strconv.ParseFloat(s, 64)
		return f, err == nil
	default:
		return 0, false
	}
}

func wlTruthy(v any) bool {
	switch t := v.(type) {
	case bool:
		return t
	case json.Number:
		f, _ := t.Float64()
		return f != 0
	case float64:
		return t != 0
	case string:
		s := strings.ToLower(strings.TrimSpace(t))
		return s == "true" || s == "1" || s == "yes" || s == "ok"
	default:
		return false
	}
}
