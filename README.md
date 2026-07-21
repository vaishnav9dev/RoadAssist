# 🚗 RoadAssist - Roadside Vehicle Assistance Platform

![React](https://img.shields.io/badge/Frontend-React-blue)
![Node.js](https://img.shields.io/badge/Backend-Node.js-green)
![Express](https://img.shields.io/badge/Framework-Express-lightgrey)
![JWT](https://img.shields.io/badge/Auth-JWT-orange)
![License](https://img.shields.io/badge/Status-Student_Project-success)

## 📖 Overview

RoadAssist is a Full Stack Roadside Vehicle Assistance Platform developed as a B.Tech Computer Science (Artificial Intelligence) project.

The platform connects customers experiencing vehicle breakdowns with nearby mechanics through a simple workflow managed by an administrator.

The project demonstrates Full Stack Web Development using React, Node.js, Express.js, REST APIs, JWT Authentication, and role-based dashboards.

---

# 🎯 Problem Statement

Vehicle breakdowns can happen anytime and anywhere. Finding a nearby trusted mechanic during emergencies can be difficult.

RoadAssist aims to solve this problem by providing an online platform where:

- Customers can request roadside assistance.
- Mechanics can register to provide services.
- Admins verify mechanics and manage requests.
- Customers can track their request status in real time.

---

# 🚀 Features

## 👤 Customer Module

- User Registration
- User Login
- Request Roadside Assistance
- Vehicle Details Submission
- Current Location Support
- Emergency Priority Selection
- Track Request Status
- View Assigned Mechanic
- Customer Dashboard

---

## 🔧 Mechanic Module

- Apply as Mechanic
- Mechanic Dashboard
- View Assigned Requests
- Accept Job
- Start Repair
- Complete Repair
- Update Request Status

---

## 🛡️ Admin Module

- Admin Login
- View Customer Requests
- Delete Requests
- Update Request Status
- View Mechanic Applications
- Approve Mechanics
- Reject Mechanics
- Assign Mechanics to Requests

---

## 🔐 Authentication

- User Registration
- User Login
- Password Hashing using bcrypt
- JWT Authentication
- Protected Backend APIs

---

# 🛠 Tech Stack

## Frontend

- React.js
- React Router DOM
- CSS3
- Fetch API

---

## Backend

- Node.js
- Express.js
- JWT (JSON Web Token)
- bcrypt.js
- CORS

---

## Database

Currently using:

- In-memory JavaScript Arrays

Future Version:

- MongoDB

---

# 📂 Project Structure

```
RoadAssist
│
├── frontend
│   ├── src
│   │   ├── components
│   │   ├── pages
│   │   ├── styles
│   │   └── App.jsx
│   │
│   └── package.json
│
├── backend
│   ├── middleware
│   ├── server.js
│   └── package.json
│
├── screenshots
│
└── README.md
```

---

# ⚙️ Installation

## Clone Repository

```bash
git clone https://github.com/vaishnav9dev/RoadAssist.git
```

---

## Backend

```bash
cd backend

npm install

npm start
```

Server runs at

```
http://localhost:5000
```

---

## Frontend

```bash
cd frontend

npm install

npm run dev
```

Frontend runs at

```
http://localhost:5173
```

---

# 📌 API Endpoints

## Authentication

```
POST /register

POST /login
```

---

## Customer

```
POST /request-mechanic

GET /requests

DELETE /delete-request/:id
```

---

## Mechanic

```
POST /apply-mechanic

GET /mechanic-applications

GET /approved-mechanics

PUT /accept-request/:id

PUT /update-status/:id
```

---

## Admin

```
PUT /approve-mechanic/:id

PUT /reject-mechanic/:id

PUT /assign-mechanic/:id
```

---

# 🔄 Workflow

```
Customer
      │
      ▼
Submit Request
      │
      ▼
Admin Reviews Request
      │
      ▼
Assign Mechanic
      │
      ▼
Mechanic Accepts Job
      │
      ▼
Repair Started
      │
      ▼
Repair Completed
      │
      ▼
Customer Receives Service
```

---

# 📸 Screenshots

## Home Page

(Add Screenshot)

---

## Customer Dashboard

(Add Screenshot)

---

## Mechanic Dashboard

(Add Screenshot)

---

## Admin Dashboard

(Add Screenshot)

---

## Login Page

(Add Screenshot)

---

# 💡 Future Improvements

- MongoDB Database
- Google Maps Integration
- Live GPS Tracking
- Push Notifications
- Payment Gateway
- File Upload for Vehicle Images
- Mechanic Ratings & Reviews
- Email Notifications
- SMS Alerts
- Cloud Deployment
- Docker Support

---

# 📚 Concepts Demonstrated

- Full Stack Development
- REST API Design
- JWT Authentication
- Password Hashing
- CRUD Operations
- React Hooks
- React Router
- State Management
- Component Based Architecture
- Role Based Access Control
- Client-Server Communication

---

# 👨‍💻 Author

**Vaishnav**

B.Tech Computer Science & Engineering (Artificial Intelligence)

Indian Institute of Information Technology, Design and Manufacturing (IIITDM) Kancheepuram

GitHub:
https://github.com/vaishnav9dev

---

# ⭐ Acknowledgements

This project was developed as part of my learning journey in Full Stack Web Development and Software Engineering. It serves as a practical implementation of modern web technologies while addressing a real-world problem of roadside vehicle assistance.

---

## ⭐ If you found this project interesting, consider giving it a star!
