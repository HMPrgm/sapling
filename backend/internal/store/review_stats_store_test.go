package store

import (
	"sapling/internal/models"
	"testing"
	"time"
)

func TestApplyReviewStatsUpdateAndNormalize(t *testing.T) {
	day1 := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	var stats models.ReviewStats

	// First review (new card) starts streak at 1
	ApplyReviewStatsUpdate(&stats, "user-1", true, day1)
	if stats.TotalReviews != 1 || stats.TodayReviews != 1 || stats.TodayNew != 1 || stats.CurrentStreak != 1 || stats.LongestStreak != 1 {
		t.Fatalf("unexpected day1 stats after first review: %+v", stats)
	}

	// Second review same day (review card) increments daily total without double-counting new or streak
	ApplyReviewStatsUpdate(&stats, "user-1", false, day1.Add(2*time.Hour))
	if stats.TotalReviews != 2 || stats.TodayReviews != 2 || stats.TodayNew != 1 || stats.CurrentStreak != 1 {
		t.Fatalf("unexpected day1 stats after second review: %+v", stats)
	}

	// Next consecutive day increments streak to 2 and resets daily counters cleanly
	day2 := day1.AddDate(0, 0, 1)
	ApplyReviewStatsUpdate(&stats, "user-1", false, day2)
	if stats.TotalReviews != 3 || stats.TodayReviews != 1 || stats.TodayNew != 0 || stats.CurrentStreak != 2 || stats.LongestStreak != 2 {
		t.Fatalf("unexpected day2 stats: %+v", stats)
	}

	// Normalizing on day3 (yesterday = day2) keeps streak 2 but zeroes todayReviews
	day3 := day2.AddDate(0, 0, 1)
	normalized := stats
	NormalizeReviewStats(&normalized, day3)
	if normalized.TodayReviews != 0 || normalized.CurrentStreak != 2 || normalized.LongestStreak != 2 {
		t.Fatalf("unexpected day3 normalized stats: %+v", normalized)
	}

	// Normalizing on day4 (gap > 1 day) resets currentStreak to 0 while keeping longestStreak
	day4 := day2.AddDate(0, 0, 2)
	missed := stats
	NormalizeReviewStats(&missed, day4)
	if missed.CurrentStreak != 0 || missed.LongestStreak != 2 || missed.TodayReviews != 0 {
		t.Fatalf("expected broken streak on day4 while preserving longestStreak, got %+v", missed)
	}
}

func TestVocabFilterDueOnly(t *testing.T) {
	now := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	future := now.Add(2 * time.Hour)
	past := now.Add(-10 * time.Minute)

	newItem := models.VocabItem{ID: "new", CardState: models.CardStateNew}
	dueReview := models.VocabItem{ID: "due", CardState: models.CardStateReview, DueAt: &past}
	futureReview := models.VocabItem{ID: "future", CardState: models.CardStateReview, DueAt: &future}

	filter := VocabFilter{DueOnly: true, Now: now}
	if !MatchesVocabFilter(newItem, filter) {
		t.Fatal("expected new item to match DueOnly filter")
	}
	if !MatchesVocabFilter(dueReview, filter) {
		t.Fatal("expected past due item to match DueOnly filter")
	}
	if MatchesVocabFilter(futureReview, filter) {
		t.Fatal("expected future due item not to match DueOnly filter")
	}
}
