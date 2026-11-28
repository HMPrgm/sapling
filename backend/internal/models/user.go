package models

import "time"

// User represents a registered Sapling user stored in Firestore.
type User struct {
	ID           string    `json:"id" firestore:"id"`
	Email        string    `json:"email" firestore:"email"`
	Name         string    `json:"name" firestore:"name"`
	AvatarURL    string    `json:"avatarUrl,omitempty" firestore:"avatarUrl,omitempty"`
	Provider     string    `json:"provider" firestore:"provider"`
	GoogleID     string    `json:"-" firestore:"googleId,omitempty"`
	PasswordHash string    `json:"-" firestore:"passwordHash,omitempty"`
	CreatedAt    time.Time `json:"createdAt" firestore:"createdAt"`
	UpdatedAt    time.Time `json:"updatedAt" firestore:"updatedAt"`
}
