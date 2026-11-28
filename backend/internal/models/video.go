package models

import "time"

// YouTubeVideo represents a Sapling video document stored in Firestore
// and returned by the /api/videos endpoints.
type YouTubeVideo struct {
	ID                string    `json:"id" firestore:"id"`
	Title             string    `json:"title" firestore:"title"`
	Description       string    `json:"description" firestore:"description"`
	Thumbnail         string    `json:"thumbnail" firestore:"thumbnail"`
	Channel           string    `json:"channel" firestore:"channel"`
	Duration          string    `json:"duration" firestore:"duration"`
	Views             int       `json:"views" firestore:"views"`
	Likes             int       `json:"likes" firestore:"likes"`
	Dislikes          int       `json:"dislikes" firestore:"dislikes"`
	Comments          []string  `json:"comments" firestore:"comments"`
	Date              string    `json:"date" firestore:"date"`
	URL               string    `json:"url" firestore:"url"`
	Level             string    `json:"level" firestore:"level"`
	Tags              []string  `json:"tags" firestore:"tags"`
	Dialect           string    `json:"dialect" firestore:"dialect"`
	MetadataUpdatedAt time.Time `json:"metadataUpdatedAt,omitempty" firestore:"metadataUpdatedAt,omitempty"`
	CreatedAt         time.Time `json:"createdAt,omitempty" firestore:"createdAt,omitempty"`
}
