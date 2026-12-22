import "dotenv/config"
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import Routes from "./routes/index.js"

const app = express();
const PORT = 5000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(helmet());
app.use(cors({
    origin: ["http://localhost:3000"],
    methods:["GET", "POST", "PUT", "PATCH", "DELETE"],
    credentials: true
}));
app.use(cookieParser(process.env.SECRET_KEY));

app.use("/app", Routes)
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
