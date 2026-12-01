package controller

import (
	"net/http"
	"strconv"

	"github.com/QuantumNous/new-api/model"

	"github.com/gin-gonic/gin"
)

func channelRatingWindowHours(c *gin.Context) int {
	hours := model.ChannelRatingWindowDefaultHours
	if rawHours := c.Query("hours"); rawHours != "" {
		if parsed, err := strconv.Atoi(rawHours); err == nil && parsed > 0 {
			hours = parsed
		}
	}
	return hours
}

// GetChannelRatings returns the supplier credit rating of every channel over
// a rolling window (default 7 days, ?hours= to override). Admin-only: the
// payload carries real channel names for internal operations. Customer
// surfaces must never proxy this response; they may only receive a channel's
// public alias plus its score/grade.
func GetChannelRatings(c *gin.Context) {
	ratings, err := model.GetChannelRatings(channelRatingWindowHours(c))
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

// GetPublicChannelRatings is the anonymous storefront view of supplier
// credit: only channels with a public alias and an earned score appear, and
// the payload contains nothing but the alias and its public metrics. It must
// never be widened to the admin payload above.
func GetPublicChannelRatings(c *gin.Context) {
	ratings, err := model.GetPublicChannelRatings(channelRatingWindowHours(c))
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
