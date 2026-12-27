# SmartSplit AI

Full-stack group expense splitter with AI receipt scanning, powered by a shared Java (Spring Boot + Spring AI) backend serving a Vite React web dashboard and a React Native (Expo) mobile app.

## Monorepo Layout

```text
smartsplit-ai/
├── backend/             # Java 21 + Spring Boot 4.2.x + Spring AI 2.1.x (Maven)
├── web/                 # Vite + React + TypeScript + Tailwind CSS
├── mobile/              # React Native + Expo + TypeScript
├── shared/              # Shared TypeScript interfaces (web & mobile)
├── docker-compose.yml   # Local PostgreSQL 16 service
├── .env.example         # Environment variable template
└── .gitignore
```

## Local Startup Commands

### 1. Start PostgreSQL
```bash
docker compose up -d
```

### 2. Run Backend (`http://localhost:8080`)
```bash
cd backend
mvn spring-boot:run
```
Health check: `GET http://localhost:8080/api/health`

### 3. Run Web Frontend (`http://localhost:5173`)
```bash
cd web
npm install
npm run dev
```

### 4. Run Mobile App (Expo)
```bash
cd mobile
npm install
npx expo start
```
