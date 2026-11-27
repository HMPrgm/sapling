package main

import (
	"encoding/json"
	"log"
	"net/http"
	"os"
	"sapling/internal/handlers"

	"github.com/joho/godotenv"
)

type Message struct {
	Text string `json:"text"`
}

func helloHandler(w http.ResponseWriter, r *http.Request) {
	// Set the content type to application/json
	w.Header().Set("Content-Type", "application/json")

	// Create a message
	message := Message{Text: "Hello from the Go backend!"}

	// Encode the message as JSON and write it to the response
	json.NewEncoder(w).Encode(message)
}

func setupRoutes() {
	http.HandleFunc("/api/videos", handlers.GetVideos)
	http.HandleFunc("/api/videos/{id}", handlers.GetVideoByID)

	http.HandleFunc("/api/hello", helloHandler)
}

func setupEnv() {
	if err := godotenv.Load(); err != nil {
		if os.Getenv("YOUTUBE_API_KEY") == "" {
			log.Println("Warning: no .env file found and YOUTUBE_API_KEY is not set in environment")
		}
	}
}

func main() {
	setupRoutes()
	setupEnv()

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	log.Println("Starting server on :" + port)
	if err := http.ListenAndServe(":"+port, nil); err != nil {
		log.Fatal(err)
	}
}
