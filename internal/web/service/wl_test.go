package service

import (
	"os"
	"path/filepath"
	"testing"
)

func writeWlTestFile(t *testing.T, dir, name, content string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o600); err != nil {
		t.Fatalf("write %s: %v", name, err)
	}
}

func TestWlServiceReadsHomeAndReserve(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("XUI_WL_STATUS_DIR", dir)
	writeWlTestFile(t, dir, "wl_remote_status.json", `{
		"received_at_utc": "2026-12-15T06:59:00Z",
		"pushed_at_utc": "2026-12-15T06:58:50Z",
		"source_host": "home-checker/wl-checker",
		"count": 2,
		"status": {
			"result": "ok",
			"selected": [
				{"label": "⚪ LTE · Белые списки 1 🇺🇸", "host": "198.51.100.10", "port": 443, "net": "tcp", "sec": "tls", "exit_iso": "US", "tcp_ms": 42.5, "ttfb_ms": 120, "speed_mbps": 18.3, "from_cache": true, "uri": "vless://uuid@198.51.100.10:443?type=tcp&security=tls#node1"},
				{"host": "203.0.113.7", "port": 8443, "uri": "vless://uuid@203.0.113.7:8443?type=ws&security=tls#node2"}
			]
		}
	}`)
	writeWlTestFile(t, dir, "wl_status.json", `{
		"updated_at": "2026-12-15T07:00:00Z",
		"result": "ok",
		"selected": [
			{"name": "Reserve DE", "address": "192.0.2.5", "port": "443", "net": "tcp", "sec": "reality", "exit_iso": "DE", "speed_mbps": "22.7", "tcp_ms": "95", "ttfb_ms": 210, "from_cache": false}
		]
	}`)
	writeWlTestFile(t, dir, "wl_freshness.json", `{"publication": {"result": "ok", "published_at_utc": "2026-12-15T06:59:01Z", "age_seconds": 42, "published_count": 2}}`)

	svc := &WlService{}
	overview, err := svc.GetOverview()
	if err != nil {
		t.Fatalf("GetOverview: %v", err)
	}
	if overview.StatusDir != dir {
		t.Fatalf("StatusDir = %q, want %q", overview.StatusDir, dir)
	}
	if len(overview.Sources) != 2 {
		t.Fatalf("sources = %d, want 2", len(overview.Sources))
	}

	home := overview.Sources[0]
	if home.ID != "home" || !home.Available || home.Count != 2 {
		t.Fatalf("home source = %+v", home)
	}
	if home.SourceHost != "home-checker/wl-checker" || home.Result != "ok" || home.UpdatedAt != "2026-12-15T06:59:00Z" || home.PushedAt != "2026-12-15T06:58:50Z" {
		t.Fatalf("home metadata = %+v", home)
	}
	first := home.Servers[0]
	if first.Label != "⚪ LTE · Белые списки 1 🇺🇸" || first.Host != "198.51.100.10" || first.Port != 443 || first.ExitISO != "US" || first.TcpMs != 42.5 || first.TtfbMs != 120 || first.SpeedMbps != 18.3 || !first.FromCache {
		t.Fatalf("first home server = %+v", first)
	}
	second := home.Servers[1]
	if second.Host != "203.0.113.7" || second.Port != 8443 || second.Net != "ws" || second.Sec != "tls" || second.Label != "node2" {
		t.Fatalf("second home server = %+v", second)
	}

	reserve := overview.Sources[1]
	if reserve.ID != "reserve" || !reserve.Available || reserve.Count != 1 {
		t.Fatalf("reserve source = %+v", reserve)
	}
	r := reserve.Servers[0]
	if r.Label != "Reserve DE" || r.Host != "192.0.2.5" || r.Port != 443 || r.ExitISO != "DE" || r.SpeedMbps != 22.7 || r.TcpMs != 95 || r.TtfbMs != 210 || r.FromCache {
		t.Fatalf("reserve server = %+v", r)
	}
	if !overview.FreshnessAvailable || overview.Freshness["publication"] == nil {
		t.Fatalf("freshness not loaded: %+v", overview.Freshness)
	}
}

func TestWlServiceMissingFiles(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("XUI_WL_STATUS_DIR", dir)
	overview, err := (&WlService{}).GetOverview()
	if err != nil {
		t.Fatalf("GetOverview: %v", err)
	}
	for _, src := range overview.Sources {
		if src.Available {
			t.Fatalf("%s should be unavailable", src.ID)
		}
		if src.Error == "" {
			t.Fatalf("%s missing error", src.ID)
		}
		if src.Servers == nil {
			t.Fatalf("%s servers should be an empty array, not null", src.ID)
		}
	}
	if overview.FreshnessAvailable {
		t.Fatalf("freshness should be unavailable")
	}
}

func TestWlServiceMalformedFile(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("XUI_WL_STATUS_DIR", dir)
	writeWlTestFile(t, dir, "wl_remote_status.json", `{not json`)
	overview, err := (&WlService{}).GetOverview()
	if err != nil {
		t.Fatalf("GetOverview: %v", err)
	}
	if overview.Sources[0].Available || overview.Sources[0].Error == "" {
		t.Fatalf("malformed home file should be unavailable with error: %+v", overview.Sources[0])
	}
}

func TestWlServiceGenericWrapperFallback(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("XUI_WL_STATUS_DIR", dir)
	writeWlTestFile(t, dir, "wl_status.json", `{"data": {"proxies": [{"remark": "Fallback", "server": "198.51.100.20", "server_port": 2096, "network": "ws", "security": "tls"}]}}`)
	overview, err := (&WlService{}).GetOverview()
	if err != nil {
		t.Fatalf("GetOverview: %v", err)
	}
	src := overview.Sources[1]
	if !src.Available || src.Count != 1 || src.Servers[0].Label != "Fallback" || src.Servers[0].Host != "198.51.100.20" || src.Servers[0].Port != 2096 {
		t.Fatalf("fallback parse = %+v", src)
	}
}
