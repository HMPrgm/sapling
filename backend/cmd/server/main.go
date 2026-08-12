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
	err := godotenv.Load()
	if err != nil {
		log.Fatal("Error loading .env file")
	}

}

func main() {
	setupRoutes()
	setupEnv()

	port := os.Getenv("PORT")

	log.Println("Starting server on :" + port)
	if err := http.ListenAndServe(":"+port, nil); err != nil {
		log.Fatal(err)
	}
}
