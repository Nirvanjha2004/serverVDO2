

# 🚀 Scalable Video Transcoding System

A cloud-native, event-driven distributed system built on **AWS** to transcode high-resolution videos into multiple formats using **FFmpeg** and **Node.js**.

## 🏗️ System Architecture

The architecture follows a decoupled, microservices-based approach using a "Producer-Consumer" pattern.

### 1. Frontend & API Layer

* **React (Vite) + Axios**: Handles user authentication via **Cognito** and provides a dashboard to upload/view videos.
* **API Gateway**: Acts as the entry point, secured by a **JWT Authorizer**.
* **Lambda (Auth & Metadata)**:
* **AuthLambda**: Generates **S3 Presigned URLs** for secure, direct-to-S3 uploads and initializes metadata in DynamoDB.
* **ListUserVideos**: Fetches user-specific video history and generates temporary download links.



### 2. Storage & Messaging

* **Amazon S3**:
* `raw-bucket`: Stores original uploads.
* `processed-bucket`: Stores transcoded outputs.


* **Amazon SQS**: Acts as a buffer. S3 triggers an event notification to SQS whenever a new `.mp4` is uploaded.

### 3. Compute (The Worker)

* **AWS ECS (Fargate)**: Runs dockerized workers that poll SQS for new tasks.
* **Docker & FFmpeg**: The worker uses FFmpeg to transcode videos into different resolutions (e.g., 480p).
* **Status Updates**: Upon completion, the worker updates the **DynamoDB** record from `PENDING` to `COMPLETED`.

### 4. Database

* **Amazon DynamoDB**: A NoSQL table (`UserVideos`) storing metadata like `fileName`, `status`, `rawKey`, and `processedKey`.

---

## 🛠️ Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React, TypeScript, Tailwind CSS |
| **Backend** | Node.js (TypeScript), AWS SDK v3 |
| **Compute** | AWS Lambda, AWS ECS (Fargate), Docker |
| **Database** | Amazon DynamoDB |
| **DevOps** | Amazon ECR, CloudWatch Logs, IAM Roles |

---

## ⚡ Key Features & SDE Concepts

* **Event-Driven Scaling**: The system automatically scales based on the number of messages in the SQS queue.
* **Security (Least Privilege)**: Implemented fine-grained IAM roles, distinguishing between **Task Execution Roles** and **Task Roles**.
* **Presigned URLs**: Ensures private S3 buckets remain secure while allowing temporary user access for uploads and downloads.
* **Fault Tolerance**: SQS ensures that if a worker fails, the message remains in the queue for another worker to retry.

---

## 📂 Project Structure

```text
.
├── auth-lambda/          # Code for Presigned URL & DB Initialization
├── list-videos-lambda/   # Code for fetching user video history
├── worker/               # Dockerized Node.js + FFmpeg transcoder
│   ├── Dockerfile
│   └── index.ts
└── frontend/             # React dashboard for users

```

---

## 👨‍💻 Author

**Nirvan Jha** *Mechanical Engineering, IIITDM Kancheepuram (2027 Graduate)*

*Focus: Full-Stack Development & Systems Programming*

---