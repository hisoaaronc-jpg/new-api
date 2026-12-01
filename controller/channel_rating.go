package controller

import (
	"net/http"
	"strconv"

	"github.com/QuantumNous/new-api/model"

	"github.com/gin-gonic/gin"
)

// GetChannelRatings returns the supplier credit rating of every channel over
// a rolling window (default 7 days, ?hours= to override). Admin-only: the
// payload carries real channel names for internal operations. Customer
// surfaces must never proxy this response; they may only receive a channel's
// public alias plus its score/grade.
func GetChannelRatings(c *gin.Context) {
	hours := model.ChannelRatingWindowDefaultHours
	if rawHours := c.Query("hours"); rawHours != "" {
		if parsed, err := strconv.Atoi(rawHours); err == nil && parsed > 0 {
			hours = parsed
		}
	}
	ratings, err := model.GetChannelRatings(hours)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"success": false,
			"message": err.Error(),
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data":    ratings,
	})
}
