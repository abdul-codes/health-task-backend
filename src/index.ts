import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import "dotenv/config";
import compression from "compression";
import authRoutes from "./routes/authRoutes";
import userRoutes from "./routes/userRoutes";
import patientRoutes from "./routes/patientRoutes";
import taskRoutes from "./routes/taskRoutes";
import appointmentRoutes from "./routes/appointmentRoutes";
import notificationRoutes from "./routes/notificationRoutes";
import scannedDocumentRoutes from "./routes/scannedDocumentRoutes";
import { errorHandler } from "./middleware/errorHandler";
// import { initSocket } from "./utils/socket";
// import http from "http";

const app = express();
//const server = http.createServer(app);
// const io = initSocket(server);

app.use(compression());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors());

// app.use(cors({
//   origin: ['https://yourapp.com', 'https://admin.yourapp.com'],
//   credentials: true
// }));

// Vercel sits in front of the app; trust its X-Forwarded-For so req.ip is the client's IP
app.set("trust proxy", 1);

// Rate limiting is applied per route in authRoutes (see rateLimitMiddleware)
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/patients", patientRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/appointments", appointmentRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/scanned-documents", scannedDocumentRoutes);

app.get("/api/test", async (req: Request, res: Response) => {
  res.json({ messsage: "hello and welcome back" });
});

// --- Socket.IO Connection Logic ---
// io.on("connection", (socket) => {
//   console.log("A user connected:", socket.id);

//   // This logic allows a user to join a "room" based on their userId
//   // so you can send them targeted notifications.
//   socket.on("joinRoom", (userId) => {
//     socket.join(userId);
//     console.log(`User ${socket.id} joined room ${userId}`);
//   });

//   socket.on("disconnect", () => {
//     console.log("User disconnected:", socket.id);
//   });
// });

// use server.listen for socketio
// const PORT = process.env.PORT || 8000;
// server.listen(PORT, () => {
//   console.log("Server running on localhost:8000");
// });

// Error handling middleware
app.use(errorHandler);

module.exports = app;