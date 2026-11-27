# Dutch Language Learning Platform

This project is a web application for learning Dutch through videos, inspired by platforms like Dreaming Spanish. It features a React frontend and a Go backend.

## Project Structure

- `frontend/`: The React application.
- `backend/`: The Go application.
- `docker-compose.yml`: For running the application with Docker.

## Getting Started

### Prerequisites

- [Docker](https://www.docker.com/products/docker-desktop)
- [Node.js](https://nodejs.org/) and [npm](https://www.npmjs.com/) (for local frontend development)
- [Go](https://golang.org/) (for local backend development)

### Running with Docker

The easiest way to run the application on any machine is with Docker Compose:

1. Copy `.env.example` to `.env` and add your `YOUTUBE_API_KEY`:
   ```bash
   cp .env.example .env
   ```
2. Build and start both containers:
   ```bash
   docker compose up --build
   ```

- The frontend will be available at [http://localhost:3000](http://localhost:3000).
- The backend will be available at [http://localhost:8080](http://localhost:8080).

### Local Development

#### Frontend

To run the frontend locally:

```bash
cd frontend
npm install
npm start
```

#### Backend

To run the backend locally:

```bash
cd backend
go run cmd/server/main.go
```
