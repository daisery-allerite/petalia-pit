# Petalia: Bouquet Pre-Order System

A web application where customers browse bouquets and schedule a pickup, and an admin manages bouquets and orders.

## Technologies Used
HTML, CSS, JavaScript, Node.js, SQLite, Docker

## Instructions
1. Build the image: `docker build -t petalia .`
2. Run the container: `docker run -d -p 8080:80 -v petalia-data:/data --name petalia-app petalia`
3. Open `http://localhost:8080` (or `http://SERVER-IP:8080` on a server).
4. Get the first admin setup code: `docker logs petalia-app`
