package store

import (
	"context"
	"errors"
	"sapling/internal/models"
	"testing"
	"time"
)

func TestNormalizeUserSettings(t *testing.T) {
	s := models.UserSettings{
		DefaultCardMode:  "INVALID",
		ClozeFrontHint:   "",
		DailyNewLimit:    -5,
		DailyReviewLimit: 9999,
		PauseWhileTyping: false,
	}

	NormalizeUserSettings(&s, " user-1 ")

	if s.UserID != "user-1" {
		t.Fatalf("UserID = %q, want user-1", s.UserID)
	}
	if s.DefaultCardMode != models.CardModeCloze {
		t.Fatalf("DefaultCardMode = %q, want %q", s.DefaultCardMode, models.CardModeCloze)
	}
	if s.ClozeFrontHint != models.ClozeHintSentenceTranslation {
		t.Fatalf("ClozeFrontHint = %q, want %q", s.ClozeFrontHint, models.ClozeHintSentenceTranslation)
	}
	if s.DailyNewLimit != models.DefaultDailyNewLimit {
		t.Fatalf("DailyNewLimit = %d, want %d", s.DailyNewLimit, models.DefaultDailyNewLimit)
	}
	if s.DailyReviewLimit != models.MaxDailyReviewLimit {
		t.Fatalf("DailyReviewLimit = %d, want %d", s.DailyReviewLimit, models.MaxDailyReviewLimit)
	}
}

func TestApplySettingsPatchValidation(t *testing.T) {
	now := time.Date(2026, 12, 1, 14, 0, 0, 0, time.UTC)
	settings := models.DefaultUserSettings("user-1")

	basic := " Basic "
	wordHint := "word_translation"
	zero := 0
	reviews := 150
	pause := false

	err := ApplySettingsPatch(&settings, SettingsPatch{
		DefaultCardMode:  &basic,
		ClozeFrontHint:   &wordHint,
		DailyNewLimit:    &zero,
		DailyReviewLimit: &reviews,
		PauseWhileTyping: &pause,
	}, now)
	if err != nil {
		t.Fatalf("unexpected patch error: %v", err)
	}

	if settings.DefaultCardMode != models.CardModeBasic ||
		settings.ClozeFrontHint != models.ClozeHintWordTranslation ||
		settings.DailyNewLimit != 0 ||
		settings.DailyReviewLimit != 150 ||
		settings.PauseWhileTyping {
		t.Fatalf("unexpected patched settings: %+v", settings)
	}
	if !settings.UpdatedAt.Equal(now) {
		t.Fatalf("UpdatedAt = %v, want %v", settings.UpdatedAt, now)
	}

	badHint := "unknown"
	if err := ApplySettingsPatch(&settings, SettingsPatch{ClozeFrontHint: &badHint}, now); !errors.Is(err, ErrInvalidSettings) {
		t.Fatalf("expected ErrInvalidSettings for bad hint, got %v", err)
	}

	tooHigh := models.MaxDailyNewLimit + 1
	if err := ApplySettingsPatch(&settings, SettingsPatch{DailyNewLimit: &tooHigh}, now); !errors.Is(err, ErrInvalidSettings) {
		t.Fatalf("expected ErrInvalidSettings for out-of-range new limit, got %v", err)
	}
}

func TestFirestoreSettingsStoreInputGuards(t *testing.T) {
	s := NewFirestoreSettingsStore(nil)
	if _, err := s.GetSettings(context.Background(), "   "); !errors.Is(err, ErrInvalidSettings) {
		t.Fatalf("expected ErrInvalidSettings on blank userID GetSettings, got %v", err)
	}
	if _, err := s.PatchSettings(context.Background(), "", SettingsPatch{}, time.Now()); !errors.Is(err, ErrInvalidSettings) {
		t.Fatalf("expected ErrInvalidSettings on blank userID PatchSettings, got %v", err)
	}
}
