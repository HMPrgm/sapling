package models

import "time"

// CardMode identifies the default flashcard presentation mode during study sessions.
const (
	CardModeCloze = "cloze"
	CardModeBasic = "basic"
)

// ClozeFrontHint controls which translation/clue appears on the front of a cloze card.
const (
	ClozeHintSentenceTranslation = "sentence_translation"
	ClozeHintBlankOnly           = "blank_only"
	ClozeHintWordTranslation     = "word_translation"
	ClozeHintBothTranslations    = "both_translations"
)

// Default and bounding values for user study settings.
const (
	DefaultDailyNewLimit    = 20
	DefaultDailyReviewLimit = 100
	MaxDailyNewLimit        = 500
	MaxDailyReviewLimit     = 2000
)

// UserSettings stores per-user study card and review session preferences.
type UserSettings struct {
	UserID           string    `json:"userId" firestore:"userId"`
	DefaultCardMode  string    `json:"defaultCardMode" firestore:"defaultCardMode"`
	ClozeFrontHint   string    `json:"clozeFrontHint" firestore:"clozeFrontHint"`
	DailyNewLimit    int       `json:"dailyNewLimit" firestore:"dailyNewLimit"`
	DailyReviewLimit int       `json:"dailyReviewLimit" firestore:"dailyReviewLimit"`
	PauseWhileTyping bool      `json:"pauseWhileTyping" firestore:"pauseWhileTyping"`
	UpdatedAt        time.Time `json:"updatedAt" firestore:"updatedAt"`
}

// DefaultUserSettings returns baseline study defaults for the given user ID.
func DefaultUserSettings(userID string) UserSettings {
	return UserSettings{
		UserID:           userID,
		DefaultCardMode:  CardModeCloze,
		ClozeFrontHint:   ClozeHintSentenceTranslation,
		DailyNewLimit:    DefaultDailyNewLimit,
		DailyReviewLimit: DefaultDailyReviewLimit,
		PauseWhileTyping: true,
	}
}

// IsValidCardMode reports whether mode is a supported flashcard study mode.
func IsValidCardMode(mode string) bool {
	return mode == CardModeCloze || mode == CardModeBasic
}

// IsValidClozeFrontHint reports whether hint is a supported cloze front clue mode.
func IsValidClozeFrontHint(hint string) bool {
	switch hint {
	case ClozeHintSentenceTranslation,
		ClozeHintBlankOnly,
		ClozeHintWordTranslation,
		ClozeHintBothTranslations:
		return true
	default:
		return false
	}
}
