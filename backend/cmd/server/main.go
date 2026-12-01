package main

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"sapling/internal/auth"
	"sapling/internal/handlers"
	"sapling/internal/store"
	"time"

	"cloud.google.com/go/firestore"
	"github.com/joho/godotenv"
)

type Message struct {
	Text string `json:"text"`
}

func helloHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	message := Message{Text: "Hello from the Go backend!"}
	_ = json.NewEncoder(w).Encode(message)
}

func setupRoutes(
	mux *http.ServeMux,
	videoHandler *handlers.VideoHandler,
	authHandler *handlers.AuthHandler,
	vocabHandler *handlers.VocabHandler,
	lookupHandler *handlers.LookupHandler,
	settingsHandler *handlers.SettingsHandler,
) {
	mux.HandleFunc("GET /api/videos", videoHandler.GetVideos)
	mux.HandleFunc("POST /api/videos", videoHandler.AddVideo)
	mux.HandleFunc("GET /api/videos/{id}", videoHandler.GetVideoByID)

	mux.HandleFunc("GET /api/vocab", vocabHandler.ListVocab)
	mux.HandleFunc("POST /api/vocab", vocabHandler.CreateVocab)
	mux.HandleFunc("GET /api/vocab/lookup", lookupHandler.Lookup)
	mux.HandleFunc("POST /api/vocab/deck", vocabHandler.AddToDeck)
	mux.HandleFunc("GET /api/vocab/export", vocabHandler.ExportVocab)
	mux.HandleFunc("POST /api/vocab/export", vocabHandler.ExportVocabFromBody)
	mux.HandleFunc("PATCH /api/vocab/{id}", vocabHandler.UpdateVocab)
	mux.HandleFunc("POST /api/vocab/{id}/review", vocabHandler.ReviewVocab)
	mux.HandleFunc("DELETE /api/vocab/{id}", vocabHandler.DeleteVocab)

	mux.HandleFunc("GET /api/settings", settingsHandler.GetSettings)
	mux.HandleFunc("PATCH /api/settings", settingsHandler.PatchSettings)

	mux.HandleFunc("POST /api/auth/logout", authHandler.Logout)
	mux.HandleFunc("GET /api/auth/me", authHandler.Me)
	mux.HandleFunc("GET /api/auth/google/login", authHandler.GoogleLogin)
	mux.HandleFunc("GET /api/auth/google/callback", authHandler.GoogleCallback)

	mux.HandleFunc("GET /api/hello", helloHandler)
}

func setupEnv() {
	if err := godotenv.Load(); err != nil {
		if os.Getenv("YOUTUBE_API_KEY") == "" {
			log.Println("Warning: no .env file found and YOUTUBE_API_KEY is not set in environment")
		}
	}
}

func initFirestore(ctx context.Context) (*firestore.Client, error) {
	projectID := os.Getenv("GOOGLE_CLOUD_PROJECT")
	if projectID == "" {
		if os.Getenv("FIRESTORE_EMULATOR_HOST") != "" {
			projectID = "sapling-local"
		} else {
			projectID = firestore.DetectProjectID
		}
	}
	return firestore.NewClient(ctx, projectID)
}

func main() {
	setupEnv()

	ctx := context.Background()
	fsClient, err := initFirestore(ctx)
	if err != nil {
		log.Fatalf("Failed to initialize Firestore client: %v", err)
	}
	defer fsClient.Close()

	videoStore := store.NewFirestoreVideoStore(fsClient)
	ytClient := handlers.NewYouTubeClient(os.Getenv("YOUTUBE_API_KEY"))
	videoHandler := handlers.NewVideoHandler(videoStore, ytClient)

	userStore := store.NewFirestoreUserStore(fsClient)
	vocabStore := store.NewFirestoreVocabStore(fsClient)
	reviewStatsStore := store.NewFirestoreReviewStatsStore(fsClient)
	settingsStore := store.NewFirestoreSettingsStore(fsClient)
	sessionManager := auth.NewSessionManager(os.Getenv("SESSION_SECRET"))
	googleOAuth := handlers.NewGoogleOAuthClient(
		os.Getenv("GOOGLE_CLIENT_ID"),
		os.Getenv("GOOGLE_CLIENT_SECRET"),
	)
	authHandler := handlers.NewAuthHandler(
		userStore,
		sessionManager,
		googleOAuth,
		os.Getenv("APP_BASE_URL"),
		os.Getenv("GOOGLE_REDIRECT_URL"),
	)
	vocabHandler := handlers.NewVocabHandler(vocabStore, videoStore, sessionManager)
	vocabHandler.Stats = reviewStatsStore
	lookupHandler := handlers.NewLookupHandler()
	settingsHandler := handlers.NewSettingsHandler(settingsStore, sessionManager)

	seedCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	if err := handlers.SeedDefaultsIfEmpty(seedCtx, videoHandler); err != nil {
		log.Printf("Warning: failed to seed starter videos: %v", err)
	}

	mux := http.NewServeMux()
	setupRoutes(mux, videoHandler, authHandler, vocabHandler, lookupHandler, settingsHandler)

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	log.Println("Starting server on :" + port)
	if err := http.ListenAndServe(":"+port, mux); err != nil {
		log.Fatal(err)
	}
}
