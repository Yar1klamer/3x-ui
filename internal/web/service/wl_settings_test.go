package service

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/mhsanaei/3x-ui/v3/internal/web/entity"
)

func writeWlSettingsTestStatus(t *testing.T, dir, name, body string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestSaveSettingsWritesCheckerConfigAndNormalizes(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("XUI_WL_STATUS_DIR", dir)
	svc := &WlService{}
	st := svc.defaultSettings()
	st.DefaultEnabled = true
	st.Checkers = []entity.WlCheckerSource{
		{ID: "home", Title: "Дом", Type: "file", Location: "wl_remote_status.json", Enabled: true},
	}
	st.Checker.ExtraSources = []entity.WlExtraSource{
		{ID: "my_src", URLs: []string{"https://example.org/a.txt", " https://example.org/a.txt ", "https://example.org/b.txt"}, Enabled: true},
		{ID: "disabled_src", URLs: []string{"https://example.org/c.txt"}, Enabled: false},
	}
	st.Checker.WhitelistSourceIDs = []string{" my_src ", "my_src", ""}
	st.Checker.PriorityOrder = []string{" my_src ", "", "my_src", "second"}
	st.Priority.Presets = append(st.Priority.Presets, entity.WlPriorityPreset{
		ID: "fast", Name: "Быстрый", Weights: entity.WlPriorityWeights{Ping: 5, Country: 5, Speed: 90}, Countries: []string{"de", " ", "DE"}, MaxServers: 3,
	})
	st.Priority.DefaultPreset = "fast"
	st.Users = map[string]entity.WlUserSetting{"sub1": {WLEnabled: true, Preset: "fast"}}

	saved, err := svc.SaveSettings(st)
	if err != nil {
		t.Fatalf("SaveSettings: %v", err)
	}
	if saved.UpdatedAt == "" || saved.Priority.DefaultPreset != "fast" {
		t.Fatalf("saved = %+v", saved)
	}
	if got := saved.Checker.ExtraSources[0].URLs; len(got) != 2 {
		t.Fatalf("duplicate URLs not cleaned: %#v", got)
	}
	if got := saved.Priority.Presets[len(saved.Priority.Presets)-1].Countries; len(got) != 1 || got[0] != "DE" {
		t.Fatalf("countries not normalized: %#v", got)
	}
	if got := saved.Checker.PriorityOrder; len(got) != 2 || got[0] != "my_src" || got[1] != "second" {
		t.Fatalf("priority not cleaned: %#v", got)
	}

	var checkerCfg map[string]any
	raw, err := os.ReadFile(filepath.Join(dir, "checker_config.json"))
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(raw, &checkerCfg); err != nil {
		t.Fatal(err)
	}
	if checkerCfg["max_servers"].(float64) != float64(saved.Checker.MaxServers) {
		t.Fatalf("checker config max_servers = %v", checkerCfg["max_servers"])
	}
	extra, ok := checkerCfg["extra_sources"].([]any)
	if !ok || len(extra) != 1 {
		t.Fatalf("extra_sources = %#v", checkerCfg["extra_sources"])
	}
	if checkerCfg["state_dir"] != dir {
		t.Fatalf("state_dir = %v", checkerCfg["state_dir"])
	}
	// The panel settings file must round-trip through loadSettings.
	loaded, err := svc.loadSettings()
	if err != nil || !loaded.DefaultEnabled || loaded.Users["sub1"].Preset != "fast" {
		t.Fatalf("loadSettings = %+v, %v", loaded, err)
	}
}

func TestValidateSettingsRejectsUnknownPresetForUser(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("XUI_WL_STATUS_DIR", dir)
	svc := &WlService{}
	st := svc.defaultSettings()
	st.Users = map[string]entity.WlUserSetting{"sub1": {WLEnabled: true, Preset: "nope"}}
	if _, err := svc.SaveSettings(st); err == nil {
		t.Fatal("expected error for unknown preset")
	}
}

func TestPrepareSubscriptionRankingAndUsage(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("XUI_WL_STATUS_DIR", dir)
	status := `{"status":{"selected":[` +
		`{"label":"Slow DE","host":"198.51.100.10","port":443,"net":"tcp","sec":"reality","exit_iso":"DE","tcp_ms":300,"ttfb_ms":400,"speed_mbps":20,"uri":"vless://slow"},` +
		`{"label":"Fast NL","host":"198.51.100.11","port":443,"net":"tcp","sec":"reality","exit_iso":"NL","tcp_ms":50,"ttfb_ms":60,"speed_mbps":200,"uri":"vless://fast"},` +
		`{"label":"Mid RU","host":"198.51.100.12","port":443,"net":"tcp","sec":"reality","exit_iso":"RU","tcp_ms":20,"ttfb_ms":30,"speed_mbps":80,"uri":"vless://mid"}` +
		`]}}`
	writeWlSettingsTestStatus(t, dir, "wl_remote_status.json", status)
	svc := &WlService{}
	st := svc.defaultSettings()
	st.DefaultEnabled = false
	st.Checkers = []entity.WlCheckerSource{{ID: "home", TitleKey: "pages.wl.sources.home", Type: "file", Location: "wl_remote_status.json", Enabled: true}}
	st.Checker.MaxServers = 3
	// speed preset should put Fast NL first, ping preset should put Mid RU first.
	st.Users = map[string]entity.WlUserSetting{"sub_new": {WLEnabled: true, Preset: "speed"}}
	if _, err := svc.SaveSettings(st); err != nil {
		t.Fatal(err)
	}
	links := svc.PrepareSubscription("sub_new", "", "raw", "203.0.113.5", "TestAgent/1.0")
	if len(links) != 3 || links[0] != "vless://fast" {
		t.Fatalf("speed links = %#v", links)
	}
	links = svc.PrepareSubscription("sub_new", "ping", "raw", "203.0.113.5", "TestAgent/1.0")
	if len(links) != 3 || links[0] != "vless://mid" {
		t.Fatalf("ping links = %#v", links)
	}
	if got := svc.PrepareSubscription("sub_off", "", "raw", "203.0.113.5", "TestAgent/1.0"); len(got) != 0 {
		t.Fatalf("default off should not deliver WL: %#v", got)
	}
	usage := svc.getUsage()
	u, ok := usage.Users["sub_new"]
	if !ok || u.Requests != 2 || u.WLRequests != 2 || u.LastWLCount != 3 {
		t.Fatalf("usage = %+v", usage)
	}
	if off, ok := usage.Users["sub_off"]; !ok || off.Requests != 1 || off.WLRequests != 0 {
		t.Fatalf("off usage = %+v", off)
	}
}
