package model

import (
	"os"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/schema"
)

func TestComputeChannelCreditScore(t *testing.T) {
	bucket := func(requests, successes int64) ChannelPerfMetric {
		return ChannelPerfMetric{RequestCount: requests, SuccessCount: successes}
	}
	for _, tc := range []struct {
		name      string
		summary   ChannelPerfSummary
		buckets   []ChannelPerfMetric
		wantScore float64
		wantGrade string
		wantRated bool
	}{
		{
			name: "perfect channel scores 100 and grades S",
			summary: ChannelPerfSummary{
				RequestCount: 1000, SuccessCount: 1000, TotalLatencyMs: 500_000,
			},
			buckets:   []ChannelPerfMetric{bucket(500, 500), bucket(500, 500)},
			wantScore: 100, wantGrade: "S", wantRated: true,
		},
		{
			name: "below the minimum sample there is no rating",
			summary: ChannelPerfSummary{
				RequestCount: creditMinRequests - 1, SuccessCount: creditMinRequests - 1, TotalLatencyMs: 1,
			},
			buckets:   []ChannelPerfMetric{bucket(creditMinRequests-1, creditMinRequests-1)},
			wantScore: 0, wantGrade: "N/A", wantRated: false,
		},
		{
			// success 90% -> 49.5; avg latency 8000ms -> 50 * 0.20 = 10;
			// bucket rates 80/100 -> sigma 10 -> stability 80 * 0.15 = 12;
			// 100 errors, 50 severe -> mix 50 * 0.10 = 5. Total 76.5 -> B.
			name: "mixed channel lands in B",
			summary: ChannelPerfSummary{
				RequestCount: 1000, SuccessCount: 900, TotalLatencyMs: 8_000_000,
				ClientErrorCount: 50, ServerErrorCount: 30, NetworkErrorCnt: 20,
			},
			buckets:   []ChannelPerfMetric{bucket(500, 400), bucket(500, 500)},
			wantScore: 76.5, wantGrade: "B", wantRated: true,
		},
		{
			// success 40% -> 22; latency above the ceiling -> 0; a single
			// bucket has no observed instability -> 15; every error severe
			// -> 0. Total 37 -> D.
			name: "failing slow channel lands in D",
			summary: ChannelPerfSummary{
				RequestCount: 100, SuccessCount: 40, TotalLatencyMs: 2_000_000,
				ServerErrorCount: 60,
			},
			buckets:   []ChannelPerfMetric{bucket(100, 40)},
			wantScore: 37, wantGrade: "D", wantRated: true,
		},
		{
			// success 95% -> 52.25; latency at the floor -> 20; stability
			// 100 -> 15; all errors client-side -> 10. Total 97.25 -> S.
			name: "client-side errors do not tank the error mix",
			summary: ChannelPerfSummary{
				RequestCount: 200, SuccessCount: 190, TotalLatencyMs: 100_000,
				ClientErrorCount: 10,
			},
			buckets:   []ChannelPerfMetric{bucket(100, 95), bucket(100, 95)},
			wantScore: 97.25, wantGrade: "S", wantRated: true,
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			score, grade, rated := ComputeChannelCreditScore(tc.summary, tc.buckets)
			assert.Equal(t, tc.wantRated, rated)
			assert.Equal(t, tc.wantGrade, grade)
			assert.InDelta(t, tc.wantScore, score, 0.001)
		})
	}
}

// setupChannelRatingTestDB swaps the package DB for a throwaway instance of
// the requested dialect, following the channel priority matrix pattern:
// SQLite always runs; MySQL/PostgreSQL run only when their DSN env is set.
func setupChannelRatingTestDB(t *testing.T, dialect string) *gorm.DB {
	t.Helper()
	var driver gorm.Dialector
	switch dialect {
	case "sqlite":
		driver = sqlite.Open(":memory:")
	case "mysql":
		dsn := os.Getenv("TEST_MYSQL_DSN")
		if dsn == "" {
			t.Skip("TEST_MYSQL_DSN not configured")
		}
		driver = mysql.Open(dsn)
	case "postgres":
		dsn := os.Getenv("TEST_POSTGRES_DSN")
		if dsn == "" {
			t.Skip("TEST_POSTGRES_DSN not configured")
		}
		driver = postgres.Open(dsn)
	}
	db, err := gorm.Open(driver, &gorm.Config{NamingStrategy: schema.NamingStrategy{TablePrefix: "rating_test_"}})
	require.NoError(t, err)
	sqlDB, err := db.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	previousDB, previousType := DB, common.MainDatabaseType()
	DB = db
	common.SetMainDatabaseType(common.DatabaseType(dialect))
	initCol()
	t.Cleanup(func() {
		_ = db.Migrator().DropTable(&ChannelPerfMetric{}, &Channel{})
		DB = previousDB
		common.SetMainDatabaseType(previousType)
		initCol()
		require.NoError(t, sqlDB.Close())
	})
	return db
}

func TestChannelPerfMetricUpsertAndRatings(t *testing.T) {
	for _, dialect := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(dialect, func(t *testing.T) {
			db := setupChannelRatingTestDB(t, dialect)
			require.NoError(t, db.AutoMigrate(&Channel{}, &ChannelPerfMetric{}))

			channels := []Channel{
				{Name: "rated-line", Key: "k1", Status: 1, PublicAlias: "Premium Line A"},
				{Name: "quiet-line", Key: "k2", Status: 1},
			}
			require.NoError(t, db.Create(&channels).Error)

			now := time.Now().Unix()
			bucketTs := now - now%3600
			// Two upserts into the same bucket must accumulate, not replace.
			for range 2 {
				require.NoError(t, UpsertChannelPerfMetric(&ChannelPerfMetric{
					ChannelId: channels[0].Id, BucketTs: bucketTs,
					RequestCount: 500, SuccessCount: 450, TotalLatencyMs: 4_000_000,
					ClientErrorCount: 25, ServerErrorCount: 15, NetworkErrorCnt: 10,
				}))
			}
			require.NoError(t, UpsertChannelPerfMetric(&ChannelPerfMetric{
				ChannelId: channels[0].Id, BucketTs: bucketTs - 3600,
				RequestCount: 100, SuccessCount: 100, TotalLatencyMs: 50_000,
			}))

			summaries, err := GetChannelPerfSummaries(bucketTs-7200, bucketTs)
			require.NoError(t, err)
			require.Len(t, summaries, 1)
			assert.Equal(t, int64(1100), summaries[0].RequestCount)
			assert.Equal(t, int64(1000), summaries[0].SuccessCount)
			assert.Equal(t, int64(50), summaries[0].ClientErrorCount)

			ratings, err := GetChannelRatings(24)
			require.NoError(t, err)
			require.Len(t, ratings, 2)
			rated := ratings[0]
			assert.Equal(t, channels[0].Id, rated.ChannelId)
			assert.Equal(t, "rated-line", rated.ChannelName)
			assert.Equal(t, "Premium Line A", rated.PublicAlias)
			require.NotNil(t, rated.CreditScore)
			assert.NotEqual(t, "N/A", rated.Grade)
			assert.Equal(t, int64(1100), rated.RequestCount)
			unrated := ratings[1]
			assert.Equal(t, channels[1].Id, unrated.ChannelId)
			assert.Nil(t, unrated.CreditScore)
			assert.Equal(t, "N/A", unrated.Grade)
		})
	}
}

func TestChannelPublicAliasMigration(t *testing.T) {
	for _, dialect := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(dialect, func(t *testing.T) {
			db := setupChannelRatingTestDB(t, dialect)

			// Fresh database: migrate twice, the column must exist and the
			// second run must be a no-op.
			require.NoError(t, db.AutoMigrate(&Channel{}, &ChannelPerfMetric{}, &Ability{}))
			require.NoError(t, db.AutoMigrate(&Channel{}, &ChannelPerfMetric{}, &Ability{}))
			assert.True(t, db.Migrator().HasColumn(&Channel{}, "public_alias"))
			assert.True(t, db.Migrator().HasTable(&ChannelPerfMetric{}))

			// Legacy database: drop the new column to recreate the
			// pre-migration table shape, put a live row in it, then migrate
			// twice; the row survives and the alias defaults to empty.
			require.NoError(t, db.Migrator().DropColumn(&Channel{}, "public_alias"))
			assert.False(t, db.Migrator().HasColumn(&Channel{}, "public_alias"))
			require.NoError(t, db.Omit("public_alias").Create(&Channel{Name: "legacy", Key: "secret", Status: 1}).Error)
			require.NoError(t, db.AutoMigrate(&Channel{}, &Ability{}))
			require.NoError(t, db.AutoMigrate(&Channel{}, &Ability{}))
			assert.True(t, db.Migrator().HasColumn(&Channel{}, "public_alias"))
			var upgraded Channel
			require.NoError(t, db.First(&upgraded, "name = ?", "legacy").Error)
			assert.Equal(t, "secret", upgraded.Key)
			assert.Equal(t, "", upgraded.PublicAlias)

			// Setting and clearing the alias through Channel.Update persists.
			alias := "Official Line A"
			upgraded.PublicAlias = alias
			require.NoError(t, upgraded.Update())
			var reloaded Channel
			require.NoError(t, db.Omit("key").First(&reloaded, "id = ?", upgraded.Id).Error)
			assert.Equal(t, alias, reloaded.PublicAlias)
			reloaded.PublicAlias = ""
			require.NoError(t, reloaded.Update())
			require.NoError(t, db.Omit("key").First(&reloaded, "id = ?", upgraded.Id).Error)
			assert.Equal(t, "", reloaded.PublicAlias)
		})
	}
}

func TestGetPublicChannelRatings(t *testing.T) {
	for _, dialect := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(dialect, func(t *testing.T) {
			db := setupChannelRatingTestDB(t, dialect)
			require.NoError(t, db.AutoMigrate(&Channel{}, &ChannelPerfMetric{}))

			channels := []Channel{
				{Name: "secret-line-alpha", Key: "k1", Status: 1, PublicAlias: "Premium Line A"},
				{Name: "secret-line-beta", Key: "k2", Status: 1},
				{Name: "secret-line-gamma", Key: "k3", Status: 1, PublicAlias: "Quiet Line C"},
			}
			require.NoError(t, db.Create(&channels).Error)

			now := time.Now().Unix()
			bucketTs := now - now%3600
			// Alpha: aliased and well above the minimum sample -> listed.
			require.NoError(t, UpsertChannelPerfMetric(&ChannelPerfMetric{
				ChannelId: channels[0].Id, BucketTs: bucketTs,
				RequestCount: 1000, SuccessCount: 1000, TotalLatencyMs: 500_000,
			}))
			// Beta: same traffic but no public alias -> never listed.
			require.NoError(t, UpsertChannelPerfMetric(&ChannelPerfMetric{
				ChannelId: channels[1].Id, BucketTs: bucketTs,
				RequestCount: 1000, SuccessCount: 1000, TotalLatencyMs: 500_000,
			}))
			// Gamma: aliased but below the minimum sample -> not listed.
			require.NoError(t, UpsertChannelPerfMetric(&ChannelPerfMetric{
				ChannelId: channels[2].Id, BucketTs: bucketTs,
				RequestCount: 10, SuccessCount: 10, TotalLatencyMs: 5_000,
			}))

			public, err := GetPublicChannelRatings(24)
			require.NoError(t, err)
			require.Len(t, public, 1)
			listed := public[0]
			assert.Equal(t, "Premium Line A", listed.Alias)
			assert.InDelta(t, 100, listed.CreditScore, 0.001)
			assert.Equal(t, "S", listed.Grade)
			assert.InDelta(t, 100, listed.SuccessRate, 0.001)
			assert.Equal(t, int64(500), listed.AvgLatencyMs)
			assert.Equal(t, int64(1000), listed.RequestCount)
			assert.Equal(t, 24, listed.WindowHours)

			// The serialized payload must carry no supply-side identity:
			// no real channel names, no ids, no keys, no upstream fields.
			payload, err := common.Marshal(public)
			require.NoError(t, err)
			for _, leaked := range []string{
				"secret-line", "channel_id", "channel_name", "base_url",
				"\"key\"", "status",
			} {
				assert.NotContains(t, string(payload), leaked)
			}
			assert.Contains(t, string(payload), `"alias":"Premium Line A"`)
		})
	}
}
