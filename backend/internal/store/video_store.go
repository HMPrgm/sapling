package store

import (
	"context"
	"errors"
	"sapling/internal/models"
	"sort"

	"cloud.google.com/go/firestore"
	"google.golang.org/api/iterator"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

const defaultVideosCollection = "videos"

// ErrNotFound is returned when a requested document does not exist in the store.
var ErrNotFound = errors.New("video not found")

// VideoStore defines persistence operations for Sapling videos.
type VideoStore interface {
	ListVideos(ctx context.Context) ([]models.YouTubeVideo, error)
	GetVideo(ctx context.Context, id string) (*models.YouTubeVideo, error)
	SaveVideo(ctx context.Context, video models.YouTubeVideo) error
}

// FirestoreVideoStore persists video records and cached metadata in Cloud Firestore.
type FirestoreVideoStore struct {
	client     *firestore.Client
	collection string
}

// NewFirestoreVideoStore creates a Firestore-backed VideoStore using the "videos" collection.
func NewFirestoreVideoStore(client *firestore.Client) *FirestoreVideoStore {
	return &FirestoreVideoStore{
		client:     client,
		collection: defaultVideosCollection,
	}
}

func normalizeVideoSlices(v *models.YouTubeVideo) {
	if v.Tags == nil {
		v.Tags = []string{}
	}
	if v.Comments == nil {
		v.Comments = []string{}
	}
}

// ListVideos returns all stored videos ordered by creation time, then ID.
func (s *FirestoreVideoStore) ListVideos(ctx context.Context) ([]models.YouTubeVideo, error) {
	iter := s.client.Collection(s.collection).Documents(ctx)
	defer iter.Stop()

	videos := []models.YouTubeVideo{}
	for {
		doc, err := iter.Next()
		if errors.Is(err, iterator.Done) {
			break
		}
		if err != nil {
			return nil, err
		}

		var video models.YouTubeVideo
		if err := doc.DataTo(&video); err != nil {
			return nil, err
		}
		if video.ID == "" {
			video.ID = doc.Ref.ID
		}
		normalizeVideoSlices(&video)
		videos = append(videos, video)
	}

	sort.Slice(videos, func(i, j int) bool {
		if !videos[i].CreatedAt.Equal(videos[j].CreatedAt) {
			if videos[i].CreatedAt.IsZero() {
				return false
			}
			if videos[j].CreatedAt.IsZero() {
				return true
			}
			return videos[i].CreatedAt.Before(videos[j].CreatedAt)
		}
		return videos[i].ID < videos[j].ID
	})

	return videos, nil
}

// GetVideo fetches a single video document by its YouTube video ID.
func (s *FirestoreVideoStore) GetVideo(ctx context.Context, id string) (*models.YouTubeVideo, error) {
	if id == "" {
		return nil, ErrNotFound
	}

	doc, err := s.client.Collection(s.collection).Doc(id).Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return nil, ErrNotFound
		}
		return nil, err
	}

	var video models.YouTubeVideo
	if err := doc.DataTo(&video); err != nil {
		return nil, err
	}
	if video.ID == "" {
		video.ID = doc.Ref.ID
	}
	normalizeVideoSlices(&video)
	return &video, nil
}

// SaveVideo creates or updates a video document keyed by its YouTube video ID.
func (s *FirestoreVideoStore) SaveVideo(ctx context.Context, video models.YouTubeVideo) error {
	if video.ID == "" {
		return errors.New("video ID is required")
	}
	normalizeVideoSlices(&video)
	_, err := s.client.Collection(s.collection).Doc(video.ID).Set(ctx, video)
	return err
}
