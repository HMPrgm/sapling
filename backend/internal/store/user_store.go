package store

import (
	"context"
	"errors"
	"sapling/internal/models"
	"strings"

	"cloud.google.com/go/firestore"
	"google.golang.org/api/iterator"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

const defaultUsersCollection = "users"

var (
	// ErrUserNotFound is returned when a user document cannot be located.
	ErrUserNotFound = errors.New("user not found")
	// ErrUserExists is returned when creating a user with an ID or email that already exists.
	ErrUserExists = errors.New("user already exists")
)

// UserStore defines persistence operations for Sapling user accounts.
type UserStore interface {
	GetUserByID(ctx context.Context, id string) (*models.User, error)
	GetUserByEmail(ctx context.Context, email string) (*models.User, error)
	GetUserByGoogleID(ctx context.Context, googleID string) (*models.User, error)
	CreateUser(ctx context.Context, user models.User) error
	UpdateUser(ctx context.Context, user models.User) error
}

// FirestoreUserStore persists user records in Cloud Firestore's "users" collection.
type FirestoreUserStore struct {
	client     *firestore.Client
	collection string
}

// NewFirestoreUserStore creates a Firestore-backed UserStore.
func NewFirestoreUserStore(client *firestore.Client) *FirestoreUserStore {
	return &FirestoreUserStore{
		client:     client,
		collection: defaultUsersCollection,
	}
}

// GetUserByID fetches a user document by ID.
func (s *FirestoreUserStore) GetUserByID(ctx context.Context, id string) (*models.User, error) {
	if id == "" {
		return nil, ErrUserNotFound
	}
	doc, err := s.client.Collection(s.collection).Doc(id).Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return nil, ErrUserNotFound
		}
		return nil, err
	}
	return docToUser(doc)
}

// GetUserByEmail finds a user by normalized lowercase email.
func (s *FirestoreUserStore) GetUserByEmail(ctx context.Context, email string) (*models.User, error) {
	normalized := strings.ToLower(strings.TrimSpace(email))
	if normalized == "" {
		return nil, ErrUserNotFound
	}
	iter := s.client.Collection(s.collection).Where("email", "==", normalized).Limit(1).Documents(ctx)
	defer iter.Stop()

	doc, err := iter.Next()
	if errors.Is(err, iterator.Done) {
		return nil, ErrUserNotFound
	}
	if err != nil {
		return nil, err
	}
	return docToUser(doc)
}

// GetUserByGoogleID finds a user linked to a Google subject ID.
func (s *FirestoreUserStore) GetUserByGoogleID(ctx context.Context, googleID string) (*models.User, error) {
	trimmed := strings.TrimSpace(googleID)
	if trimmed == "" {
		return nil, ErrUserNotFound
	}
	iter := s.client.Collection(s.collection).Where("googleId", "==", trimmed).Limit(1).Documents(ctx)
	defer iter.Stop()

	doc, err := iter.Next()
	if errors.Is(err, iterator.Done) {
		return nil, ErrUserNotFound
	}
	if err != nil {
		return nil, err
	}
	return docToUser(doc)
}

// CreateUser inserts a new user document if the ID does not already exist.
func (s *FirestoreUserStore) CreateUser(ctx context.Context, user models.User) error {
	if user.ID == "" {
		return errors.New("user ID is required")
	}
	user.Email = strings.ToLower(strings.TrimSpace(user.Email))
	_, err := s.client.Collection(s.collection).Doc(user.ID).Create(ctx, user)
	if status.Code(err) == codes.AlreadyExists {
		return ErrUserExists
	}
	return err
}

// UpdateUser overwrites an existing user document by ID.
func (s *FirestoreUserStore) UpdateUser(ctx context.Context, user models.User) error {
	if user.ID == "" {
		return errors.New("user ID is required")
	}
	user.Email = strings.ToLower(strings.TrimSpace(user.Email))
	_, err := s.client.Collection(s.collection).Doc(user.ID).Set(ctx, user)
	return err
}

func docToUser(doc *firestore.DocumentSnapshot) (*models.User, error) {
	var user models.User
	if err := doc.DataTo(&user); err != nil {
		return nil, err
	}
	if user.ID == "" {
		user.ID = doc.Ref.ID
	}
	return &user, nil
}
