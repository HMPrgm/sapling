package main

import (
	"encoding/json"
	"log"
	"net/http"
	"sapling/internal/handlers"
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

func main() {
	http.HandleFunc("/api/videos", handlers.GetVideos)
	http.HandleFunc("/api/hello", helloHandler)

	log.Println("Starting server on :8080")
	if err := http.ListenAndServe(":8080", nil); err != nil {
		log.Fatal(err)
	}
}
