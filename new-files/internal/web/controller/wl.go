package controller

import (
	"github.com/mhsanaei/3x-ui/v3/internal/web/service"

	"github.com/gin-gonic/gin"
)

// WlController exposes the read-only white-list checker overview to the panel.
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
}

func (a *WlController) servers(c *gin.Context) {
	overview, err := a.wlService.GetOverview()
	jsonObj(c, overview, err)
}
