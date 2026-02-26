---

# 🎥 ScaleTranscode

**ScaleTranscode** is a high-performance, distributed video transcoding platform built on AWS. It allows users to upload high-resolution videos and automatically converts them into web-optimized formats (e.g., 480p) using a decoupled producer-consumer architecture.

## ✨ Key Features

* **Secure Direct Uploads**: Uses S3 Presigned URLs to allow users to upload files up to 2GB directly from the browser, bypassing the server.
* **Event-Driven Processing**: S3 triggers SQS messages upon upload, ensuring that transcoding starts immediately.
* **Distributed Workers**: Dockerized Node.js workers running on AWS ECS (Fargate) handle the heavy lifting of FFmpeg transcoding.
* **Real-time Status Updates**: DynamoDB tracks the video lifecycle from `PENDING` to `COMPLETED`.
* **Authorized Access**: Secured with AWS Cognito (JWT) and fine-grained IAM roles (Least Privilege).

## 🛠️ Tech Stack

* **Frontend**: React (Vite), TypeScript, Tailwind CSS
* **Backend**: Node.js, AWS SDK v3, FFmpeg
* **Cloud Infrastructure (AWS)**:
* **S3**: Original and processed video storage
* **SQS**: Decoupling and message queuing
* **ECS Fargate**: Serverless container orchestration
* **DynamoDB**: Metadata and status tracking
* **Cognito**: User authentication



## 🚀 Getting Started

### Prerequisites

* AWS Account with CLI configured
* Docker installed locally (for worker development)
* Node.js v18+

### Environment Variables

Create a `.env` file in the respective directories with the following:

**Auth & List Lambda:**

```env
S3_BUCKET_NAME=your-raw-bucket-name
AWS_PROCESSED_BUCKET=your-processed-bucket-name
DYNAMODB_VIDEO_TABLE=UserVideos
AWS_REGION=ap-south-1

```

**ECS Worker:**

```env
DYNAMODB_VIDEO_TABLE=UserVideos
SQS_QUEUE_URL=your-sqs-url
AWS_REGION=ap-south-1

```

### Installation

1. **Clone the repo:**
```bash
git clone https://github.com/nirvanjha/scaletranscode.git

```


2. **Setup Frontend:**
```bash
cd frontend && npm install && npm run dev

```


3. **Deploy Worker:**
```bash
docker build -t video-transcoder-worker .
# Push to ECR and update ECS Task Definition

```



---

## 🏗️ Architecture Design

The system is designed to be **highly available** and **fault-tolerant**. By using SQS as a buffer, the compute layer (ECS) can scale independently based on demand, and messages are never lost even if a worker fails during a task.

## 📝 Author

**Nirvan Jha** *Mechanical Engineering Student at IIITDM Kancheepuram*

*Passionate about Systems Programming, AWS, and Scalable Web Applications*

---

