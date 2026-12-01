package model

import (
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// ChannelPerfMetric stores aggregated relay performance metrics per channel,
// mirroring PerfMetric (which is keyed by model x group). It is the data
// layer behind supplier credit ratings: request volume, successes, latency
// and a coarse error distribution, bucketed by the perf-metrics bucket size.
//
// Error classes are deliberately coarse and derived from the upstream HTTP
// status of a failed sample:
//
//	0 none (successful samples carry no error class)
//	1 client  - upstream 4xx other than 429 (bad request, auth, not found...)
//	2 rate limit - upstream 429
//	3 server  - upstream 5xx
//	4 network - transport failure / timeout / no upstream response at all
//	5 unknown - failure without any classifiable signal (async tasks)
const (
	ChannelErrorNone      = 0
	ChannelErrorClient    = 1
	ChannelErrorRateLimit = 2
	ChannelErrorServer    = 3
	ChannelErrorNetwork   = 4
	ChannelErrorUnknown   = 5
)

type ChannelPerfMetric struct {
	Id               int   `json:"id" gorm:"primaryKey"`
	ChannelId        int   `json:"channel_id" gorm:"uniqueIndex:idx_channel_perf_bucket,priority:1;index:idx_channel_perf_channel"`
	BucketTs         int64 `json:"bucket_ts" gorm:"uniqueIndex:idx_channel_perf_bucket,priority:2;index:idx_channel_perf_bucket_ts"`
	RequestCount     int64 `json:"-" gorm:"default:0"`
	SuccessCount     int64 `json:"-" gorm:"default:0"`
	TotalLatencyMs   int64 `json:"-" gorm:"default:0"`
	ClientErrorCount int64 `json:"-" gorm:"default:0"`
	RateLimitCount   int64 `json:"-" gorm:"default:0"`
	ServerErrorCount int64 `json:"-" gorm:"default:0"`
	NetworkErrorCnt  int64 `json:"-" gorm:"default:0"`
	UnknownErrorCnt  int64 `json:"-" gorm:"default:0"`
}

func (ChannelPerfMetric) TableName() string {
	return "channel_perf_metrics"
}

func UpsertChannelPerfMetric(metric *ChannelPerfMetric) error {
	if metric == nil || metric.RequestCount == 0 {
		return nil
	}
	return DB.Clauses(clause.OnConflict{
		Columns: []clause.Column{
			{Name: "channel_id"},
			{Name: "bucket_ts"},
		},
		DoUpdates: clause.Assignments(map[string]any{
			"request_count":      gorm.Expr("channel_perf_metrics.request_count + ?", metric.RequestCount),
			"success_count":      gorm.Expr("channel_perf_metrics.success_count + ?", metric.SuccessCount),
			"total_latency_ms":   gorm.Expr("channel_perf_metrics.total_latency_ms + ?", metric.TotalLatencyMs),
			"client_error_count": gorm.Expr("channel_perf_metrics.client_error_count + ?", metric.ClientErrorCount),
			"rate_limit_count":   gorm.Expr("channel_perf_metrics.rate_limit_count + ?", metric.RateLimitCount),
			"server_error_count": gorm.Expr("channel_perf_metrics.server_error_count + ?", metric.ServerErrorCount),
			"network_error_cnt":  gorm.Expr("channel_perf_metrics.network_error_cnt + ?", metric.NetworkErrorCnt),
			"unknown_error_cnt":  gorm.Expr("channel_perf_metrics.unknown_error_cnt + ?", metric.UnknownErrorCnt),
		}),
	}).Create(metric).Error
}

// ChannelPerfSummary is the window aggregate for one channel.
type ChannelPerfSummary struct {
	ChannelId        int   `json:"channel_id"`
	RequestCount     int64 `json:"request_count"`
	SuccessCount     int64 `json:"success_count"`
	TotalLatencyMs   int64 `json:"total_latency_ms"`
	ClientErrorCount int64 `json:"client_error_count"`
	RateLimitCount   int64 `json:"rate_limit_count"`
	ServerErrorCount int64 `json:"server_error_count"`
	NetworkErrorCnt  int64 `json:"network_error_count"`
	UnknownErrorCnt  int64 `json:"unknown_error_count"`
}

// GetChannelPerfSummaries aggregates every channel's buckets in the window.
func GetChannelPerfSummaries(startTs int64, endTs int64) ([]ChannelPerfSummary, error) {
	var summaries []ChannelPerfSummary
	err := DB.Model(&ChannelPerfMetric{}).
		Select("channel_id, SUM(request_count) as request_count, SUM(success_count) as success_count, SUM(total_latency_ms) as total_latency_ms, SUM(client_error_count) as client_error_count, SUM(rate_limit_count) as rate_limit_count, SUM(server_error_count) as server_error_count, SUM(network_error_cnt) as network_error_cnt, SUM(unknown_error_cnt) as unknown_error_cnt").
		Where("bucket_ts >= ? AND bucket_ts <= ?", startTs, endTs).
		Group("channel_id").
		Having("SUM(request_count) > 0").
		Find(&summaries).Error
	return summaries, err
}

// GetChannelPerfBuckets returns one channel's per-bucket rows in the window,
// used for the stability component of the credit score.
func GetChannelPerfBuckets(channelId int, startTs int64, endTs int64) ([]ChannelPerfMetric, error) {
	var metrics []ChannelPerfMetric
	err := DB.Model(&ChannelPerfMetric{}).
		Where("channel_id = ? AND bucket_ts >= ? AND bucket_ts <= ?", channelId, startTs, endTs).
		Order("bucket_ts ASC").
		Find(&metrics).Error
	return metrics, err
}

// GetAllChannelPerfBuckets returns every channel's per-bucket rows in the
// window, used for the stability component of the credit score.
func GetAllChannelPerfBuckets(startTs int64, endTs int64) ([]ChannelPerfMetric, error) {
	var metrics []ChannelPerfMetric
	err := DB.Model(&ChannelPerfMetric{}).
		Where("bucket_ts >= ? AND bucket_ts <= ?", startTs, endTs).
		Order("channel_id ASC, bucket_ts ASC").
		Find(&metrics).Error
	return metrics, err
}

func DeleteChannelPerfMetricsBefore(cutoffTs int64) error {
	if cutoffTs <= 0 {
		return nil
	}
	return DB.Where("bucket_ts < ?", cutoffTs).Delete(&ChannelPerfMetric{}).Error
}
