package store

import (
	"context"
	"sapling/internal/models"
	"strings"
	"time"

	"cloud.google.com/go/firestore"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

const (
	defaultStatsSubcollection = "stats"
	reviewStatsDocID          = "reviews"
)

// ReviewStatsStore persists lightweight daily review counters and streaks for a user.
type ReviewStatsStore interface {
	GetReviewStats(ctx context.Context, userID string, now time.Time) (models.ReviewStats, error)
	RecordReview(ctx context.Context, userID string, wasNewCard bool, now time.Time) (models.ReviewStats, error)
}

// FirestoreReviewStatsStore persists ReviewStats under users/{userId}/stats/reviews.
type FirestoreReviewStatsStore struct {
	client          *firestore.Client
	usersCollection string
}

// NewFirestoreReviewStatsStore creates a Firestore-backed ReviewStatsStore.
func NewFirestoreReviewStatsStore(client *firestore.Client) *FirestoreReviewStatsStore {
	return &FirestoreReviewStatsStore{
		client:          client,
		usersCollection: defaultUsersCollection,
	}
}

func (s *FirestoreReviewStatsStore) docRef(userID string) *firestore.DocumentRef {
	return s.client.Collection(s.usersCollection).Doc(userID).Collection(defaultStatsSubcollection).Doc(reviewStatsDocID)
}

// NormalizeReviewStats rolls over daily counters when LastReviewDate is not today and clears broken streaks.
func NormalizeReviewStats(stats *models.ReviewStats, now time.Time) {
	if now.IsZero() {
		now = time.Now().UTC()
	} else {
		now = now.UTC()
	}
	today := now.Format("2006-01-02")
	yesterday := now.AddDate(0, 0, -1).Format("2006-01-02")

	if stats.LastReviewDate != today {
		stats.TodayReviews = 0
		stats.TodayNew = 0
		if stats.LastReviewDate != "" && stats.LastReviewDate != yesterday {
			stats.CurrentStreak = 0
		}
	}
	if stats.CurrentStreak > stats.LongestStreak {
		stats.LongestStreak = stats.CurrentStreak
	}
}

// ApplyReviewStatsUpdate increments daily/total counters and advances streak counts for a single review at now.
func ApplyReviewStatsUpdate(stats *models.ReviewStats, userID string, wasNewCard bool, now time.Time) {
	if now.IsZero() {
		now = time.Now().UTC()
	} else {
		now = now.UTC()
	}

	today := now.Format("2006-01-02")
	yesterday := now.AddDate(0, 0, -1).Format("2006-01-02")

	stats.UserID = strings.TrimSpace(userID)
	if stats.LastReviewDate == today {
		stats.TodayReviews++
		if wasNewCard {
			stats.TodayNew++
		}
	} else {
		if stats.LastReviewDate == yesterday {
			stats.CurrentStreak++
		} else {
			stats.CurrentStreak = 1
		}
		stats.LastReviewDate = today
		stats.TodayReviews = 1
		if wasNewCard {
			stats.TodayNew = 1
		} else {
			stats.TodayNew = 0
		}
	}

	if stats.CurrentStreak > stats.LongestStreak {
		stats.LongestStreak = stats.CurrentStreak
	}
	stats.TotalReviews++
	stats.UpdatedAt = now
}

// GetReviewStats fetches and normalizes the user's current review counters and streak state.
func (s *FirestoreReviewStatsStore) GetReviewStats(ctx context.Context, userID string, now time.Time) (models.ReviewStats, error) {
	trimmedUserID := strings.TrimSpace(userID)
	if trimmedUserID == "" {
		return models.ReviewStats{}, ErrInvalidVocab
	}

	doc, err := s.docRef(trimmedUserID).Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return models.ReviewStats{UserID: trimmedUserID}, nil
		}
		return models.ReviewStats{}, err
	}

	var stats models.ReviewStats
	if err := doc.DataTo(&stats); err != nil {
		return models.ReviewStats{}, err
	}
	stats.UserID = trimmedUserID
	NormalizeReviewStats(&stats, now)
	return stats, nil
}

// RecordReview atomically records one completed flashcard review for userID.
func (s *FirestoreReviewStatsStore) RecordReview(ctx context.Context, userID string, wasNewCard bool, now time.Time) (models.ReviewStats, error) {
	trimmedUserID := strings.TrimSpace(userID)
	if trimmedUserID == "" {
		return models.ReviewStats{}, ErrInvalidVocab
	}

	ref := s.docRef(trimmedUserID)
	var updated models.ReviewStats
	err := s.client.RunTransaction(ctx, func(ctx context.Context, tx *firestore.Transaction) error {
		doc, getErr := tx.Get(ref)
		if getErr != nil && status.Code(getErr) != codes.NotFound {
			return getErr
		}
		var stats models.ReviewStats
		if getErr == nil {
			if err := doc.DataTo(&stats); err != nil {
				return err
			}
		}
		ApplyReviewStatsUpdate(&stats, trimmedUserID, wasNewCard, now)
		updated = stats
		return tx.Set(ref, stats)
	})
	if err != nil {
		return models.ReviewStats{}, err
	}
	return updated, nil
}
