package handlers

import (
	"encoding/json"
	"net/http"
	"sapling/internal/models"
)

func GetVideos(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)

	videos := []models.Video{
		{ID: "1", Title: "The Fellowship of the Ring", Description: "Description 1", URL: "http://example.com/video1", Level: "A1"},
		{ID: "2", Title: "The Two Towers", Description: "Description 2", URL: "http://example.com/video2", Level: "A2"},
		{ID: "3", Title: "The Return of the King", Description: "Description 3", URL: "http://example.com/video3", Level: "B1"},
	}

	json.NewEncoder(w).Encode(videos)
}
