package controller

import (
	"github.com/mhsanaei/3x-ui/v3/internal/web/entity"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service"

	"github.com/gin-gonic/gin"
)

// WlController exposes the white-list checker overview and its panel settings.
type WlController struct {
	wlService service.WlService
}

func NewWlController(g *gin.RouterGroup) *WlController {
	a := &WlController{}
	a.initRouter(g)
	return a
}

func (a *WlController) initRouter(g *gin.RouterGroup) {
	g.GET("/servers", a.servers)
	g.GET("/rescan", a.rescanStatus)
	g.POST("/rescan", a.rescan)
	g.POST("/settings", a.saveSettings)
}

func (a *WlController) servers(c *gin.Context) {
	overview, err := a.wlService.GetOverview()
	jsonObj(c, overview, err)
}

func (a *WlController) saveSettings(c *gin.Context) {
	var settings entity.WlPanelSettings
	if err := c.ShouldBindJSON(&settings); err != nil {
		jsonObj(c, nil, err)
		return
	}
	if _, err := a.wlService.SaveSettings(settings); err != nil {
		jsonObj(c, nil, err)
		return
	}
	overview, err := a.wlService.GetOverview()
	jsonObj(c, overview, err)
}
