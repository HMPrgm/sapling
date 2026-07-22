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
		{
			ID:          "af3b2c4d-5e6f-7g8h-9i0j-k1l2m3n4o5p6",
			Title:       "Tweede Wereldoorlog - Een samenvatting",
			Description: "Een korte samenvatting van de Tweede Wereldoorlog, inclusief belangrijke gebeurtenissen en figuren.",
			Thumbnail:   "https://cropper.watch.aetnd.com/public-content-aetn.video.aetnd.com/video-thumbnails/AETN-History_VMS/1009/439/THC_FDR1_292450_NLM_471722_2398_5_20241202_01_screenshot.jpg?w=500",
			Channel:     "historie met Hans",
			Duration:    "10:30",
			Views:       1015,
			Likes:       134,
			Dislikes:    7,
			Comments:    []string{"Ik vind dit heel leuk", "Ik vind dit niet leuk"},
			Date:        "2022-01-01",
			URL:         "https://example.com/video1.mp4",
			Level:       "B2",
			Tags:        []string{"History", "World War II"},
			Dialect:     "fl",
		},

	}

	json.NewEncoder(w).Encode(videos)
}
