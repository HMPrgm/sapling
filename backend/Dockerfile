# Use an official Go runtime as a parent image
FROM golang:1.18-alpine

# Set the working directory in the container
WORKDIR /app

# Copy the go.mod and go.sum files to the container
COPY go.* ./

# Download all dependencies. Dependencies will be cached if the go.mod and go.sum files are not changed
RUN go mod download

# Copy the rest of the application code to the container
COPY . .

# Build the Go application
RUN go build -o ./out/dist ./cmd/server

# Expose port 8080 to the outside world
EXPOSE 8080

# Command to run the application
CMD ["./out/dist"]
