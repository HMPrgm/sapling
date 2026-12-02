package models

import "time"

// Vocab status values for a saved vocabulary item.
const (
	VocabStatusNew      = "new"
	VocabStatusLearning = "learning"
	VocabStatusKnown    = "known"
)

// CardState values for Anki-style SM-2 spaced repetition scheduling.
const (
	CardStateNew        = "new"
	CardStateLearning   = "learning"
	CardStateReview     = "review"
	CardStateRelearning = "relearning"
)

// CardCategory values classify vocab cards by Anki maturity and hold state.
const (
	CardCategoryNew        = "new"
	CardCategoryLearning   = "learning"
	CardCategoryRelearning = "relearning"
	CardCategoryYoung      = "young"
	CardCategoryMature     = "mature"
	CardCategorySuspended  = "suspended"
	CardCategoryBuried     = "buried"
)

// MatureIntervalDays is Anki's standard threshold separating Young (<21d) from Mature (>=21d) cards.
const MatureIntervalDays = 21.0

// DefaultEaseFactor and MinEaseFactor define the classic SM-2 ease bounds.
const (
	DefaultEaseFactor = 2.5
	MinEaseFactor     = 1.3
)

// IsValidVocabStatus reports whether status is one of the supported vocab statuses.
func IsValidVocabStatus(status string) bool {
	switch status {
	case VocabStatusNew, VocabStatusLearning, VocabStatusKnown:
		return true
	default:
		return false
	}
}

// IsValidCardState reports whether state is one of the supported SM-2 card states.
func IsValidCardState(state string) bool {
	switch state {
	case CardStateNew, CardStateLearning, CardStateReview, CardStateRelearning:
		return true
	default:
		return false
	}
}

// IsValidCardCategory reports whether category is one of the seven Anki card categories.
func IsValidCardCategory(category string) bool {
	switch category {
	case CardCategoryNew,
		CardCategoryLearning,
		CardCategoryRelearning,
		CardCategoryYoung,
		CardCategoryMature,
		CardCategorySuspended,
		CardCategoryBuried:
		return true
	default:
		return false
	}
}

// VocabItem represents a vocabulary note or study card belonging to a user.
type VocabItem struct {
	ID                 string     `json:"id" firestore:"id"`
	UserID             string     `json:"userId" firestore:"userId"`
	VideoID            string     `json:"videoId" firestore:"videoId"`
	VideoTitle         string     `json:"videoTitle,omitempty" firestore:"videoTitle,omitempty"`
	Dialect            string     `json:"dialect" firestore:"dialect"`
	Level              string     `json:"level" firestore:"level"`
	Term               string     `json:"term" firestore:"term"`
	Translation        string     `json:"translation" firestore:"translation"`
	Context            string     `json:"context,omitempty" firestore:"context,omitempty"`
	ContextTranslation string     `json:"contextTranslation,omitempty" firestore:"contextTranslation,omitempty"`
	TimestampSec       int        `json:"timestampSec" firestore:"timestampSec"`
	InDeck             bool       `json:"inDeck" firestore:"inDeck"`
	Status             string     `json:"status" firestore:"status"`
	CardState          string     `json:"cardState" firestore:"cardState"`
	Suspended          bool       `json:"suspended" firestore:"suspended"`
	BuriedUntil        *time.Time `json:"buriedUntil,omitempty" firestore:"buriedUntil,omitempty"`
	DueAt              *time.Time `json:"dueAt,omitempty" firestore:"dueAt,omitempty"`
	IntervalDays       float64    `json:"intervalDays" firestore:"intervalDays"`
	EaseFactor         float64    `json:"easeFactor" firestore:"easeFactor"`
	Reps               int        `json:"reps" firestore:"reps"`
	Lapses             int        `json:"lapses" firestore:"lapses"`
	StepIndex          int        `json:"stepIndex" firestore:"stepIndex"`
	LastReviewedAt     *time.Time `json:"lastReviewedAt,omitempty" firestore:"lastReviewedAt,omitempty"`
	CreatedAt          time.Time  `json:"createdAt" firestore:"createdAt"`
	UpdatedAt          time.Time  `json:"updatedAt" firestore:"updatedAt"`
}

// ReviewStats tracks daily due review volume and study streaks for a user.
type ReviewStats struct {
	UserID         string    `json:"userId,omitempty" firestore:"userId,omitempty"`
	TotalReviews   int       `json:"totalReviews" firestore:"totalReviews"`
	TodayReviews   int       `json:"todayReviews" firestore:"todayReviews"`
	TodayNew       int       `json:"todayNew" firestore:"todayNew"`
	CurrentStreak  int       `json:"currentStreak" firestore:"currentStreak"`
	LongestStreak  int       `json:"longestStreak" firestore:"longestStreak"`
	LastReviewDate string    `json:"lastReviewDate,omitempty" firestore:"lastReviewDate,omitempty"`
	UpdatedAt      time.Time `json:"updatedAt,omitempty" firestore:"updatedAt,omitempty"`
}
