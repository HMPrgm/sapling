package store

import (
	"context"
	"errors"
	"sapling/internal/models"
	"strings"
	"time"

	"cloud.google.com/go/firestore"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

const (
	defaultSettingsSubcollection = "settings"
	preferencesDocID             = "preferences"
)

// ErrInvalidSettings indicates malformed or out-of-range user setting values.
var ErrInvalidSettings = errors.New("invalid user settings")

// SettingsPatch captures optional partial updates to a user's study preferences.
type SettingsPatch struct {
	DefaultCardMode  *string
	ClozeFrontHint   *string
	DailyNewLimit    *int
	DailyReviewLimit *int
	PauseWhileTyping *bool
}

// SettingsStore persists and updates UserSettings records.
type SettingsStore interface {
	GetSettings(ctx context.Context, userID string) (models.UserSettings, error)
	PatchSettings(ctx context.Context, userID string, patch SettingsPatch, now time.Time) (models.UserSettings, error)
}

// FirestoreSettingsStore persists UserSettings under users/{userId}/settings/preferences.
type FirestoreSettingsStore struct {
	client          *firestore.Client
	usersCollection string
}

// NewFirestoreSettingsStore constructs a Firestore-backed SettingsStore.
func NewFirestoreSettingsStore(client *firestore.Client) *FirestoreSettingsStore {
	return &FirestoreSettingsStore{
		client:          client,
		usersCollection: defaultUsersCollection,
	}
}

func (s *FirestoreSettingsStore) docRef(userID string) *firestore.DocumentRef {
	return s.client.Collection(s.usersCollection).Doc(userID).Collection(defaultSettingsSubcollection).Doc(preferencesDocID)
}

// NormalizeUserSettings fills empty or invalid stored fields with canonical defaults.
func NormalizeUserSettings(settings *models.UserSettings, userID string) {
	trimmedUserID := strings.TrimSpace(userID)
	if trimmedUserID != "" {
		settings.UserID = trimmedUserID
	} else {
		settings.UserID = strings.TrimSpace(settings.UserID)
	}

	settings.DefaultCardMode = strings.ToLower(strings.TrimSpace(settings.DefaultCardMode))
	if !models.IsValidCardMode(settings.DefaultCardMode) {
		settings.DefaultCardMode = models.CardModeCloze
	}

	settings.ClozeFrontHint = strings.ToLower(strings.TrimSpace(settings.ClozeFrontHint))
	if !models.IsValidClozeFrontHint(settings.ClozeFrontHint) {
		settings.ClozeFrontHint = models.ClozeHintSentenceTranslation
	}

	if settings.DailyNewLimit < 0 {
		settings.DailyNewLimit = models.DefaultDailyNewLimit
	} else if settings.DailyNewLimit > models.MaxDailyNewLimit {
		settings.DailyNewLimit = models.MaxDailyNewLimit
	}

	if settings.DailyReviewLimit < 0 {
		settings.DailyReviewLimit = models.DefaultDailyReviewLimit
	} else if settings.DailyReviewLimit > models.MaxDailyReviewLimit {
		settings.DailyReviewLimit = models.MaxDailyReviewLimit
	}
}

// ApplySettingsPatch validates and merges patch onto settings in place.
func ApplySettingsPatch(settings *models.UserSettings, patch SettingsPatch, now time.Time) error {
	if patch.DefaultCardMode != nil {
		mode := strings.ToLower(strings.TrimSpace(*patch.DefaultCardMode))
		if !models.IsValidCardMode(mode) {
			return ErrInvalidSettings
		}
		settings.DefaultCardMode = mode
	}

	if patch.ClozeFrontHint != nil {
		hint := strings.ToLower(strings.TrimSpace(*patch.ClozeFrontHint))
		if !models.IsValidClozeFrontHint(hint) {
			return ErrInvalidSettings
		}
		settings.ClozeFrontHint = hint
	}

	if patch.DailyNewLimit != nil {
		if *patch.DailyNewLimit < 0 || *patch.DailyNewLimit > models.MaxDailyNewLimit {
			return ErrInvalidSettings
		}
		settings.DailyNewLimit = *patch.DailyNewLimit
	}

	if patch.DailyReviewLimit != nil {
		if *patch.DailyReviewLimit < 0 || *patch.DailyReviewLimit > models.MaxDailyReviewLimit {
			return ErrInvalidSettings
		}
		settings.DailyReviewLimit = *patch.DailyReviewLimit
	}

	if patch.PauseWhileTyping != nil {
		settings.PauseWhileTyping = *patch.PauseWhileTyping
	}

	if now.IsZero() {
		now = time.Now().UTC()
	} else {
		now = now.UTC()
	}
	settings.UpdatedAt = now
	return nil
}

// GetSettings loads the user's persisted preferences or returns defaults when none are saved yet.
func (s *FirestoreSettingsStore) GetSettings(ctx context.Context, userID string) (models.UserSettings, error) {
	trimmedUserID := strings.TrimSpace(userID)
	if trimmedUserID == "" {
		return models.UserSettings{}, ErrInvalidSettings
	}

	doc, err := s.docRef(trimmedUserID).Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return models.DefaultUserSettings(trimmedUserID), nil
		}
		return models.UserSettings{}, err
	}

	var settings models.UserSettings
	if err := doc.DataTo(&settings); err != nil {
		return models.UserSettings{}, err
	}
	NormalizeUserSettings(&settings, trimmedUserID)
	return settings, nil
}

// PatchSettings atomically merges partial preference updates and persists them in Firestore.
func (s *FirestoreSettingsStore) PatchSettings(ctx context.Context, userID string, patch SettingsPatch, now time.Time) (models.UserSettings, error) {
	trimmedUserID := strings.TrimSpace(userID)
	if trimmedUserID == "" {
		return models.UserSettings{}, ErrInvalidSettings
	}

	ref := s.docRef(trimmedUserID)
	var updated models.UserSettings
	err := s.client.RunTransaction(ctx, func(ctx context.Context, tx *firestore.Transaction) error {
		doc, getErr := tx.Get(ref)
		if getErr != nil && status.Code(getErr) != codes.NotFound {
			return getErr
		}

		settings := models.DefaultUserSettings(trimmedUserID)
		if getErr == nil {
			if err := doc.DataTo(&settings); err != nil {
				return err
			}
			NormalizeUserSettings(&settings, trimmedUserID)
		}

		if err := ApplySettingsPatch(&settings, patch, now); err != nil {
			return err
		}
		updated = settings
		return tx.Set(ref, settings)
	})
	if err != nil {
		return models.UserSettings{}, err
	}
	return updated, nil
}
