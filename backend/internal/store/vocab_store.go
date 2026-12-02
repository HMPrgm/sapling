package store

import (
	"context"
	"errors"
	"sapling/internal/models"
	"sapling/internal/srs"
	"sort"
	"strings"
	"time"

	"cloud.google.com/go/firestore"
	"google.golang.org/api/iterator"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

const defaultVocabSubcollection = "vocab"

var (
	// ErrVocabNotFound is returned when a vocab item cannot be located for a user.
	ErrVocabNotFound = errors.New("vocab item not found")
	// ErrInvalidVocab is returned when a vocab item is missing required identifiers or fields.
	ErrInvalidVocab = errors.New("invalid vocab item")
)

// VocabFilter specifies optional criteria for listing a user's vocabulary items.
type VocabFilter struct {
	VideoID  string
	InDeck   *bool
	Dialect  string
	Status   string
	Category string
	DueOnly  bool
	Now      time.Time
}

// VocabStore defines persistence operations for user vocabulary notes and study deck items.
type VocabStore interface {
	ListVocab(ctx context.Context, userID string, filter VocabFilter) ([]models.VocabItem, error)
	GetVocab(ctx context.Context, userID, id string) (*models.VocabItem, error)
	SaveVocab(ctx context.Context, item models.VocabItem) error
	AddToDeck(ctx context.Context, userID string, ids []string, updatedAt time.Time) ([]models.VocabItem, error)
	DeleteVocab(ctx context.Context, userID, id string) error
}

// FirestoreVocabStore persists user vocabulary in Firestore under users/{userId}/vocab.
type FirestoreVocabStore struct {
	client          *firestore.Client
	usersCollection string
	subcollection   string
}

// NewFirestoreVocabStore creates a Firestore-backed VocabStore.
func NewFirestoreVocabStore(client *firestore.Client) *FirestoreVocabStore {
	return &FirestoreVocabStore{
		client:          client,
		usersCollection: defaultUsersCollection,
		subcollection:   defaultVocabSubcollection,
	}
}

func (s *FirestoreVocabStore) userVocabCollection(userID string) *firestore.CollectionRef {
	return s.client.Collection(s.usersCollection).Doc(userID).Collection(s.subcollection)
}

// NormalizeVocabItem trims fields, normalizes dialect/level/status/SRS metadata, and clamps invalid values.
func NormalizeVocabItem(item *models.VocabItem) {
	item.ID = strings.TrimSpace(item.ID)
	item.UserID = strings.TrimSpace(item.UserID)
	item.VideoID = strings.TrimSpace(item.VideoID)
	item.VideoTitle = strings.TrimSpace(item.VideoTitle)
	item.Dialect = strings.ToLower(strings.TrimSpace(item.Dialect))
	item.Level = strings.ToUpper(strings.TrimSpace(item.Level))
	item.Term = strings.TrimSpace(item.Term)
	item.Translation = strings.TrimSpace(item.Translation)
	item.Context = strings.TrimSpace(item.Context)
	item.ContextTranslation = strings.TrimSpace(item.ContextTranslation)
	item.Status = strings.ToLower(strings.TrimSpace(item.Status))
	if item.Status == "" {
		item.Status = models.VocabStatusNew
	}
	if item.TimestampSec < 0 {
		item.TimestampSec = 0
	}

	item.CardState = strings.ToLower(strings.TrimSpace(item.CardState))
	if item.CardState == "" {
		switch item.Status {
		case models.VocabStatusKnown:
			item.CardState = models.CardStateReview
			if item.IntervalDays <= 0 {
				item.IntervalDays = 1
			}
		case models.VocabStatusLearning:
			item.CardState = models.CardStateLearning
		default:
			item.CardState = models.CardStateNew
		}
	}
	if item.EaseFactor <= 0 {
		item.EaseFactor = models.DefaultEaseFactor
	} else if item.EaseFactor < models.MinEaseFactor {
		item.EaseFactor = models.MinEaseFactor
	}
	if item.IntervalDays < 0 {
		item.IntervalDays = 0
	}
	if item.Reps < 0 {
		item.Reps = 0
	}
	if item.Lapses < 0 {
		item.Lapses = 0
	}
	if item.StepIndex < 0 {
		item.StepIndex = 0
	}
	if item.BuriedUntil != nil && item.BuriedUntil.IsZero() {
		item.BuriedUntil = nil
	}
}

// ValidateVocabItem verifies required fields before persisting a VocabItem.
func ValidateVocabItem(item models.VocabItem) error {
	if item.ID == "" || item.UserID == "" || item.VideoID == "" || item.Term == "" {
		return ErrInvalidVocab
	}
	if !models.IsValidVocabStatus(item.Status) {
		return ErrInvalidVocab
	}
	if !models.IsValidCardState(item.CardState) {
		return ErrInvalidVocab
	}
	return nil
}

// MatchesVocabFilter reports whether item satisfies all non-empty criteria in filter.
func MatchesVocabFilter(item models.VocabItem, filter VocabFilter) bool {
	if videoID := strings.TrimSpace(filter.VideoID); videoID != "" && item.VideoID != videoID {
		return false
	}
	if filter.InDeck != nil && item.InDeck != *filter.InDeck {
		return false
	}
	if dialect := strings.ToLower(strings.TrimSpace(filter.Dialect)); dialect != "" && strings.ToLower(item.Dialect) != dialect {
		return false
	}
	if wantStatus := strings.ToLower(strings.TrimSpace(filter.Status)); wantStatus != "" && strings.ToLower(item.Status) != wantStatus {
		return false
	}
	now := filter.Now
	if now.IsZero() {
		now = time.Now().UTC()
	}
	if wantCategory := strings.ToLower(strings.TrimSpace(filter.Category)); wantCategory != "" && srs.ClassifyCardCategory(item, now) != wantCategory {
		return false
	}
	if filter.DueOnly && !srs.IsDue(item, now) {
		return false
	}
	return true
}

// SortVocabItems orders vocabulary items newest-first, breaking ties deterministically by ID.
func SortVocabItems(items []models.VocabItem) {
	sort.Slice(items, func(i, j int) bool {
		if !items[i].CreatedAt.Equal(items[j].CreatedAt) {
			if items[i].CreatedAt.IsZero() {
				return false
			}
			if items[j].CreatedAt.IsZero() {
				return true
			}
			return items[i].CreatedAt.After(items[j].CreatedAt)
		}
		return items[i].ID < items[j].ID
	})
}

// ListVocab returns all vocabulary items belonging to userID that match filter.
func (s *FirestoreVocabStore) ListVocab(ctx context.Context, userID string, filter VocabFilter) ([]models.VocabItem, error) {
	trimmedUserID := strings.TrimSpace(userID)
	if trimmedUserID == "" {
		return nil, ErrInvalidVocab
	}

	iter := s.userVocabCollection(trimmedUserID).Documents(ctx)
	defer iter.Stop()

	items := []models.VocabItem{}
	for {
		doc, err := iter.Next()
		if errors.Is(err, iterator.Done) {
			break
		}
		if err != nil {
			return nil, err
		}

		item, err := docToVocabItem(doc, trimmedUserID)
		if err != nil {
			return nil, err
		}
		if MatchesVocabFilter(*item, filter) {
			items = append(items, *item)
		}
	}

	SortVocabItems(items)
	return items, nil
}

// GetVocab fetches a single vocabulary item by ID for userID.
func (s *FirestoreVocabStore) GetVocab(ctx context.Context, userID, id string) (*models.VocabItem, error) {
	trimmedUserID := strings.TrimSpace(userID)
	trimmedID := strings.TrimSpace(id)
	if trimmedUserID == "" || trimmedID == "" {
		return nil, ErrVocabNotFound
	}

	doc, err := s.userVocabCollection(trimmedUserID).Doc(trimmedID).Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return nil, ErrVocabNotFound
		}
		return nil, err
	}

	return docToVocabItem(doc, trimmedUserID)
}

// SaveVocab creates or updates a vocabulary item document under users/{userId}/vocab/{id}.
func (s *FirestoreVocabStore) SaveVocab(ctx context.Context, item models.VocabItem) error {
	NormalizeVocabItem(&item)
	if err := ValidateVocabItem(item); err != nil {
		return err
	}
	_, err := s.userVocabCollection(item.UserID).Doc(item.ID).Set(ctx, item)
	return err
}

// AddToDeck marks each existing vocab item in ids as belonging to the user's study deck.
func (s *FirestoreVocabStore) AddToDeck(ctx context.Context, userID string, ids []string, updatedAt time.Time) ([]models.VocabItem, error) {
	trimmedUserID := strings.TrimSpace(userID)
	if trimmedUserID == "" {
		return nil, ErrInvalidVocab
	}

	uniqueIDs := dedupeNonEmptyStrings(ids)
	if len(uniqueIDs) == 0 {
		return []models.VocabItem{}, nil
	}

	if updatedAt.IsZero() {
		updatedAt = time.Now().UTC()
	}

	var updated []models.VocabItem
	err := s.client.RunTransaction(ctx, func(ctx context.Context, tx *firestore.Transaction) error {
		col := s.userVocabCollection(trimmedUserID)
		refs := make([]*firestore.DocumentRef, len(uniqueIDs))
		for i, id := range uniqueIDs {
			refs[i] = col.Doc(id)
		}

		docs, err := tx.GetAll(refs)
		if err != nil {
			return err
		}

		updated = make([]models.VocabItem, 0, len(docs))
		for _, doc := range docs {
			if !doc.Exists() {
				continue
			}
			item, convErr := docToVocabItem(doc, trimmedUserID)
			if convErr != nil {
				return convErr
			}
			item.InDeck = true
			item.UpdatedAt = updatedAt
			if err := tx.Set(doc.Ref, *item); err != nil {
				return err
			}
			updated = append(updated, *item)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	SortVocabItems(updated)
	return updated, nil
}

// DeleteVocab removes a vocabulary item by ID for userID, returning ErrVocabNotFound if absent.
func (s *FirestoreVocabStore) DeleteVocab(ctx context.Context, userID, id string) error {
	trimmedUserID := strings.TrimSpace(userID)
	trimmedID := strings.TrimSpace(id)
	if trimmedUserID == "" || trimmedID == "" {
		return ErrVocabNotFound
	}

	docRef := s.userVocabCollection(trimmedUserID).Doc(trimmedID)
	return s.client.RunTransaction(ctx, func(ctx context.Context, tx *firestore.Transaction) error {
		if _, err := tx.Get(docRef); err != nil {
			if status.Code(err) == codes.NotFound {
				return ErrVocabNotFound
			}
			return err
		}
		return tx.Delete(docRef)
	})
}

func docToVocabItem(doc *firestore.DocumentSnapshot, userID string) (*models.VocabItem, error) {
	var item models.VocabItem
	if err := doc.DataTo(&item); err != nil {
		return nil, err
	}
	if item.ID == "" {
		item.ID = doc.Ref.ID
	}
	if item.UserID == "" {
		item.UserID = userID
	}
	NormalizeVocabItem(&item)
	return &item, nil
}

func dedupeNonEmptyStrings(values []string) []string {
	seen := make(map[string]struct{}, len(values))
	out := make([]string, 0, len(values))
	for _, v := range values {
		trimmed := strings.TrimSpace(v)
		if trimmed == "" {
			continue
		}
		if _, ok := seen[trimmed]; ok {
			continue
		}
		seen[trimmed] = struct{}{}
		out = append(out, trimmed)
	}
	return out
}
