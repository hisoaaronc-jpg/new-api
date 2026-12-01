package model

import (
	"math"
	"sort"
	"time"
)

// Supplier credit rating: a 0-100 score per channel computed on read from the
// pre-aggregated channel perf buckets (channel_perf_metrics), over a rolling
// window (default 7 days). The score blends four components; the weights are
// fixed constants so a rating is reproducible from the stored buckets alone:
//
//	credit = 0.55 * successRate            (did requests succeed)
//	       + 0.20 * latencyScore           (how fast, on average)
//	       + 0.15 * stabilityScore         (how steady across time buckets)
//	       + 0.10 * errorMixScore          (failures skewed to client-side
//	                                          causes score better than
//	                                          server/network failures)
//
// latencyScore is 100 at or below creditLatencyFloorMs average latency and
// decreases linearly to 0 at creditLatencyCeilMs.
//
// stabilityScore is 100 - 2*sigma, clamped to [0,100], where sigma is the
// standard deviation (in percentage points) of the per-bucket success rates
// over buckets that saw traffic; a single active bucket means no observed
// instability and scores 100.
//
// errorMixScore is 100 * (1 - severeShare), where severeShare is the share of
// server + network errors among all errors; a channel with no errors scores
// 100.
//
// Channels with fewer than creditMinRequests requests in the window get no
// rating (grade "N/A", nil score): a handful of requests cannot support a
// credit judgement.
const (
	creditWeightSuccessRate = 0.55
	creditWeightLatency     = 0.20
	creditWeightStability   = 0.15
	creditWeightErrorMix    = 0.10

	creditMinRequests    = 30
	creditLatencyFloorMs = 1000
	creditLatencyCeilMs  = 15000

	ChannelRatingWindowDefaultHours = 24 * 7
	ChannelRatingWindowMaxHours     = 24 * 30
)

// ChannelRating is the admin view of one channel's credit standing. It is an
// admin-only DTO: it carries the channel's real name for internal use and
// must never be served to customer-facing surfaces, which may only ever see
// PublicAlias plus the score/grade.
type ChannelRating struct {
	ChannelId        int      `json:"channel_id"`
	ChannelName      string   `json:"channel_name"`
	PublicAlias      string   `json:"public_alias"`
	Status           int      `json:"status"`
	RequestCount     int64    `json:"request_count"`
	SuccessCount     int64    `json:"success_count"`
	SuccessRate      float64  `json:"success_rate"`
	AvgLatencyMs     int64    `json:"avg_latency_ms"`
	ClientErrorCount int64    `json:"client_error_count"`
	RateLimitCount   int64    `json:"rate_limit_count"`
	ServerErrorCount int64    `json:"server_error_count"`
	NetworkErrorCnt  int64    `json:"network_error_count"`
	UnknownErrorCnt  int64    `json:"unknown_error_count"`
	CreditScore      *float64 `json:"credit_score"`
	Grade            string   `json:"grade"`
	WindowHours      int      `json:"window_hours"`
}

func channelCreditGrade(score float64) string {
	switch {
	case score >= 90:
		return "S"
	case score >= 80:
		return "A"
	case score >= 65:
		return "B"
	case score >= 50:
		return "C"
	default:
		return "D"
	}
}

// ComputeChannelCreditScore is the pure scoring function over one channel's
// window summary and its per-bucket rows.
func ComputeChannelCreditScore(summary ChannelPerfSummary, buckets []ChannelPerfMetric) (score float64, grade string, hasRating bool) {
	if summary.RequestCount < creditMinRequests {
		return 0, "N/A", false
	}
	successRate := float64(summary.SuccessCount) / float64(summary.RequestCount) * 100

	avgLatencyMs := summary.TotalLatencyMs / summary.RequestCount
	latencyScore := 100.0
	if avgLatencyMs > creditLatencyFloorMs {
		latencyScore = 100 * float64(creditLatencyCeilMs-avgLatencyMs) / float64(creditLatencyCeilMs-creditLatencyFloorMs)
		latencyScore = min(max(latencyScore, 0), 100)
	}

	stabilityScore := 100.0
	rates := make([]float64, 0, len(buckets))
	for _, bucket := range buckets {
		if bucket.RequestCount > 0 {
			rates = append(rates, float64(bucket.SuccessCount)/float64(bucket.RequestCount)*100)
		}
	}
	if len(rates) > 1 {
		mean := 0.0
		for _, rate := range rates {
			mean += rate
		}
		mean /= float64(len(rates))
		variance := 0.0
		for _, rate := range rates {
			variance += (rate - mean) * (rate - mean)
		}
		sigma := math.Sqrt(variance / float64(len(rates)))
		stabilityScore = min(max(100-2*sigma, 0), 100)
	}

	errorTotal := summary.RequestCount - summary.SuccessCount
	errorMixScore := 100.0
	if errorTotal > 0 {
		severe := summary.ServerErrorCount + summary.NetworkErrorCnt
		errorMixScore = 100 * (1 - float64(severe)/float64(errorTotal))
	}

	score = creditWeightSuccessRate*successRate +
		creditWeightLatency*latencyScore +
		creditWeightStability*stabilityScore +
		creditWeightErrorMix*errorMixScore
	score = math.Round(score*100) / 100
	return score, channelCreditGrade(score), true
}

// GetChannelRatings assembles the rating view for every channel, including
// channels with no traffic in the window (they report grade "N/A").
func GetChannelRatings(windowHours int) ([]ChannelRating, error) {
	if windowHours <= 0 {
		windowHours = ChannelRatingWindowDefaultHours
	}
	windowHours = min(windowHours, ChannelRatingWindowMaxHours)
	endTs := time.Now().Unix()
	startTs := endTs - int64(windowHours)*3600

	summaries, err := GetChannelPerfSummaries(startTs, endTs)
	if err != nil {
		return nil, err
	}
	summaryByChannel := make(map[int]ChannelPerfSummary, len(summaries))
	for _, summary := range summaries {
		summaryByChannel[summary.ChannelId] = summary
	}

	bucketsByChannel := make(map[int][]ChannelPerfMetric)
	for _, summary := range summaries {
		if summary.RequestCount >= creditMinRequests {
			bucketsByChannel[summary.ChannelId] = nil
		}
	}
	if len(bucketsByChannel) > 0 {
		buckets, err := GetAllChannelPerfBuckets(startTs, endTs)
		if err != nil {
			return nil, err
		}
		for _, bucket := range buckets {
			if _, wanted := bucketsByChannel[bucket.ChannelId]; wanted {
				bucketsByChannel[bucket.ChannelId] = append(bucketsByChannel[bucket.ChannelId], bucket)
			}
		}
	}

	var channels []*Channel
	if err := DB.Omit("key").Find(&channels).Error; err != nil {
		return nil, err
	}

	ratings := make([]ChannelRating, 0, len(channels))
	for _, channel := range channels {
		rating := ChannelRating{
			ChannelId:   channel.Id,
			ChannelName: channel.Name,
			PublicAlias: channel.PublicAlias,
			Status:      channel.Status,
			Grade:       "N/A",
			WindowHours: windowHours,
		}
		if summary, ok := summaryByChannel[channel.Id]; ok {
			rating.RequestCount = summary.RequestCount
			rating.SuccessCount = summary.SuccessCount
			rating.ClientErrorCount = summary.ClientErrorCount
			rating.RateLimitCount = summary.RateLimitCount
			rating.ServerErrorCount = summary.ServerErrorCount
			rating.NetworkErrorCnt = summary.NetworkErrorCnt
			rating.UnknownErrorCnt = summary.UnknownErrorCnt
			if summary.RequestCount > 0 {
				rating.SuccessRate = math.Round(float64(summary.SuccessCount)/float64(summary.RequestCount)*100*100) / 100
				rating.AvgLatencyMs = summary.TotalLatencyMs / summary.RequestCount
			}
			if score, grade, hasRating := ComputeChannelCreditScore(summary, bucketsByChannel[channel.Id]); hasRating {
				rating.CreditScore = &score
				rating.Grade = grade
			}
		}
		ratings = append(ratings, rating)
	}

	sort.Slice(ratings, func(i, j int) bool {
		left, right := ratings[i], ratings[j]
		if (left.CreditScore == nil) != (right.CreditScore == nil) {
			return left.CreditScore != nil
		}
		if left.CreditScore != nil && right.CreditScore != nil && *left.CreditScore != *right.CreditScore {
			return *left.CreditScore > *right.CreditScore
		}
		return left.RequestCount > right.RequestCount
	})
	return ratings, nil
}

// PublicChannelRating is the public view of one channel's credit standing.
// It is the only channel representation an anonymous surface may ever see:
// the public alias is the channel's sole identity here, and the struct
// deliberately has no channel id, real name, status, or any upstream field,
// so nothing about the supply side can leak through this payload.
type PublicChannelRating struct {
	Alias        string  `json:"alias"`
	CreditScore  float64 `json:"credit_score"`
	Grade        string  `json:"grade"`
	SuccessRate  float64 `json:"success_rate"`
	AvgLatencyMs int64   `json:"avg_latency_ms"`
	RequestCount int64   `json:"request_count"`
	WindowHours  int     `json:"window_hours"`
}

// GetPublicChannelRatings returns the public ratings list: only channels
// that carry a public alias and earned a credit score in the window. A
// non-nil CreditScore already implies the window sample met the minimum
// request threshold, so unrated channels never appear here.
func GetPublicChannelRatings(windowHours int) ([]PublicChannelRating, error) {
	ratings, err := GetChannelRatings(windowHours)
	if err != nil {
		return nil, err
	}
	public := make([]PublicChannelRating, 0, len(ratings))
	for _, rating := range ratings {
		if rating.PublicAlias == "" || rating.CreditScore == nil {
			continue
		}
		public = append(public, PublicChannelRating{
			Alias:        rating.PublicAlias,
			CreditScore:  *rating.CreditScore,
			Grade:        rating.Grade,
			SuccessRate:  rating.SuccessRate,
			AvgLatencyMs: rating.AvgLatencyMs,
			RequestCount: rating.RequestCount,
			WindowHours:  rating.WindowHours,
		})
	}
	return public, nil
}
