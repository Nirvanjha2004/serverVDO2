import {
    DeleteMessageCommand,
    ReceiveMessageCommand,
    SQSClient,
    type Message
} from "@aws-sdk/client-sqs";
import fs from "fs";
import path from "path";
import { exec } from "child_process";
import { promisify } from "util";
import { pipeline } from "stream/promises";
import {
    S3Client,
    GetObjectCommand,
    PutObjectCommand
} from "@aws-sdk/client-s3";
import type { Readable } from "stream";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, UpdateCommand } from "@aws-sdk/lib-dynamodb";
// Clients initialization
const s3 = new S3Client({ region: process.env.AWS_REGION || "us-east-1" });

const ddbClient = new DynamoDBClient({ region: process.env.AWS_REGION || "us-east-1" });
const dynamo = DynamoDBDocumentClient.from(ddbClient);
const execPromise = promisify(exec);
const sqsClient = new SQSClient({
    region: process.env.AWS_REGION || "us-east-1",
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_ID!,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!
    }
});

/**
 * Main function that polls SQS and processes videos in a loop
 */
async function init() {
    console.log("🚀 Worker started. Polling for messages...");

    // LONG POLLING LOOP: Keep working until the queue is empty
    while (true) {
        const command = new ReceiveMessageCommand({
            QueueUrl: process.env.AWS_QUEUE_URL,
            MaxNumberOfMessages: 1, // High quality processing: 1 by 1
            WaitTimeSeconds: 20    // Long polling: wait up to 20s for a message
        });

        try {
            const { Messages } = await sqsClient.send(command);

            // SCALE-TO-ZERO TRIGGER: 
            // If no messages are returned after the wait time, shut down.
            if (!Messages || Messages.length === 0) {
                console.log("📭 Queue is empty. Shutting down worker to save costs...");
                process.exit(0);
            }

            for (const message of Messages) {
                const { ReceiptHandle } = message;

                console.log(`📩 Received Message: ${message.MessageId}`);

                // 1. Core Processing Logic
                await processVideo(message);

                // 2. Delete after success to ensure it doesn't reappear in queue
                const deleteCommand = new DeleteMessageCommand({
                    QueueUrl: process.env.AWS_QUEUE_URL,
                    ReceiptHandle: ReceiptHandle
                });

                await sqsClient.send(deleteCommand);
                console.log("✅ Message deleted successfully.");
            }

        } catch (err) {
            console.error("❌ Critical Error in Polling:", err);
            // Exit with error code 1 so AWS knows something went wrong
            process.exit(1);
        }
    }
}

/**
 * Handles the S3 download, FFmpeg transcoding, and S3 upload
 */
/**
 * Handles the S3 download, FFmpeg transcoding, and S3 upload
 * Optimized for User-specific subfolders
 */
async function processVideo(message: Message) {
    let localInputPath: string | null = null;
    let localOutputPath: string | null = null;

    try {
        if (!message.Body) return;

        const body = JSON.parse(message.Body);

        // 1. Validate S3 Event
        if (!body.Records || body.Records.length === 0) {
            console.log("⚠️ Not a valid S3 event record. Skipping.");
            return;
        }

        const bucketName = body.Records[0].s3.bucket.name;
        // Decodes special characters in the key (like spaces or +)
        const fullKey = decodeURIComponent(body.Records[0].s3.object.key.replace(/\+/g, " "));

        console.log(`🎬 PROCESSING: s3://${bucketName}/${fullKey}`);

        // 2. Extract UserSub and File Details from the Key
        // Example fullKey: "uploads/user-123-abc/174056789-video.mp4"
        const keyParts = fullKey.split('/');
        if (keyParts.length < 3) {
            console.error("❌ Unexpected key format. Expected: uploads/{userSub}/{fileName}");
            return;
        }

        const userSub = keyParts[1]; // Extracts "user-123-abc"
        const fileNameWithTimestamp = keyParts[2]; // Extracts "174056789-video.mp4"

        if (!fileNameWithTimestamp) {
            console.error("❌ Missing file name in key path.");
            return;
        }

        // Local paths for processing
        const localFileName = path.basename(fullKey);
        localInputPath = path.join("/tmp", localFileName);
        localOutputPath = path.join("/tmp", `transcoded-${localFileName}`);

        // 3. Download from S3 to /tmp
        await downloadFromS3(bucketName, fullKey, localInputPath);

        // 4. Transcode to 480p using FFmpeg
        await transcodeVideo(localInputPath, localOutputPath);

        // 5. Construct Namespaced Output Key
        // Format: "processed/{userSub}/transcoded-{fileName}-480p.mp4"
        const parsedName = path.parse(fileNameWithTimestamp).name;
        const outputKey = `processed/${userSub}/${parsedName}-480p.mp4`;

        // 6. Upload results to the PROCESSED bucket
        await uploadToS3(process.env.AWS_PROCESSED_BUCKET!, outputKey, localOutputPath);
        // --- 7. Update Status in DynamoDB ---
        // Note: You already have userSub and fileNameWithTimestamp from our previous 'split' logic
        const videoTable = process.env.DYNAMODB_VIDEO_TABLE;
        const timestamp = fileNameWithTimestamp.split('-')[0]; // Extracts the timestamp from the filename

        if (videoTable) {
            await dynamo.send(new UpdateCommand({
                TableName: videoTable,
                Key: {
                    pk: `USER#${userSub}`,
                    sk: `VIDEO#${timestamp}`
                },
                UpdateExpression: "SET #s = :status, processedKey = :pKey, updatedAt = :time",
                ExpressionAttributeNames: { "#s": "status" },
                ExpressionAttributeValues: {
                    ":status": "COMPLETED",
                    ":pKey": outputKey,
                    ":time": new Date().toISOString()
                }
            }));
            console.log("✅ DynamoDB status updated to COMPLETED");
        }
        console.log(`📤 Finished! User: ${userSub} | Uploaded to: ${outputKey}`);

    } catch (error) {
        console.error("❌ FAILED to process video:", error);
        throw error; // Re-throw to keep message in SQS if using a Dead Letter Queue
    } finally {
        // 7. ALWAYS CLEANUP: Prevent Fargate/ECS disk from filling up
        if (localInputPath && fs.existsSync(localInputPath)) {
            fs.unlinkSync(localInputPath);
        }
        if (localOutputPath && fs.existsSync(localOutputPath)) {
            fs.unlinkSync(localOutputPath);
        }
        console.log("🧹 Local /tmp cleaned up.");
    }
}

// --- Helper Functions ---

async function downloadFromS3(bucket: string, key: string, downloadPath: string) {
    console.log("📥 Downloading from S3...");
    const command = new GetObjectCommand({ Bucket: bucket, Key: key });
    const response = await s3.send(command);

    if (!response.Body) throw new Error("S3 Object has no body");

    await pipeline(response.Body as Readable, fs.createWriteStream(downloadPath));
}

async function uploadToS3(bucket: string, key: string, filePath: string) {
    console.log("📤 Uploading results to S3...");
    const fileStream = fs.createReadStream(filePath);
    const command = new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: fileStream,
        ContentType: "video/mp4"
    });
    return s3.send(command);
}

async function transcodeVideo(inputPath: string, outputPath: string) {
    console.log("⚙️ Starting FFmpeg transcoding (480p)...");

    // -vf scale=-2:480 keeps aspect ratio, -preset ultrafast saves time/money
    const ffmpegCommand = `ffmpeg -i "${inputPath}" -vf scale=-2:480 -c:a copy -preset ultrafast "${outputPath}" -y`;

    try {
        await execPromise(ffmpegCommand);
        console.log("✨ Transcoding complete.");
    } catch (error: any) {
        console.error("FFmpeg Error:", error.stderr || error.message);
        throw new Error("Transcoding failed");
    }
}

// Start the worker
init();