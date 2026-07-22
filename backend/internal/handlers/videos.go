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
		{ID: "1", Title: "Video 1", Description: "Description 1", URL: "http://example.com/video1", Level: "A1"},
		{ID: "2", Title: "Video 2", Description: "Description 2", URL: "http://example.com/video2", Level: "A2"},
	}

	json.NewEncoder(w).Encode(videos)
}
