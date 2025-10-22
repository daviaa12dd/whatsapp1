# WhatsApp Dashboard - Evolution API

## Overview
This is a modern, responsive WhatsApp Chat Dashboard built with React, TypeScript, and Vite. It integrates with the Evolution API to manage WhatsApp conversations, send messages, and monitor connection status in real-time.

## Tech Stack
- **Frontend**: React 18, TypeScript, Vite
- **UI Framework**: Tailwind CSS, Shadcn/ui components
- **State Management**: React Query (@tanstack/react-query)
- **Routing**: React Router v6
- **Backend Integration**: Evolution API via Supabase Edge Functions (optional)
- **Build Tool**: Vite 5

## Project Structure
```
├── src/
│   ├── components/       # React components (ChatArea, ConversationList, etc.)
│   ├── pages/           # Page components (Index, Settings)
│   ├── lib/             # Utilities and API clients
│   ├── integrations/    # Supabase integration
│   └── App.tsx          # Main application component
├── supabase/            # Edge Functions for Evolution API proxy
├── public/              # Static assets
└── vite.config.ts       # Vite configuration
```

## Development Setup (Replit)
1. **Port Configuration**: The app runs on port 5000 (configured in vite.config.ts)
2. **Development Server**: Run `npm run dev` to start the Vite dev server
3. **Hot Module Reload**: Enabled for fast development

## Configuration
The app can work in two modes:

### 1. With Supabase (recommended for production)
- Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` environment variables
- Edge Functions proxy requests to Evolution API (handles CORS and security)

### 2. Without Supabase (development/testing)
- The app includes mock data for testing
- Can be configured to call Evolution API directly (requires CORS configuration)

## Evolution API Integration
The dashboard connects to Evolution API for WhatsApp functionality:
- **API URL**: The Evolution API server endpoint
- **API Key**: Global authentication key (AUTHENTICATION_API_KEY)
- **Instance Name**: The WhatsApp instance name

Configuration is done via the Settings page (`/settings`) and stored in localStorage.

## Features
- Real-time conversation list
- Message viewing and sending
- Connection status monitoring
- Mock mode for testing without API
- Responsive design with dark/light theme support
- Audio, image, video, and document message support

## Recent Changes (2025-10-22)
- Configured for Replit environment
- Updated vite.config.ts to bind to 0.0.0.0:5000
- Added .gitignore for Node.js projects
- Fixed Supabase client to handle missing environment variables
- Configured workflow to run dev server on port 5000

## User Preferences
- None specified yet

## Architecture Notes
- The app uses Supabase Edge Functions as a proxy between the frontend and Evolution API
- This approach solves CORS issues and keeps API credentials secure
- Mock data is available for development and testing
- All configuration is stored in browser localStorage
