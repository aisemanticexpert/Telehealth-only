# Telehealth-Only

Standalone telehealth video consultation service extracted from SwarmCare.

## Features

- **Multi-Party Video Calls** - Up to 10 participants per session
- **WebRTC Peer-to-Peer** - Direct browser-to-browser communication
- **Screen Sharing** - Share medical images and documents
- **In-Call Chat** - Text messaging during consultations
- **Call Recording** - Record sessions for documentation (MP4/WebM)
- **Role-Based Access** - Doctor, Patient, Nurse, Specialist roles
- **Admin Controls** - Kick, mute, disable video for participants
- **Hand Raising** - Participant can raise hand for attention
- **Reactions** - Emoji reactions during calls

## Quick Start

### Using Docker (Recommended)

```bash
# Clone the repository
git clone <repo-url>
cd Telehealth-only

# Start all services
docker-compose up -d --build

# Access the application
open http://localhost:3000
```

### Manual Setup

#### Backend (FastAPI)

```bash
cd telehealth-api

# Create virtual environment
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Run the server
uvicorn main:app --host 0.0.0.0 --port 8001 --reload
```

#### Frontend (Next.js)

```bash
cd telehealth-ui

# Install dependencies
npm install

# Run development server
npm run dev
```

## Demo Accounts

| Role | Username | Password |
|------|----------|----------|
| Doctor | doctor1 | doctor123 |
| Patient | patient1 | patient123 |
| Nurse | nurse1 | nurse123 |
| Specialist | specialist1 | specialist123 |

## Architecture

```
┌─────────────────────────────────────────────────┐
│                   Browser                        │
│  ┌─────────────┐          ┌─────────────┐       │
│  │  User A     │◄────────►│  User B     │       │
│  │  (WebRTC)   │  P2P     │  (WebRTC)   │       │
│  └─────────────┘          └─────────────┘       │
└─────────────────────────────────────────────────┘
           │                        │
           │ Signaling              │ Signaling
           │ (WebSocket)            │ (WebSocket)
           ▼                        ▼
┌─────────────────────────────────────────────────┐
│              Nginx (Port 80)                     │
│  - Reverse Proxy                                 │
│  - WebSocket Upgrade                             │
│  - Static File Serving                           │
└─────────────────────────────────────────────────┘
           │                        │
           ▼                        ▼
┌─────────────────┐      ┌────────────────────────┐
│  Next.js UI     │      │  FastAPI Backend       │
│  (Port 3000)    │      │  (Port 8001)           │
│                 │      │                        │
│  - React 18     │      │  - WebRTC Signaling    │
│  - WebRTC Client│      │  - Room Management     │
│  - Tailwind CSS │      │  - Recording Storage   │
└─────────────────┘      │  - Authentication      │
                         └────────────────────────┘
```

## API Endpoints

### Authentication
- `POST /api/auth/login` - Login and get token
- `POST /api/auth/register` - Register new user
- `GET /api/auth/me` - Get current user info

### Telehealth
- `GET /api/telehealth/status` - Service status
- `GET /api/telehealth/rooms` - List active rooms
- `GET /api/telehealth/rooms/{room_id}` - Get room details
- `POST /api/telehealth/rooms/create` - Create new room

### Recordings
- `POST /api/telehealth/recordings/upload` - Upload recording
- `GET /api/telehealth/recordings/{filename}` - Download recording
- `GET /api/telehealth/recordings` - List recordings
- `DELETE /api/telehealth/recordings/{filename}` - Delete recording

### WebSocket
- `WS /ws/webrtc` - WebRTC signaling

## WebSocket Message Types

| Type | Description |
|------|-------------|
| `join` | Join a room |
| `leave` | Leave a room |
| `offer` | WebRTC SDP offer |
| `answer` | WebRTC SDP answer |
| `ice-candidate` | ICE candidate |
| `mute`/`unmute` | Audio control |
| `video-on`/`video-off` | Video control |
| `chat` | Chat message |
| `file-share` | File transfer |
| `recording-started`/`stopped` | Recording status |
| `kick` | Remove participant |
| `force-mute` | Admin mute |
| `hand-raised`/`lowered` | Hand raise |
| `reaction` | Emoji reaction |

## Environment Variables

### Backend
| Variable | Default | Description |
|----------|---------|-------------|
| `DEBUG` | `false` | Enable debug mode |
| `CORS_ORIGINS` | `*` | Allowed origins |
| `MAX_ROOM_PARTICIPANTS` | `10` | Max participants per room |
| `MAX_RECORDING_SIZE_MB` | `500` | Max recording file size |
| `WEBSOCKET_PING_INTERVAL` | `30` | WebSocket ping interval (seconds) |

### Frontend
| Variable | Default | Description |
|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `/api` | API base URL |
| `NEXT_PUBLIC_WS_URL` | `ws://localhost/ws/webrtc` | WebSocket URL |

## STUN/TURN Servers

The application uses the following ICE servers:

**STUN:**
- `stun:stun.l.google.com:19302`
- `stun:stun1.l.google.com:19302`

**TURN:** (Configure your own for production)
- Metered.ca TURN servers (built-in)
- OpenRelay backup servers

## Production Deployment

For production deployment:

1. Set up proper TURN servers
2. Enable HTTPS (required for WebRTC)
3. Configure proper authentication (JWT)
4. Set up Redis for session storage
5. Configure proper CORS origins

## License

MIT License
