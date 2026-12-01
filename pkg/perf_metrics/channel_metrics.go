package perfmetrics

import (
	"sync"
	"sync/atomic"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting/perf_metrics_setting"
)

// Channel-dimension sampling: the supplier-rating counterpart of the
// model x group buckets above. Samples are attributed to the channel that
// ultimately served the relay (RelayInfo.GetChannelID()) or ran the task, and
// only recorded for outcomes that already count as health samples, so
// business rejections never damage a channel's credit.

type channelBucketKey struct {
	channelId int
	bucketTs  int64
}

type channelCounters struct {
	requestCount    int64
	successCount    int64
	totalLatencyMs  int64
	clientErrCount  int64
	rateLimitCount  int64
	serverErrCount  int64
	networkErrCount int64
	unknownErrCount int64
}

type atomicChannelBucket struct {
	requestCount    atomic.Int64
	successCount    atomic.Int64
	totalLatencyMs  atomic.Int64
	clientErrCount  atomic.Int64
	rateLimitCount  atomic.Int64
	serverErrCount  atomic.Int64
	networkErrCount atomic.Int64
	unknownErrCount atomic.Int64
}

func (b *atomicChannelBucket) add(success bool, latencyMs int64, errorClass int) {
	b.requestCount.Add(1)
	if latencyMs > 0 {
		b.totalLatencyMs.Add(latencyMs)
	}
	if success {
		b.successCount.Add(1)
		return
	}
	switch errorClass {
	case model.ChannelErrorClient:
		b.clientErrCount.Add(1)
	case model.ChannelErrorRateLimit:
		b.rateLimitCount.Add(1)
	case model.ChannelErrorServer:
		b.serverErrCount.Add(1)
	case model.ChannelErrorNetwork:
		b.networkErrCount.Add(1)
	default:
		b.unknownErrCount.Add(1)
	}
}

func (b *atomicChannelBucket) drain() channelCounters {
	return channelCounters{
		requestCount:    b.requestCount.Swap(0),
		successCount:    b.successCount.Swap(0),
		totalLatencyMs:  b.totalLatencyMs.Swap(0),
		clientErrCount:  b.clientErrCount.Swap(0),
		rateLimitCount:  b.rateLimitCount.Swap(0),
		serverErrCount:  b.serverErrCount.Swap(0),
		networkErrCount: b.networkErrCount.Swap(0),
		unknownErrCount: b.unknownErrCount.Swap(0),
	}
}

func (b *atomicChannelBucket) addCounters(c channelCounters) {
	if c.requestCount != 0 {
		b.requestCount.Add(c.requestCount)
	}
	if c.successCount != 0 {
		b.successCount.Add(c.successCount)
	}
	if c.totalLatencyMs != 0 {
		b.totalLatencyMs.Add(c.totalLatencyMs)
	}
	if c.clientErrCount != 0 {
		b.clientErrCount.Add(c.clientErrCount)
	}
	if c.rateLimitCount != 0 {
		b.rateLimitCount.Add(c.rateLimitCount)
	}
	if c.serverErrCount != 0 {
		b.serverErrCount.Add(c.serverErrCount)
	}
	if c.networkErrCount != 0 {
		b.networkErrCount.Add(c.networkErrCount)
	}
	if c.unknownErrCount != 0 {
		b.unknownErrCount.Add(c.unknownErrCount)
	}
}

var channelHotBuckets sync.Map

// RecordChannelSample records one finished relay or task against its channel.
func RecordChannelSample(channelId int, success bool, latencyMs int64, errorClass int) {
	setting := perf_metrics_setting.GetSetting()
	if !setting.Enabled || channelId <= 0 {
		return
	}
	if latencyMs < 0 {
		latencyMs = 0
	}
	key := channelBucketKey{
		channelId: channelId,
		bucketTs:  bucketStart(time.Now().Unix()),
	}
	actual, _ := channelHotBuckets.LoadOrStore(key, &atomicChannelBucket{})
	actual.(*atomicChannelBucket).add(success, latencyMs, errorClass)
}

// classifyChannelError maps a failed relay onto a coarse error class.
// Transport-level failures are recognized by their error code first: the
// relay layer wraps them with a synthetic 500/504 status, so the status
// alone would misfile them as upstream server errors. Otherwise the class
// comes from the upstream HTTP status — the root error's status wins, then
// the stream outcome's status; no status at all means the request never got
// an upstream response and also counts as network.
func classifyChannelError(info *relaycommon.RelayInfo, apiErr *types.NewAPIError) int {
	status := 0
	if apiErr != nil {
		root := rootAPIError(apiErr)
		switch root.GetErrorCode() {
		case types.ErrorCodeDoRequestFailed, types.ErrorCodeChannelResponseTimeExceeded, types.ErrorCodeReadResponseBodyFailed:
			return model.ChannelErrorNetwork
		}
		status = root.StatusCode
	}
	if status == 0 && info != nil && info.StreamStatus != nil {
		status = info.StreamStatus.OutcomeSnapshot().ErrorStatus
	}
	switch {
	case status == 429:
		return model.ChannelErrorRateLimit
	case status >= 400 && status < 500:
		return model.ChannelErrorClient
	case status >= 500:
		return model.ChannelErrorServer
	default:
		return model.ChannelErrorNetwork
	}
}

func flushChannelBuckets() {
	currentBucket := bucketStart(time.Now().Unix())
	channelHotBuckets.Range(func(key, value any) bool {
		k := key.(channelBucketKey)
		if k.bucketTs >= currentBucket {
			return true
		}

		bucket := value.(*atomicChannelBucket)
		drained := bucket.drain()
		if drained.requestCount == 0 {
			if k.bucketTs < bucketStart(time.Now().Add(-24*time.Hour).Unix()) {
				channelHotBuckets.Delete(key)
			}
			return true
		}

		err := model.UpsertChannelPerfMetric(&model.ChannelPerfMetric{
			ChannelId:        k.channelId,
			BucketTs:         k.bucketTs,
			RequestCount:     drained.requestCount,
			SuccessCount:     drained.successCount,
			TotalLatencyMs:   drained.totalLatencyMs,
			ClientErrorCount: drained.clientErrCount,
			RateLimitCount:   drained.rateLimitCount,
			ServerErrorCount: drained.serverErrCount,
			NetworkErrorCnt:  drained.networkErrCount,
			UnknownErrorCnt:  drained.unknownErrCount,
		})
		if err != nil {
			bucket.addCounters(drained)
			common.SysError(common.LogText("failed to flush channel perf metric bucket channel=%d bucket=%d: %s", k.channelId, k.bucketTs, err.Error()))
			return true
		}

		if k.bucketTs < bucketStart(time.Now().Add(-24*time.Hour).Unix()) {
			channelHotBuckets.Delete(key)
		}
		return true
	})
}

func cleanupExpiredChannelMetrics(retentionDays int) {
	if retentionDays <= 0 {
		return
	}
	cutoff := time.Now().Add(-time.Duration(retentionDays) * 24 * time.Hour).Unix()
	if err := model.DeleteChannelPerfMetricsBefore(cutoff); err != nil {
		common.SysError(common.LogText("failed to cleanup expired channel perf metrics: %s", err.Error()))
	}
}
