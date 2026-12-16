package service

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/web/entity"
)

const (
	wlSettingsFileName      = "panel-settings.json"
	wlUsageFileName         = "wl-usage.json"
	wlCheckerConfigFileName = "checker_config.json"
	wlMaxUsageEvents        = 500
	wlHTTPTimeout           = 6 * time.Second
	wlHTTPCacheTTL          = 15 * time.Second
)

var (
	wlSettingsMu sync.Mutex
	wlUsageMu    sync.Mutex
	wlHTTPCache  = struct {
		mu   sync.Mutex
		urls map[string]wlHTTPCacheEntry
	}{urls: map[string]wlHTTPCacheEntry{}}
	wlIDPattern         = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,47}$`)
	wlCountryPattern    = regexp.MustCompile(`^[A-Z]{2}$`)
	defaultWhitelistURL = "https://raw.githubusercontent.com/NullCoreDeveloper/v2whitelist/master/subscriptions.json"
)

type wlHTTPCacheEntry struct {
	at   time.Time
	body []byte
}

func (s *WlService) wlSettingsPath() string {
	if p := strings.TrimSpace(os.Getenv("XUI_WL_SETTINGS_PATH")); p != "" {
		return p
	}
	return filepath.Join(s.WlStatusDir(), wlSettingsFileName)
}

func (s *WlService) wlUsagePath() string {
	return filepath.Join(s.WlStatusDir(), wlUsageFileName)
}

func defaultWlExtraSources() []entity.WlExtraSource {
	return []entity.WlExtraSource{
		{ID: "pulseproxy_wl", Enabled: true, URLs: []string{
			"https://raw.githubusercontent.com/pie-with-jam/PulseProxy/main/githubmirror/30.txt",
			"https://raw.githubusercontent.com/pie-with-jam/PulseProxy/main/githubmirror/ru-whitelist.txt",
		}},
		{ID: "wlunlocker_all", Enabled: true, URLs: []string{"https://raw.githubusercontent.com/wlunlocker/vpn-configs/main/whitelist_all.txt"}},
		{ID: "void_bypass", Enabled: true, URLs: []string{"https://raw.githubusercontent.com/VOID-Anonymity/V.O.I.D-VPN_Bypass/main/url_work.txt"}},
		{ID: "byewhitelists2", Enabled: true, URLs: []string{"https://raw.githubusercontent.com/ByeWhiteLists/ByeWhiteLists2/main/ByeWhiteLists2.txt"}},
		{ID: "coloramamoe_sni", Enabled: true, URLs: []string{"https://raw.githubusercontent.com/coloramamoe/vless-parser/main/githubmirror/ru-sni-best-vless.txt"}},
		{ID: "coloramamoe_wl", Enabled: true, URLs: []string{"https://raw.githubusercontent.com/coloramamoe/vless-parser/main/githubmirror/whitelist-vless.txt"}},
		{ID: "aetris_wl_lite", Enabled: true, URLs: []string{"https://raw.githubusercontent.com/flaafix/AetrisVPN-white-list-lite/main/AetrisVPN.txt"}},
		{ID: "flarefeed_ru", Enabled: true, URLs: []string{"https://vless.svinakraft.workers.dev/ru.txt"}},
		{ID: "igareck_checked", Enabled: true, URLs: []string{"https://raw.githubusercontent.com/igareck/vpn-configs-for-russia/main/WHITE-CIDR-RU-checked.txt"}},
		{ID: "igareck_mob150", Enabled: true, URLs: []string{"https://raw.githubusercontent.com/igareck/vpn-configs-for-russia/main/Vless-Reality-White-Lists-Rus-Mobile.txt"}},
		{ID: "aviamasters_ru", Enabled: true, URLs: []string{"https://raw.githubusercontent.com/aviamastersgh/vpn-free-russia/main/ru_configs.txt"}},
		{ID: "rkpchannel_wl", Enabled: true, URLs: []string{"https://raw.githubusercontent.com/RKPchannel/RKP_bypass_configs/main/whitelist.txt"}},
		{ID: "zieng2_gh", Enabled: true, URLs: []string{"https://raw.githubusercontent.com/zieng2/wl/main/vless_universal.txt"}},
	}
}

func defaultWlPriorityOrder() []string {
	return []string{
		"def_rkp_whitelist", "def_vlessforu", "def_kort_white", "def_white_cidr_ru",
		"pulseproxy_wl", "igareck_checked", "igareck_mob150", "coloramamoe_sni",
		"coloramamoe_wl", "wlunlocker_all", "void_bypass", "byewhitelists2",
		"aetris_wl_lite", "flarefeed_ru", "aviamasters_ru", "rkpchannel_wl",
		"def_scarlet_bs", "def_pizduk_wl", "def_airlink_whitelist", "def_zieng_universal", "zieng2_gh",
	}
}

func defaultWlCheckerSettings() entity.WlCheckerSettings {
	return entity.WlCheckerSettings{
		XrayBin:            "/usr/local/bin/xray",
		SourceHost:         "wl-checker",
		MinSpeedMbps:       10,
		MaxServers:         10,
		Max204Test:         4000,
		PayloadBytes:       2500000,
		PassCacheTTL:       1800,
		FailCacheTTL:       3600,
		MaxFreshCold:       120,
		MaxFreshWarm:       80,
		TargetAlivePool:    25,
		BatchSize:          80,
		ProbeThreads:       32,
		SpeedThreads:       10,
		TCPWorkers:         120,
		TCPTimeout:         1.3,
		V2WhitelistURL:     defaultWhitelistURL,
		ExtraSources:       defaultWlExtraSources(),
		PriorityOrder:      defaultWlPriorityOrder(),
		PushTimeout:        15,
		UseIndex:           true,
		WhitelistSourceIDs: []string{},
	}
}

func defaultWlCheckers() []entity.WlCheckerSource {
	return []entity.WlCheckerSource{
		{ID: "home", TitleKey: "pages.wl.sources.home", Type: "file", Location: "wl_remote_status.json", Enabled: true, Builtin: true},
		{ID: "reserve", TitleKey: "pages.wl.sources.reserve", Type: "file", Location: "wl_status.json", Enabled: true, Builtin: true},
	}
}

func defaultWlPresets() []entity.WlPriorityPreset {
	return []entity.WlPriorityPreset{
		{ID: "balanced", Name: "Баланс", Weights: entity.WlPriorityWeights{Ping: 30, Country: 10, Speed: 60}, Countries: []string{}, MaxServers: 0},
		{ID: "speed", Name: "Скорость", Weights: entity.WlPriorityWeights{Ping: 10, Country: 0, Speed: 90}, Countries: []string{}, MaxServers: 0},
		{ID: "ping", Name: "Низкий пинг", Weights: entity.WlPriorityWeights{Ping: 85, Country: 0, Speed: 15}, Countries: []string{}, MaxServers: 0},
		{ID: "country", Name: "Страна", Weights: entity.WlPriorityWeights{Ping: 20, Country: 70, Speed: 10}, Countries: []string{"RU", "DE", "NL", "FI", "TR", "US"}, MaxServers: 0},
	}
}

func (s *WlService) defaultSettings() entity.WlPanelSettings {
	return entity.WlPanelSettings{
		Version:        1,
		DefaultEnabled: false,
		Checkers:       defaultWlCheckers(),
		Checker:        defaultWlCheckerSettings(),
		Priority: entity.WlPriorityConfig{
			DefaultPreset:    "balanced",
			AllowQueryPreset: true,
			Presets:          defaultWlPresets(),
		},
		Users: map[string]entity.WlUserSetting{},
	}
}

func readJSONFile(path string, dst any) error {
	b, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	if err := json.Unmarshal(b, dst); err != nil {
		return fmt.Errorf("parse %s: %w", filepath.Base(path), err)
	}
	return nil
}

func writeJSONAtomic(path string, v any) error {
	b, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	b = append(b, '\n')
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".wl-*.tmp")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	defer func() {
		_ = os.Remove(tmpName)
	}()
	if err := tmp.Chmod(0o600); err != nil {
		_ = tmp.Close()
		return err
	}
	if _, err := tmp.Write(b); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmpName, path)
}

func (s *WlService) loadSettings() (entity.WlPanelSettings, error) {
	current := s.defaultSettings()
	path := s.wlSettingsPath()
	var loaded entity.WlPanelSettings
	if err := readJSONFile(path, &loaded); err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return current, nil
		}
		return current, err
	}
	s.normalizeSettings(&loaded)
	return loaded, nil
}

func (s *WlService) normalizeSettings(st *entity.WlPanelSettings) {
	if st.Version == 0 {
		st.Version = 1
	}
	if st.Users == nil {
		st.Users = map[string]entity.WlUserSetting{}
	}
	if len(st.Checkers) == 0 {
		st.Checkers = defaultWlCheckers()
	}
	if st.Checker.StateDir == "" {
		st.Checker.StateDir = s.WlStatusDir()
	}
	if st.Checker.ExtraSources == nil {
		st.Checker.ExtraSources = []entity.WlExtraSource{}
	}
	if st.Checker.PriorityOrder == nil {
		st.Checker.PriorityOrder = []string{}
	}
	if st.Checker.WhitelistSourceIDs == nil {
		st.Checker.WhitelistSourceIDs = []string{}
	}
	if len(st.Priority.Presets) == 0 {
		st.Priority.Presets = defaultWlPresets()
	}
	for i := range st.Priority.Presets {
		if st.Priority.Presets[i].Countries == nil {
			st.Priority.Presets[i].Countries = []string{}
		}
	}
	foundDefault := false
	for _, p := range st.Priority.Presets {
		if p.ID == st.Priority.DefaultPreset {
			foundDefault = true
			break
		}
	}
	if !foundDefault && len(st.Priority.Presets) > 0 {
		st.Priority.DefaultPreset = st.Priority.Presets[0].ID
	}
}

func validWlHTTPURL(raw string) bool {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return false
	}
	return (u.Scheme == "http" || u.Scheme == "https") && u.Host != ""
}

func (s *WlService) validateSettings(st *entity.WlPanelSettings) error {
	if len(st.Checkers) == 0 {
		return fmt.Errorf("добавь хотя бы один чекер")
	}
	seenChecker := map[string]bool{}
	for i := range st.Checkers {
		c := &st.Checkers[i]
		c.ID = strings.TrimSpace(c.ID)
		c.Title = strings.TrimSpace(c.Title)
		c.Location = strings.TrimSpace(c.Location)
		c.Type = strings.ToLower(strings.TrimSpace(c.Type))
		if c.Type == "" {
			c.Type = "file"
		}
		if !wlIDPattern.MatchString(c.ID) {
			return fmt.Errorf("некорректный ID чекера %q: используй латиницу, цифры, _ и -", c.ID)
		}
		if seenChecker[c.ID] {
			return fmt.Errorf("чекер с ID %q уже есть", c.ID)
		}
		seenChecker[c.ID] = true
		if c.Type != "file" && c.Type != "http" {
			return fmt.Errorf("чекер %q: тип должен быть file или http", c.ID)
		}
		if c.Location == "" {
			return fmt.Errorf("чекер %q: укажи путь к файлу или URL", c.ID)
		}
		if c.Type == "http" && !validWlHTTPURL(c.Location) {
			return fmt.Errorf("чекер %q: URL должен начинаться с http:// или https://", c.ID)
		}
	}

	// Clean checker extra sources.
	cleanExtra := make([]entity.WlExtraSource, 0, len(st.Checker.ExtraSources))
	seenExtra := map[string]bool{}
	for _, es := range st.Checker.ExtraSources {
		es.ID = strings.TrimSpace(es.ID)
		urls := make([]string, 0, len(es.URLs))
		for _, u := range es.URLs {
			u = strings.TrimSpace(u)
			if u == "" {
				continue
			}
			if !validWlHTTPURL(u) {
				return fmt.Errorf("подписка %q: URL %q должен начинаться с http:// или https://", es.ID, u)
			}
			dupe := false
			for _, existing := range urls {
				if existing == u {
					dupe = true
					break
				}
			}
			if !dupe {
				urls = append(urls, u)
			}
		}
		if es.ID == "" && len(urls) == 0 {
			continue
		}
		if !wlIDPattern.MatchString(es.ID) {
			return fmt.Errorf("некорректный ID подписки %q: используй латиницу, цифры, _ и -", es.ID)
		}
		if len(urls) == 0 {
			return fmt.Errorf("подписка %q: добавь хотя бы один URL", es.ID)
		}
		if seenExtra[es.ID] {
			return fmt.Errorf("подписка %q указана дважды", es.ID)
		}
		seenExtra[es.ID] = true
		es.URLs = urls
		cleanExtra = append(cleanExtra, es)
	}
	st.Checker.ExtraSources = cleanExtra

	cleanIDs := make([]string, 0, len(st.Checker.WhitelistSourceIDs))
	seenIDs := map[string]bool{}
	for _, id := range st.Checker.WhitelistSourceIDs {
		id = strings.TrimSpace(id)
		if id == "" || seenIDs[id] {
			continue
		}
		seenIDs[id] = true
		cleanIDs = append(cleanIDs, id)
	}
	st.Checker.WhitelistSourceIDs = cleanIDs
	cleanPriority := make([]string, 0, len(st.Checker.PriorityOrder))
	seenPriority := map[string]bool{}
	for _, id := range st.Checker.PriorityOrder {
		id = strings.TrimSpace(id)
		if id == "" || seenPriority[id] {
			continue
		}
		seenPriority[id] = true
		cleanPriority = append(cleanPriority, id)
	}
	st.Checker.PriorityOrder = cleanPriority

	ch := &st.Checker
	ch.XrayBin = strings.TrimSpace(ch.XrayBin)
	ch.SourceHost = strings.TrimSpace(ch.SourceHost)
	ch.V2WhitelistURL = strings.TrimSpace(ch.V2WhitelistURL)
	ch.PushURL = strings.TrimSpace(ch.PushURL)
	if ch.XrayBin == "" {
		return fmt.Errorf("укажи путь к xray_bin")
	}
	if ch.SourceHost == "" {
		return fmt.Errorf("укажи source_host")
	}
	if ch.UseIndex {
		if ch.V2WhitelistURL == "" || !validWlHTTPURL(ch.V2WhitelistURL) {
			return fmt.Errorf("v2whitelist_url должен быть корректным http(s)-URL")
		}
	}
	if ch.PushURL != "" && !validWlHTTPURL(ch.PushURL) {
		return fmt.Errorf("push_url должен быть корректным http(s)-URL")
	}
	if math.IsNaN(ch.MinSpeedMbps) || math.IsInf(ch.MinSpeedMbps, 0) || ch.MinSpeedMbps < 0 {
		return fmt.Errorf("min_speed_mbps должен быть неотрицательным числом")
	}
	if ch.MaxServers < 1 || ch.MaxServers > 200 {
		return fmt.Errorf("max_servers должен быть от 1 до 200")
	}
	if ch.Max204Test < 1 {
		return fmt.Errorf("max_204_test должен быть больше 0")
	}
	if ch.PayloadBytes < 0 {
		return fmt.Errorf("payload_bytes не может быть отрицательным")
	}
	if ch.PassCacheTTL < 0 || ch.FailCacheTTL < 0 {
		return fmt.Errorf("TTL кэша не может быть отрицательным")
	}
	if ch.MaxFreshCold < 0 || ch.MaxFreshWarm < 0 {
		return fmt.Errorf("лимиты свежести не могут быть отрицательными")
	}
	if ch.TargetAlivePool < 1 {
		return fmt.Errorf("target_alive_pool должен быть больше 0")
	}
	if ch.BatchSize < 1 {
		return fmt.Errorf("batch_size должен быть больше 0")
	}
	if ch.ProbeThreads < 1 || ch.ProbeThreads > 512 {
		return fmt.Errorf("probe_threads должен быть от 1 до 512")
	}
	if ch.SpeedThreads < 1 || ch.SpeedThreads > 512 {
		return fmt.Errorf("speed_threads должен быть от 1 до 512")
	}
	if ch.TCPWorkers < 1 || ch.TCPWorkers > 4096 {
		return fmt.Errorf("tcp_workers должен быть от 1 до 4096")
	}
	if math.IsNaN(ch.TCPTimeout) || math.IsInf(ch.TCPTimeout, 0) || ch.TCPTimeout <= 0 || ch.TCPTimeout > 60 {
		return fmt.Errorf("tcp_timeout должен быть от 0 до 60 секунд")
	}
	if ch.PushTimeout < 1 || ch.PushTimeout > 600 {
		return fmt.Errorf("push_timeout должен быть от 1 до 600 секунд")
	}

	if len(st.Priority.Presets) == 0 {
		return fmt.Errorf("нужен хотя бы один пресет приоритета")
	}
	seenPreset := map[string]bool{}
	for i := range st.Priority.Presets {
		p := &st.Priority.Presets[i]
		p.ID = strings.TrimSpace(p.ID)
		p.Name = strings.TrimSpace(p.Name)
		if !wlIDPattern.MatchString(p.ID) {
			return fmt.Errorf("некорректный ID пресета %q", p.ID)
		}
		if seenPreset[p.ID] {
			return fmt.Errorf("пресет %q указан дважды", p.ID)
		}
		seenPreset[p.ID] = true
		if p.Name == "" {
			return fmt.Errorf("у пресета %q должно быть название", p.ID)
		}
		if math.IsNaN(p.Weights.Ping) || math.IsNaN(p.Weights.Country) || math.IsNaN(p.Weights.Speed) ||
			math.IsInf(p.Weights.Ping, 0) || math.IsInf(p.Weights.Country, 0) || math.IsInf(p.Weights.Speed, 0) ||
			p.Weights.Ping < 0 || p.Weights.Country < 0 || p.Weights.Speed < 0 {
			return fmt.Errorf("пресет %q: веса должны быть неотрицательными числами", p.ID)
		}
		if p.Weights.Ping+p.Weights.Country+p.Weights.Speed <= 0 {
			return fmt.Errorf("пресет %q: сумма весов должна быть больше 0", p.ID)
		}
		if p.MaxServers < 0 || p.MaxServers > 200 {
			return fmt.Errorf("пресет %q: maxServers должен быть от 0 до 200", p.ID)
		}
		countries := make([]string, 0, len(p.Countries))
		seenCountry := map[string]bool{}
		for _, c := range p.Countries {
			c = strings.ToUpper(strings.TrimSpace(c))
			if c == "" {
				continue
			}
			if !wlCountryPattern.MatchString(c) {
				return fmt.Errorf("пресет %q: страна %q должна быть кодом из двух букв", p.ID, c)
			}
			if !seenCountry[c] {
				seenCountry[c] = true
				countries = append(countries, c)
			}
		}
		p.Countries = countries
	}
	if !seenPreset[st.Priority.DefaultPreset] {
		st.Priority.DefaultPreset = st.Priority.Presets[0].ID
	}

	cleanUsers := make(map[string]entity.WlUserSetting, len(st.Users))
	for subID, setting := range st.Users {
		subID = strings.TrimSpace(subID)
		if subID == "" {
			continue
		}
		if setting.Preset != "" && !seenPreset[setting.Preset] {
			return fmt.Errorf("пользователь %q: пресет %q не найден", subID, setting.Preset)
		}
		cleanUsers[subID] = setting
	}
	st.Users = cleanUsers
	return nil
}

func (s *WlService) SaveSettings(in entity.WlPanelSettings) (entity.WlPanelSettings, error) {
	wlSettingsMu.Lock()
	defer wlSettingsMu.Unlock()

	st := in
	s.normalizeSettings(&st)
	if err := s.validateSettings(&st); err != nil {
		return st, err
	}
	st.Version = 1
	st.UpdatedAt = time.Now().UTC().Format(time.RFC3339)
	st.Checker.StateDir = s.WlStatusDir()

	checkerConfig := s.checkerConfigMap(&st)
	if err := writeJSONAtomic(filepath.Join(s.WlStatusDir(), wlCheckerConfigFileName), checkerConfig); err != nil {
		return st, err
	}
	if err := writeJSONAtomic(s.wlSettingsPath(), st); err != nil {
		return st, err
	}
	return st, nil
}

func (s *WlService) checkerConfigMap(st *entity.WlPanelSettings) map[string]any {
	extra := make([][]any, 0, len(st.Checker.ExtraSources))
	for _, es := range st.Checker.ExtraSources {
		if !es.Enabled || len(es.URLs) == 0 {
			continue
		}
		extra = append(extra, []any{es.ID, es.URLs})
	}
	var pushURL any
	if st.Checker.PushURL != "" {
		pushURL = st.Checker.PushURL
	}
	var pushToken any
	if st.Checker.PushToken != "" {
		pushToken = st.Checker.PushToken
	}
	priorityOrder := st.Checker.PriorityOrder
	if priorityOrder == nil {
		priorityOrder = []string{}
	}
	selectedIDs := st.Checker.WhitelistSourceIDs
	if selectedIDs == nil {
		selectedIDs = []string{}
	}
	return map[string]any{
		"state_dir":            s.WlStatusDir(),
		"xray_bin":             st.Checker.XrayBin,
		"source_host":          st.Checker.SourceHost,
		"min_speed_mbps":       st.Checker.MinSpeedMbps,
		"max_servers":          st.Checker.MaxServers,
		"max_204_test":         st.Checker.Max204Test,
		"payload_bytes":        st.Checker.PayloadBytes,
		"pass_cache_ttl":       st.Checker.PassCacheTTL,
		"fail_cache_ttl":       st.Checker.FailCacheTTL,
		"max_fresh_cold":       st.Checker.MaxFreshCold,
		"max_fresh_warm":       st.Checker.MaxFreshWarm,
		"target_alive_pool":    st.Checker.TargetAlivePool,
		"batch_size":           st.Checker.BatchSize,
		"probe_threads":        st.Checker.ProbeThreads,
		"speed_threads":        st.Checker.SpeedThreads,
		"tcp_workers":          st.Checker.TCPWorkers,
		"tcp_timeout":          st.Checker.TCPTimeout,
		"v2whitelist_url":      st.Checker.V2WhitelistURL,
		"extra_sources":        extra,
		"priority_order":       priorityOrder,
		"push_url":             pushURL,
		"push_token":           pushToken,
		"push_timeout":         st.Checker.PushTimeout,
		"use_index":            st.Checker.UseIndex,
		"whitelist_source_ids": selectedIDs,
	}
}

func (s *WlService) wlLocationPath(dir, location string) string {
	location = strings.TrimSpace(location)
	if location == "" {
		return ""
	}
	if filepath.IsAbs(location) {
		return filepath.Clean(location)
	}
	return filepath.Join(dir, filepath.Clean(location))
}

func (s *WlService) readConfiguredSource(dir string, cfg entity.WlCheckerSource) entity.WlSource {
	typ := strings.ToLower(strings.TrimSpace(cfg.Type))
	if typ == "" {
		typ = "file"
	}
	src := entity.WlSource{
		ID: cfg.ID, Title: cfg.Title, TitleKey: cfg.TitleKey, Type: typ, Location: cfg.Location,
		Enabled: cfg.Enabled, Builtin: cfg.Builtin, Servers: []entity.WlServer{},
	}
	if typ == "http" {
		src.Path = cfg.Location
		raw, err := readWlHTTP(cfg.Location)
		return populateWlSource(src, raw, err)
	}
	path := s.wlLocationPath(dir, cfg.Location)
	if cfg.Builtin && (cfg.ID == "home" || cfg.ID == "reserve") {
		manualPath := filepath.Join(dir, "wl-manual-"+cfg.ID+".json")
		current, currentErr := os.Stat(path)
		manual, manualErr := os.Stat(manualPath)
		if currentErr == nil && manualErr == nil && manual.ModTime().After(current.ModTime()) {
			path = manualPath
		}
	}
	src.Path = path
	if path == "" {
		return populateWlSource(src, nil, fmt.Errorf("location is empty"))
	}
	raw, err := readWlJSON(path)
	return populateWlSource(src, raw, err)
}

func readWlHTTP(rawURL string) (any, error) {
	rawURL = strings.TrimSpace(rawURL)
	wlHTTPCache.mu.Lock()
	if entry, ok := wlHTTPCache.urls[rawURL]; ok && time.Since(entry.at) < wlHTTPCacheTTL {
		body := append([]byte(nil), entry.body...)
		wlHTTPCache.mu.Unlock()
		return decodeWlJSONBytes(body)
	}
	wlHTTPCache.mu.Unlock()

	client := &http.Client{Timeout: wlHTTPTimeout}
	req, err := http.NewRequest(http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "3x-ui-wl-panel/1.0")
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxWlStatusFileSize+1))
	if err != nil {
		return nil, err
	}
	if len(body) > maxWlStatusFileSize {
		return nil, fmt.Errorf("response too large")
	}
	wlHTTPCache.mu.Lock()
	wlHTTPCache.urls[rawURL] = wlHTTPCacheEntry{at: time.Now(), body: append([]byte(nil), body...)}
	wlHTTPCache.mu.Unlock()
	return decodeWlJSONBytes(body)
}

func decodeWlJSONBytes(body []byte) (any, error) {
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.UseNumber()
	var raw any
	if err := dec.Decode(&raw); err != nil {
		return nil, err
	}
	return raw, nil
}

func (s *WlService) readUsageUnlocked() *entity.WlUsage {
	usage := &entity.WlUsage{
		Users:  map[string]entity.WlUsageUser{},
		Events: []entity.WlUsageEvent{},
	}
	if err := readJSONFile(s.wlUsagePath(), usage); err != nil {
		return usage
	}
	if usage.Users == nil {
		usage.Users = map[string]entity.WlUsageUser{}
	}
	if usage.Events == nil {
		usage.Events = []entity.WlUsageEvent{}
	}
	return usage
}

func (s *WlService) getUsage() *entity.WlUsage {
	wlUsageMu.Lock()
	defer wlUsageMu.Unlock()
	return s.readUsageUnlocked()
}

func (s *WlService) recordUsage(subID, email, format, ip, userAgent string, wl bool, count int, preset string) {
	subID = strings.TrimSpace(subID)
	if subID == "" {
		return
	}
	if st, err := os.Stat(s.WlStatusDir()); err != nil || !st.IsDir() {
		return
	}
	now := time.Now().UTC().Format(time.RFC3339)
	wlUsageMu.Lock()
	defer wlUsageMu.Unlock()
	usage := s.readUsageUnlocked()
	user := usage.Users[subID]
	if email != "" {
		user.Email = email
	}
	user.Requests++
	user.LastRequestAt = now
	user.LastIP = ip
	user.LastUserAgent = truncateWlString(userAgent, 300)
	if wl {
		user.WLRequests++
		user.LastWLAt = now
		user.LastWLCount = count
		user.LastPreset = preset
	}
	usage.Users[subID] = user
	event := entity.WlUsageEvent{
		At: now, SubID: subID, Email: email, WL: wl, Count: count, Preset: preset,
		Format: format, IP: ip, UserAgent: truncateWlString(userAgent, 300),
	}
	usage.Events = append([]entity.WlUsageEvent{event}, usage.Events...)
	if len(usage.Events) > wlMaxUsageEvents {
		usage.Events = usage.Events[:wlMaxUsageEvents]
	}
	usage.UpdatedAt = now
	_ = writeJSONAtomic(s.wlUsagePath(), usage)
}

func truncateWlString(s string, max int) string {
	s = strings.TrimSpace(s)
	if len(s) <= max {
		return s
	}
	return s[:max]
}

func (s *WlService) lookupClientEmail(subID string) string {
	db := database.GetDB()
	if db == nil {
		return ""
	}
	var rec model.ClientRecord
	if err := db.Select("email").Where("sub_id = ?", strings.TrimSpace(subID)).Order("id ASC").First(&rec).Error; err != nil {
		return ""
	}
	return strings.TrimSpace(rec.Email)
}

func (s *WlService) listClients(st *entity.WlPanelSettings) []entity.WlClient {
	out := make([]entity.WlClient, 0)
	db := database.GetDB()
	if db == nil {
		return out
	}
	var rows []model.ClientRecord
	if err := db.Where("sub_id <> ''").Order("id ASC").Find(&rows).Error; err != nil {
		return out
	}
	idx := map[string]int{}
	for _, row := range rows {
		subID := strings.TrimSpace(row.SubID)
		if subID == "" {
			continue
		}
		email := strings.TrimSpace(row.Email)
		if i, ok := idx[subID]; ok {
			if email != "" && out[i].Email != email {
				if out[i].Email == "" {
					out[i].Email = email
				} else if !strings.Contains(out[i].Email, email) {
					out[i].Email += ", " + email
				}
			}
			out[i].Enable = out[i].Enable || row.Enable
			continue
		}
		idx[subID] = len(out)
		enabled := st.DefaultEnabled
		preset := ""
		if u, ok := st.Users[subID]; ok {
			enabled = u.WLEnabled
			preset = u.Preset
		}
		out = append(out, entity.WlClient{
			SubID: subID, Email: email, Enable: row.Enable, WLEnabled: enabled, Preset: preset,
		})
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Email == out[j].Email {
			return out[i].SubID < out[j].SubID
		}
		return out[i].Email < out[j].Email
	})
	return out
}

func (s *WlService) pickPreset(st *entity.WlPanelSettings, userPreset, queryPreset string) entity.WlPriorityPreset {
	presets := st.Priority.Presets
	if len(presets) == 0 {
		presets = defaultWlPresets()
	}
	find := func(id string) (entity.WlPriorityPreset, bool) {
		for _, p := range presets {
			if p.ID == id {
				return p, true
			}
		}
		return entity.WlPriorityPreset{}, false
	}
	if queryPreset != "" && st.Priority.AllowQueryPreset {
		if p, ok := find(queryPreset); ok {
			return p
		}
	}
	if userPreset != "" {
		if p, ok := find(userPreset); ok {
			return p
		}
	}
	if p, ok := find(st.Priority.DefaultPreset); ok {
		return p
	}
	return presets[0]
}

func serverScore(server entity.WlServer, preset entity.WlPriorityPreset, minPing, maxPing, maxSpeed float64) float64 {
	w := preset.Weights
	wsum := w.Ping + w.Country + w.Speed
	if wsum <= 0 {
		w = entity.WlPriorityWeights{Ping: 30, Country: 10, Speed: 60}
		wsum = 100
	}
	ping := server.TcpMs
	if ping <= 0 {
		ping = server.TtfbMs
	}
	pingScore := 0.0
	if ping > 0 {
		if maxPing > minPing {
			pingScore = 1 - (ping-minPing)/(maxPing-minPing)
		} else {
			pingScore = 1
		}
		if pingScore < 0 {
			pingScore = 0
		}
		if pingScore > 1 {
			pingScore = 1
		}
	}
	speedScore := 0.0
	if server.SpeedMbps > 0 && maxSpeed > 0 {
		speedScore = server.SpeedMbps / maxSpeed
		if speedScore > 1 {
			speedScore = 1
		}
	}
	countryScore := 0.0
	if len(preset.Countries) > 0 && server.ExitISO != "" {
		iso := strings.ToUpper(server.ExitISO)
		for i, c := range preset.Countries {
			if strings.ToUpper(c) == iso {
				countryScore = 1 - float64(i)/float64(len(preset.Countries))
				break
			}
		}
	}
	return (w.Ping*pingScore + w.Country*countryScore + w.Speed*speedScore) / wsum
}

func (s *WlService) buildSubscriptionLinks(st *entity.WlPanelSettings, preset entity.WlPriorityPreset) []string {
	dir := s.WlStatusDir()
	type candidate struct {
		server entity.WlServer
		key    string
	}
	byKey := map[string]entity.WlServer{}
	for _, cfg := range st.Checkers {
		if !cfg.Enabled || strings.TrimSpace(cfg.ID) == "" {
			continue
		}
		src := s.readConfiguredSource(dir, cfg)
		if !src.Available {
			continue
		}
		for _, srv := range src.Servers {
			uri := strings.TrimSpace(srv.URI)
			if uri == "" {
				continue
			}
			key := uri
			if key == "" {
				key = fmt.Sprintf("%s:%d:%s:%s", srv.Host, srv.Port, srv.Net, srv.Sec)
			}
			if existing, ok := byKey[key]; ok {
				if srv.SpeedMbps > existing.SpeedMbps {
					byKey[key] = srv
				}
				continue
			}
			srv.URI = uri
			byKey[key] = srv
		}
	}
	if len(byKey) == 0 {
		return []string{}
	}
	candidates := make([]candidate, 0, len(byKey))
	minPing, maxPing, maxSpeed := math.MaxFloat64, 0.0, 0.0
	for key, srv := range byKey {
		candidates = append(candidates, candidate{server: srv, key: key})
		ping := srv.TcpMs
		if ping <= 0 {
			ping = srv.TtfbMs
		}
		if ping > 0 {
			if ping < minPing {
				minPing = ping
			}
			if ping > maxPing {
				maxPing = ping
			}
		}
		if srv.SpeedMbps > maxSpeed {
			maxSpeed = srv.SpeedMbps
		}
	}
	if minPing == math.MaxFloat64 {
		minPing = 0
	}
	type scored struct {
		c     candidate
		score float64
	}
	items := make([]scored, 0, len(candidates))
	for _, c := range candidates {
		items = append(items, scored{c: c, score: serverScore(c.server, preset, minPing, maxPing, maxSpeed)})
	}
	sort.SliceStable(items, func(i, j int) bool {
		if items[i].score != items[j].score {
			return items[i].score > items[j].score
		}
		si, sj := items[i].c.server, items[j].c.server
		if si.SpeedMbps != sj.SpeedMbps {
			return si.SpeedMbps > sj.SpeedMbps
		}
		pi, pj := si.TcpMs, sj.TcpMs
		if pi <= 0 {
			pi = si.TtfbMs
		}
		if pj <= 0 {
			pj = sj.TtfbMs
		}
		if pi != pj {
			return pi < pj
		}
		return si.Label < sj.Label
	})
	limit := preset.MaxServers
	if limit <= 0 {
		limit = st.Checker.MaxServers
	}
	if limit <= 0 || limit > len(items) {
		limit = len(items)
	}
	links := make([]string, 0, limit)
	for i := 0; i < limit; i++ {
		links = append(links, items[i].c.server.URI)
	}
	return links
}

// PrepareSubscription returns ranked white-list URIs for one subscription and
// records the delivery event. It never blocks the base subscription on errors.
func (s *WlService) PrepareSubscription(subID, presetQuery, format, ip, userAgent string) []string {
	subID = strings.TrimSpace(subID)
	if subID == "" {
		return nil
	}
	settings, err := s.loadSettings()
	if err != nil {
		settings = s.defaultSettings()
	}
	enabled := settings.DefaultEnabled
	presetID := ""
	if u, ok := settings.Users[subID]; ok {
		enabled = u.WLEnabled
		presetID = strings.TrimSpace(u.Preset)
	}
	email := s.lookupClientEmail(subID)
	if !enabled {
		s.recordUsage(subID, email, format, ip, userAgent, false, 0, "")
		return nil
	}
	preset := s.pickPreset(&settings, presetID, strings.TrimSpace(presetQuery))
	links := s.buildSubscriptionLinks(&settings, preset)
	s.recordUsage(subID, email, format, ip, userAgent, len(links) > 0, len(links), preset.ID)
	return links
}
