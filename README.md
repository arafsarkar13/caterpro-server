# CaterPro Server

Express + MongoDB (Mongoose) API for **CaterPro**, a catering service management platform. JavaScript only.

## Run locally

```bash
npm install
cp .env.example .env   # then add your MongoDB connection string
npm run dev
```

Check it at http://localhost:5000/api/health

## Environment variables

| Name | Purpose |
| --- | --- |
| `PORT` | Local port (default 5000) |
| `MONGODB_URI` | MongoDB Atlas connection string |
| `CLIENT_URL` | Allowed frontend origin(s) for CORS, comma-separated |
| `AUTH_URL` | Address of the client app that issues login tokens (no trailing slash) |

## Deploying to Vercel

`api/index.js` exports the Express app and `vercel.json` routes every request to it. Add the environment variables above in the Vercel project settings.

(The full README with live URL, features and packages is completed at the end of the project.)
