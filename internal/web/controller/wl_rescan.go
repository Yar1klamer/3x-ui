package controller

import (
	"context"
	"encoding/json"
	"errors"
	"os/exec"
	"time"

	"github.com/gin-gonic/gin"
)

type wlRunState struct {
	State  string `json:"state"`
	Source string `json:"source"`
	Count  int    `json:"count"`
}

func wlRun(c *gin.Context, action, source string) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 5*time.Second)
	defer cancel()
	output, err := exec.CommandContext(ctx, "/usr/local/libexec/x-ui-wl-rescan", action, source).Output()
	if err != nil {
		jsonObj(c, nil, errors.New("WL rescan coordinator unavailable"))
		return
	}
	var status wlRunState
	if err := json.Unmarshal(output, &status); err != nil {
		jsonObj(c, nil, errors.New("invalid WL rescan status"))
		return
	}
	jsonObj(c, status, nil)
}

func (a *WlController) rescanStatus(c *gin.Context) { wlRun(c, "status", "") }

func (a *WlController) rescan(c *gin.Context) {
	var request struct {
		Source string `json:"source" form:"source"`
	}
	if c.ShouldBind(&request) != nil || (request.Source != "all" && request.Source != "home" && request.Source != "reserve") {
		jsonObj(c, nil, errors.New("invalid checker selection"))
		return
	}
	wlRun(c, "start", request.Source)
}
