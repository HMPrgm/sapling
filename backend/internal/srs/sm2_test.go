package srs

import (
	"errors"
	"sapling/internal/models"
	"testing"
	"time"
)

func TestApplyReviewLearningStepsAndGraduation(t *testing.T) {
	now := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
	card := models.VocabItem{
		ID:         "c1",
		Term:       "gezellig",
		Status:     models.VocabStatusNew,
		CardState:  models.CardStateNew,
		EaseFactor: models.DefaultEaseFactor,
	}

	// Step 0 Good -> Learning step 1 (10m)
	res1, err := ApplyReview(card, ReviewRatingGood, now)
	if err != nil {
		t.Fatalf("first Good failed: %v", err)
	}
	if res1.Item.CardState != models.CardStateLearning || res1.Item.StepIndex != 1 {
		t.Fatalf("expected learning step 1, got %+v", res1.Item)
	}
	if res1.Delay != 10*time.Minute || res1.IntervalLabel != "10m" {
		t.Fatalf("expected 10m delay, got %v (%s)", res1.Delay, res1.IntervalLabel)
	}
	if res1.Item.Status != models.VocabStatusLearning || res1.Item.Reps != 1 {
		t.Fatalf("expected status=learning and reps=1, got %+v", res1.Item)
	}

	// Step 1 Good -> Graduates to review at 1d
	res2, err := ApplyReview(res1.Item, ReviewRatingGood, now.Add(10*time.Minute))
	if err != nil {
		t.Fatalf("second Good failed: %v", err)
	}
	if res2.Item.CardState != models.CardStateReview || res2.Item.IntervalDays != 1 {
		t.Fatalf("expected graduated review card with 1d interval, got %+v", res2.Item)
	}
	if res2.IntervalLabel != "1d" || res2.Item.Status != models.VocabStatusKnown {
		t.Fatalf("expected 1d known status, got label=%q status=%q", res2.IntervalLabel, res2.Item.Status)
	}
	if res2.Item.EaseFactor != models.DefaultEaseFactor {
		t.Fatalf("expected unchanged ease 2.5 during learning, got %.2f", res2.Item.EaseFactor)
	}
}

func TestApplyReviewLearningAgainHardAndEasy(t *testing.T) {
	now := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
	card := models.VocabItem{
		ID:         "c2",
		Term:       "fiets",
		CardState:  models.CardStateNew,
		EaseFactor: models.DefaultEaseFactor,
	}

	previews, err := PreviewAllRatings(card, now)
	if err != nil {
		t.Fatalf("PreviewAllRatings failed: %v", err)
	}
	if len(previews) != 4 {
		t.Fatalf("expected 4 previews, got %d", len(previews))
	}
	wantLabels := []string{"1m", "6m", "10m", "4d"}
	for i, want := range wantLabels {
		if previews[i].IntervalLabel != want {
			t.Fatalf("preview[%d] label = %q, want %q", i, previews[i].IntervalLabel, want)
		}
	}

	// Again resets to step 0 (1m)
	againRes, _ := ApplyReview(card, ReviewRatingAgain, now)
	if againRes.Item.StepIndex != 0 || againRes.Item.CardState != models.CardStateLearning {
		t.Fatalf("expected learning step 0 on Again, got %+v", againRes.Item)
	}

	// Easy graduates immediately at 4d
	easyRes, _ := ApplyReview(card, ReviewRatingEasy, now)
	if easyRes.Item.CardState != models.CardStateReview || easyRes.Item.IntervalDays != 4 || easyRes.Item.Status != models.VocabStatusKnown {
		t.Fatalf("unexpected Easy graduation result: %+v", easyRes.Item)
	}
}

func TestApplyReviewCardIntervalsEaseAndLapseRelearning(t *testing.T) {
	now := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
	reviewCard := models.VocabItem{
		ID:           "c3",
		Term:         "alstublieft",
		CardState:    models.CardStateReview,
		Status:       models.VocabStatusKnown,
		IntervalDays: 10,
		EaseFactor:   2.5,
		Reps:         4,
	}

	// Verify monotonic previews Again (10m) < Hard (12d) < Good (25d) < Easy (33d -> 1.1mo)
	previews, err := PreviewAllRatings(reviewCard, now)
	if err != nil {
		t.Fatalf("PreviewAllRatings failed: %v", err)
	}
	if previews[0].IntervalLabel != "10m" || previews[1].IntervalLabel != "12d" || previews[2].IntervalLabel != "25d" || previews[3].IntervalLabel != "1.1mo" {
		t.Fatalf("unexpected review previews: %+v", []string{
			previews[0].IntervalLabel, previews[1].IntervalLabel, previews[2].IntervalLabel, previews[3].IntervalLabel,
		})
	}

	// Hard reduces ease by 0.15
	hardRes, _ := ApplyReview(reviewCard, ReviewRatingHard, now)
	if hardRes.Item.EaseFactor != 2.35 || hardRes.Item.IntervalDays != 12 {
		t.Fatalf("unexpected Hard review outcome: %+v", hardRes.Item)
	}

	// Easy increases ease by 0.15
	easyRes, _ := ApplyReview(reviewCard, ReviewRatingEasy, now)
	if easyRes.Item.EaseFactor != 2.65 || easyRes.Item.IntervalDays != 33 {
		t.Fatalf("unexpected Easy review outcome: %+v", easyRes.Item)
	}

	// Again triggers lapse -> relearning (10m), ease reduced by 0.20, lapses++
	againRes, _ := ApplyReview(reviewCard, ReviewRatingAgain, now)
	if againRes.Item.CardState != models.CardStateRelearning || againRes.Item.Lapses != 1 {
		t.Fatalf("expected relearning with lapses=1, got %+v", againRes.Item)
	}
	if againRes.Item.EaseFactor != 2.30 || againRes.Item.Status != models.VocabStatusLearning {
		t.Fatalf("expected ease 2.30 and status learning, got %+v", againRes.Item)
	}

	// Completing relearning via Good restores review state at minimum 1d interval
	relearnGood, _ := ApplyReview(againRes.Item, ReviewRatingGood, now.Add(10*time.Minute))
	if relearnGood.Item.CardState != models.CardStateReview || relearnGood.Item.IntervalDays != 1 || relearnGood.Item.Status != models.VocabStatusKnown {
		t.Fatalf("expected graduated relearn card, got %+v", relearnGood.Item)
	}
}

func TestEaseFactorFloorAndInvalidRating(t *testing.T) {
	now := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
	lowEaseCard := models.VocabItem{
		ID:           "c4",
		Term:         "winkel",
		CardState:    models.CardStateReview,
		IntervalDays: 1,
		EaseFactor:   1.35,
	}

	res, err := ApplyReview(lowEaseCard, ReviewRatingAgain, now)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if res.Item.EaseFactor != models.MinEaseFactor {
		t.Fatalf("expected ease factor clamped at %.1f, got %.2f", models.MinEaseFactor, res.Item.EaseFactor)
	}

	if _, err := ApplyReview(lowEaseCard, ReviewRating("skip"), now); !errors.Is(err, ErrInvalidReviewRating) {
		t.Fatalf("expected ErrInvalidReviewRating, got %v", err)
	}
}

func TestIsDue(t *testing.T) {
	now := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	futureHour := now.Add(1 * time.Hour)
	futureTenMin := now.Add(10 * time.Minute)
	past := now.Add(-1 * time.Minute)

	if !IsDue(models.VocabItem{CardState: models.CardStateNew}, now) {
		t.Fatal("expected new card to be due")
	}
	if !IsDue(models.VocabItem{CardState: models.CardStateReview, DueAt: &past}, now) {
		t.Fatal("expected past dueAt card to be due")
	}
	if IsDue(models.VocabItem{CardState: models.CardStateReview, DueAt: &futureTenMin}, now) {
		t.Fatal("expected future review dueAt card not to be due")
	}
	if IsDue(models.VocabItem{CardState: models.CardStateReview, DueAt: &futureHour}, now) {
		t.Fatal("expected future dueAt card not to be due")
	}
	if !IsDue(models.VocabItem{CardState: models.CardStateLearning, DueAt: &futureTenMin}, now) {
		t.Fatal("expected intraday learning card within learn-ahead window to stay due")
	}
	if IsDue(models.VocabItem{CardState: models.CardStateLearning, DueAt: &futureHour}, now) {
		t.Fatal("expected learning card past learn-ahead window not to be due")
	}
	if IsDue(models.VocabItem{CardState: models.CardStateNew, Suspended: true}, now) {
		t.Fatal("expected suspended card not to be due")
	}
	futureDay := now.Add(12 * time.Hour)
	if IsDue(models.VocabItem{CardState: models.CardStateNew, BuriedUntil: &futureDay}, now) {
		t.Fatal("expected buried card not to be due until buriedUntil passes")
	}
	if !IsDue(models.VocabItem{CardState: models.CardStateNew, BuriedUntil: &past}, now) {
		t.Fatal("expected expired buried card to become due again")
	}
}

func TestClassifyAndCountCategories(t *testing.T) {
	now := time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC)
	tomorrow := NextDayStartUTC(now)
	past := now.Add(-1 * time.Hour)

	if tomorrow.Hour() != 0 || tomorrow.Minute() != 0 || !tomorrow.After(now) {
		t.Fatalf("unexpected NextDayStartUTC: %v", tomorrow)
	}

	items := []models.VocabItem{
		{ID: "c-new", CardState: models.CardStateNew},
		{ID: "c-learn", CardState: models.CardStateLearning},
		{ID: "c-relearn", CardState: models.CardStateRelearning},
		{ID: "c-young", CardState: models.CardStateReview, IntervalDays: 20},
		{ID: "c-mature", CardState: models.CardStateReview, IntervalDays: 21},
		{ID: "c-susp", CardState: models.CardStateReview, IntervalDays: 30, Suspended: true, BuriedUntil: &tomorrow},
		{ID: "c-buried", CardState: models.CardStateReview, IntervalDays: 5, BuriedUntil: &tomorrow},
		{ID: "c-unburied", CardState: models.CardStateReview, IntervalDays: 25, BuriedUntil: &past},
	}

	gotCats := make(map[string]string, len(items))
	for _, it := range items {
		gotCats[it.ID] = ClassifyCardCategory(it, now)
	}
	wantCats := map[string]string{
		"c-new":      models.CardCategoryNew,
		"c-learn":    models.CardCategoryLearning,
		"c-relearn":  models.CardCategoryRelearning,
		"c-young":    models.CardCategoryYoung,
		"c-mature":   models.CardCategoryMature,
		"c-susp":     models.CardCategorySuspended,
		"c-buried":   models.CardCategoryBuried,
		"c-unburied": models.CardCategoryMature,
	}
	for id, want := range wantCats {
		if gotCats[id] != want {
			t.Fatalf("ClassifyCardCategory(%s) = %q, want %q", id, gotCats[id], want)
		}
	}

	counts := CountCategories(items, now)
	if counts.New != 1 || counts.Learning != 1 || counts.Relearning != 1 ||
		counts.Young != 1 || counts.Mature != 2 || counts.Suspended != 1 ||
		counts.Buried != 1 || counts.Total != len(items) {
		t.Fatalf("unexpected CategoryCounts: %+v", counts)
	}
}
