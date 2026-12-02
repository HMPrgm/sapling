package store

import (
	"context"
	"errors"
	"sapling/internal/models"
	"testing"
	"time"
)

func TestNormalizeAndValidateVocabItem(t *testing.T) {
	item := models.VocabItem{
		ID:           "  vocab-1 ",
		UserID:       " user-1 ",
		VideoID:      " ZjxhGCbznis ",
		VideoTitle:   "  Conditional Grammar ",
		Dialect:      " NL ",
		Level:        " b1 ",
		Term:         " gezellig ",
		Translation:  " cozy ",
		Context:      " Het was heel gezellig. ",
		TimestampSec: -12,
		Status:       " ",
	}

	NormalizeVocabItem(&item)

	if item.ID != "vocab-1" || item.UserID != "user-1" || item.VideoID != "ZjxhGCbznis" {
		t.Fatalf("expected trimmed identifiers, got %+v", item)
	}
	if item.Dialect != "nl" || item.Level != "B1" {
		t.Fatalf("expected normalized dialect/level, got dialect=%q level=%q", item.Dialect, item.Level)
	}
	if item.Status != models.VocabStatusNew {
		t.Fatalf("expected default status %q, got %q", models.VocabStatusNew, item.Status)
	}
	if item.TimestampSec != 0 {
		t.Fatalf("expected negative timestamp clamped to 0, got %d", item.TimestampSec)
	}
	if item.CardState != models.CardStateNew {
		t.Fatalf("expected default cardState %q, got %q", models.CardStateNew, item.CardState)
	}
	if item.EaseFactor != models.DefaultEaseFactor {
		t.Fatalf("expected default easeFactor %.1f, got %.2f", models.DefaultEaseFactor, item.EaseFactor)
	}
	if err := ValidateVocabItem(item); err != nil {
		t.Fatalf("expected valid item, got error: %v", err)
	}

	knownLegacy := models.VocabItem{
		ID:      "legacy-known",
		UserID:  "user-1",
		VideoID: "vid1",
		Term:    "fiets",
		Status:  models.VocabStatusKnown,
	}
	NormalizeVocabItem(&knownLegacy)
	if knownLegacy.CardState != models.CardStateReview || knownLegacy.IntervalDays != 1 {
		t.Fatalf("expected legacy known item normalized to review with 1d interval, got %+v", knownLegacy)
	}
}

func TestValidateVocabItemErrors(t *testing.T) {
	valid := models.VocabItem{
		ID:        "v1",
		UserID:    "u1",
		VideoID:   "vid1",
		Term:      "fiets",
		Status:    models.VocabStatusLearning,
		CardState: models.CardStateLearning,
	}

	cases := []struct {
		name   string
		mutate func(*models.VocabItem)
	}{
		{name: "missing id", mutate: func(v *models.VocabItem) { v.ID = "" }},
		{name: "missing userId", mutate: func(v *models.VocabItem) { v.UserID = "" }},
		{name: "missing videoId", mutate: func(v *models.VocabItem) { v.VideoID = "" }},
		{name: "missing term", mutate: func(v *models.VocabItem) { v.Term = "" }},
		{name: "invalid status", mutate: func(v *models.VocabItem) { v.Status = "archived" }},
		{name: "invalid cardState", mutate: func(v *models.VocabItem) { v.CardState = "suspended" }},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			candidate := valid
			tc.mutate(&candidate)
			if err := ValidateVocabItem(candidate); !errors.Is(err, ErrInvalidVocab) {
				t.Fatalf("expected ErrInvalidVocab, got %v", err)
			}
		})
	}
}

func TestMatchesVocabFilter(t *testing.T) {
	item := models.VocabItem{
		ID:      "v1",
		UserID:  "u1",
		VideoID: "vid-nl",
		Dialect: "nl",
		InDeck:  true,
		Status:  models.VocabStatusLearning,
	}

	boolTrue := true
	boolFalse := false

	if !MatchesVocabFilter(item, VocabFilter{}) {
		t.Fatal("expected empty filter to match")
	}
	if !MatchesVocabFilter(item, VocabFilter{VideoID: "vid-nl", InDeck: &boolTrue, Dialect: "NL", Status: "LEARNING"}) {
		t.Fatal("expected matching filter to return true")
	}
	if MatchesVocabFilter(item, VocabFilter{VideoID: "other"}) {
		t.Fatal("expected mismatched videoId to return false")
	}
	if MatchesVocabFilter(item, VocabFilter{InDeck: &boolFalse}) {
		t.Fatal("expected mismatched inDeck to return false")
	}
	if MatchesVocabFilter(item, VocabFilter{Dialect: "fl"}) {
		t.Fatal("expected mismatched dialect to return false")
	}
	if MatchesVocabFilter(item, VocabFilter{Status: models.VocabStatusKnown}) {
		t.Fatal("expected mismatched status to return false")
	}

	now := time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC)
	tomorrow := now.Add(14 * time.Hour)
	matureItem := models.VocabItem{
		ID: "v-mature", UserID: "u1", VideoID: "vid-nl",
		CardState: models.CardStateReview, IntervalDays: 21,
	}
	buriedItem := models.VocabItem{
		ID: "v-buried", UserID: "u1", VideoID: "vid-nl",
		CardState: models.CardStateNew, BuriedUntil: &tomorrow,
	}
	if !MatchesVocabFilter(matureItem, VocabFilter{Category: models.CardCategoryMature, Now: now}) {
		t.Fatal("expected mature item to match category=mature")
	}
	if MatchesVocabFilter(matureItem, VocabFilter{Category: models.CardCategoryYoung, Now: now}) {
		t.Fatal("expected mature item not to match category=young")
	}
	if !MatchesVocabFilter(buriedItem, VocabFilter{Category: models.CardCategoryBuried, Now: now}) {
		t.Fatal("expected buried item to match category=buried")
	}
	if MatchesVocabFilter(buriedItem, VocabFilter{DueOnly: true, Now: now}) {
		t.Fatal("expected buried item not to match DueOnly=true")
	}
}

func TestSortVocabItems(t *testing.T) {
	t1 := time.Date(2026, 11, 29, 10, 0, 0, 0, time.UTC)
	t2 := t1.Add(10 * time.Minute)

	items := []models.VocabItem{
		{ID: "zero"},
		{ID: "b", CreatedAt: t1},
		{ID: "a", CreatedAt: t1},
		{ID: "newest", CreatedAt: t2},
	}

	SortVocabItems(items)

	wantOrder := []string{"newest", "a", "b", "zero"}
	for i, want := range wantOrder {
		if items[i].ID != want {
			t.Fatalf("index %d = %q, want %q (full=%+v)", i, items[i].ID, want, items)
		}
	}
}

func TestFirestoreVocabStoreInputGuards(t *testing.T) {
	s := NewFirestoreVocabStore(nil)
	ctx := context.Background()

	if _, err := s.ListVocab(ctx, " ", VocabFilter{}); !errors.Is(err, ErrInvalidVocab) {
		t.Fatalf("expected ErrInvalidVocab from ListVocab with empty user, got %v", err)
	}
	if _, err := s.GetVocab(ctx, "", "v1"); !errors.Is(err, ErrVocabNotFound) {
		t.Fatalf("expected ErrVocabNotFound from GetVocab with empty user, got %v", err)
	}
	if _, err := s.GetVocab(ctx, "u1", " "); !errors.Is(err, ErrVocabNotFound) {
		t.Fatalf("expected ErrVocabNotFound from GetVocab with empty id, got %v", err)
	}
	if err := s.SaveVocab(ctx, models.VocabItem{ID: "v1", UserID: "u1"}); !errors.Is(err, ErrInvalidVocab) {
		t.Fatalf("expected ErrInvalidVocab from SaveVocab missing video/term, got %v", err)
	}
	if err := s.DeleteVocab(ctx, "u1", ""); !errors.Is(err, ErrVocabNotFound) {
		t.Fatalf("expected ErrVocabNotFound from DeleteVocab with empty id, got %v", err)
	}
	got, err := s.AddToDeck(ctx, "u1", []string{" ", ""}, time.Now())
	if err != nil || len(got) != 0 {
		t.Fatalf("expected empty result with nil error for blank IDs, got (%+v, %v)", got, err)
	}
}
