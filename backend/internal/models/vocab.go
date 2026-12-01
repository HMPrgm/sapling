package models

import "time"

// Vocab status values for a saved vocabulary item.
const (
	VocabStatusNew      = "new"
	VocabStatusLearning = "learning"
	VocabStatusKnown    = "known"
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

// VocabItem represents a vocabulary note or study card belonging to a user.
type VocabItem struct {
	ID           string    `json:"id" firestore:"id"`
	UserID       string    `json:"userId" firestore:"userId"`
	VideoID      string    `json:"videoId" firestore:"videoId"`
	VideoTitle   string    `json:"videoTitle,omitempty" firestore:"videoTitle,omitempty"`
	Dialect      string    `json:"dialect" firestore:"dialect"`
	Level        string    `json:"level" firestore:"level"`
	Term               string    `json:"term" firestore:"term"`
	Translation        string    `json:"translation" firestore:"translation"`
	Context            string    `json:"context,omitempty" firestore:"context,omitempty"`
	ContextTranslation string    `json:"contextTranslation,omitempty" firestore:"contextTranslation,omitempty"`
	TimestampSec       int       `json:"timestampSec" firestore:"timestampSec"`
	InDeck       bool      `json:"inDeck" firestore:"inDeck"`
	Status       string    `json:"status" firestore:"status"`
	CreatedAt    time.Time `json:"createdAt" firestore:"createdAt"`
	UpdatedAt    time.Time `json:"updatedAt" firestore:"updatedAt"`
}
