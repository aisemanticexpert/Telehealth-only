"""
Telehealth-Only API
===================

Standalone telehealth service with WebRTC signaling, video calls,
and RBAC authentication.

Features:
- Multi-party video calls (10+ participants)
- WebRTC signaling via WebSocket
- Room management
- Call recording upload/download
- Role-based access (Doctor, Patient, Nurse, Specialist)
- Chat and file sharing
- Admin controls (kick, mute, disable video)

Usage:
  uvicorn main:app --host 0.0.0.0 --port 8001 --reload
"""

import os
import json
import uuid
import logging
import asyncio
from datetime import datetime, timedelta
from typing import Dict, List, Optional, Any, Set
from pathlib import Path
from enum import Enum

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect, UploadFile, File, Form, Body, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field
import uvicorn

# Logging setup
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# =============================================================================
# CONFIGURATION
# =============================================================================

class Settings:
    """Application settings"""
    APP_NAME = "Telehealth-Only"
    VERSION = "1.0.0"
    DEBUG = os.getenv("DEBUG", "false").lower() == "true"

    # CORS
    CORS_ORIGINS = os.getenv("CORS_ORIGINS", "*").split(",")

    # Recordings
    RECORDINGS_DIR = Path(os.getenv("RECORDINGS_DIR", "./recordings"))
    MAX_RECORDING_SIZE_MB = int(os.getenv("MAX_RECORDING_SIZE_MB", "500"))

    # WebRTC
    MAX_ROOM_PARTICIPANTS = int(os.getenv("MAX_ROOM_PARTICIPANTS", "10"))
    WEBSOCKET_PING_INTERVAL = int(os.getenv("WEBSOCKET_PING_INTERVAL", "30"))

    # JWT (simple implementation)
    JWT_SECRET = os.getenv("JWT_SECRET", "telehealth-secret-key-change-in-production")
    JWT_EXPIRY_HOURS = int(os.getenv("JWT_EXPIRY_HOURS", "24"))


settings = Settings()

# Ensure recordings directory exists
settings.RECORDINGS_DIR.mkdir(parents=True, exist_ok=True)

# =============================================================================
# MODELS
# =============================================================================

class UserRole(str, Enum):
    """User roles for telehealth"""
    PATIENT = "patient"
    DOCTOR = "doctor"
    NURSE = "nurse"
    SPECIALIST = "specialist"
    ADMIN = "admin"


class Permission(str, Enum):
    """Permissions for telehealth actions"""
    JOIN_CALL = "join_call"
    START_CALL = "start_call"
    END_CALL = "end_call"
    RECORD_CALL = "record_call"
    KICK_PARTICIPANT = "kick_participant"
    MUTE_PARTICIPANT = "mute_participant"
    VIEW_RECORDINGS = "view_recordings"
    DELETE_RECORDINGS = "delete_recordings"


# Role permissions mapping
ROLE_PERMISSIONS = {
    UserRole.DOCTOR: [
        Permission.JOIN_CALL, Permission.START_CALL, Permission.END_CALL,
        Permission.RECORD_CALL, Permission.KICK_PARTICIPANT, Permission.MUTE_PARTICIPANT,
        Permission.VIEW_RECORDINGS
    ],
    UserRole.SPECIALIST: [
        Permission.JOIN_CALL, Permission.START_CALL, Permission.END_CALL,
        Permission.RECORD_CALL, Permission.VIEW_RECORDINGS
    ],
    UserRole.NURSE: [
        Permission.JOIN_CALL, Permission.VIEW_RECORDINGS
    ],
    UserRole.PATIENT: [
        Permission.JOIN_CALL
    ],
    UserRole.ADMIN: list(Permission)  # All permissions
}


class UserCreate(BaseModel):
    """User registration model"""
    username: str = Field(..., min_length=3, max_length=50)
    password: str = Field(..., min_length=6)
    name: str = Field(..., min_length=1)
    email: str
    role: UserRole = UserRole.PATIENT


class UserLogin(BaseModel):
    """User login model"""
    username: str
    password: str


class UserResponse(BaseModel):
    """User response model"""
    id: str
    username: str
    name: str
    email: str
    role: UserRole
    permissions: List[str]


class TokenResponse(BaseModel):
    """JWT token response"""
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserResponse


class RoomCreate(BaseModel):
    """Create room request"""
    room_id: Optional[str] = None
    name: str = "Telehealth Session"
    max_participants: int = Field(default=10, ge=2, le=50)
    allow_recording: bool = True
    is_private: bool = False


class RoomResponse(BaseModel):
    """Room response model"""
    room_id: str
    name: str
    created_at: str
    participant_count: int
    participants: List[Dict[str, Any]]
    max_participants: int
    allow_recording: bool
    is_private: bool


class RecordingResponse(BaseModel):
    """Recording response model"""
    filename: str
    room_id: str
    size_bytes: int
    duration_seconds: Optional[float]
    created_at: str
    uploaded_by: str
    mime_type: str


# =============================================================================
# IN-MEMORY STORAGE (Use Redis/DB in production)
# =============================================================================

# Users database (in-memory for demo)
users_db: Dict[str, Dict[str, Any]] = {
    "doctor1": {
        "id": "user-001",
        "username": "doctor1",
        "password": "doctor123",  # In production, use hashed passwords
        "name": "Dr. Sarah Johnson",
        "email": "sarah.johnson@hospital.com",
        "role": UserRole.DOCTOR
    },
    "patient1": {
        "id": "user-002",
        "username": "patient1",
        "password": "patient123",
        "name": "John Smith",
        "email": "john.smith@email.com",
        "role": UserRole.PATIENT
    },
    "nurse1": {
        "id": "user-003",
        "username": "nurse1",
        "password": "nurse123",
        "name": "Emily Davis",
        "email": "emily.davis@hospital.com",
        "role": UserRole.NURSE
    },
    "specialist1": {
        "id": "user-004",
        "username": "specialist1",
        "password": "specialist123",
        "name": "Dr. Michael Chen",
        "email": "michael.chen@hospital.com",
        "role": UserRole.SPECIALIST
    }
}

# Rooms metadata
rooms_metadata: Dict[str, Dict[str, Any]] = {}

# Recordings metadata
recordings_db: Dict[str, Dict[str, Any]] = {}


# =============================================================================
# WEBRTC ROOM MANAGER
# =============================================================================

class WebRTCRoomManager:
    """
    Manages WebRTC rooms and participants for telehealth video calls.

    Features:
    - Multi-party room support (10+ participants)
    - User metadata tracking (roles, mute status, etc.)
    - Message broadcasting
    - Connection management
    """

    def __init__(self):
        # room_id -> {user_id -> WebSocket}
        self.rooms: Dict[str, Dict[str, WebSocket]] = {}
        # room_id -> {user_id -> user_data}
        self.room_users: Dict[str, Dict[str, Dict[str, Any]]] = {}
        self._lock = asyncio.Lock()

    async def join_room(
        self,
        room_id: str,
        user_id: str,
        websocket: WebSocket,
        user_data: Optional[Dict[str, Any]] = None
    ) -> List[str]:
        """
        Add a user to a room.

        Returns:
            List of existing participant IDs in the room
        """
        async with self._lock:
            if room_id not in self.rooms:
                self.rooms[room_id] = {}
                self.room_users[room_id] = {}

            # Store connection and user data
            self.rooms[room_id][user_id] = websocket
            self.room_users[room_id][user_id] = {
                "user_id": user_id,
                "joined_at": datetime.utcnow().isoformat(),
                "is_muted": False,
                "is_video_off": False,
                "is_screen_sharing": False,
                "is_hand_raised": False,
                **(user_data or {})
            }

            # Get existing participants (excluding the new user)
            existing = [uid for uid in self.rooms[room_id].keys() if uid != user_id]

            logger.info(f"User {user_id} joined room {room_id}. Total participants: {len(self.rooms[room_id])}")
            return existing

    async def leave_room(self, room_id: str, user_id: str) -> bool:
        """Remove a user from a room"""
        async with self._lock:
            if room_id in self.rooms and user_id in self.rooms[room_id]:
                del self.rooms[room_id][user_id]
                if user_id in self.room_users.get(room_id, {}):
                    del self.room_users[room_id][user_id]

                # Clean up empty rooms
                if not self.rooms[room_id]:
                    del self.rooms[room_id]
                    if room_id in self.room_users:
                        del self.room_users[room_id]

                logger.info(f"User {user_id} left room {room_id}")
                return True
            return False

    async def broadcast_to_room(
        self,
        room_id: str,
        message: Dict[str, Any],
        exclude_user: Optional[str] = None
    ):
        """Broadcast a message to all users in a room"""
        if room_id not in self.rooms:
            return

        message_str = json.dumps(message)
        disconnected = []

        for user_id, ws in self.rooms[room_id].items():
            if exclude_user and user_id == exclude_user:
                continue
            try:
                await ws.send_text(message_str)
            except Exception as e:
                logger.warning(f"Failed to send to {user_id}: {e}")
                disconnected.append(user_id)

        # Clean up disconnected users
        for user_id in disconnected:
            await self.leave_room(room_id, user_id)

    async def send_to_user(
        self,
        room_id: str,
        target_user_id: str,
        message: Dict[str, Any]
    ) -> bool:
        """Send a message to a specific user"""
        if room_id in self.rooms and target_user_id in self.rooms[room_id]:
            try:
                await self.rooms[room_id][target_user_id].send_text(json.dumps(message))
                return True
            except Exception as e:
                logger.warning(f"Failed to send to {target_user_id}: {e}")
        return False

    def get_room_participants(self, room_id: str) -> List[str]:
        """Get list of participant IDs in a room"""
        return list(self.rooms.get(room_id, {}).keys())

    def get_room_participants_with_data(self, room_id: str) -> List[Dict[str, Any]]:
        """Get participant data for all users in a room"""
        return list(self.room_users.get(room_id, {}).values())

    def update_user_data(
        self,
        room_id: str,
        user_id: str,
        updates: Dict[str, Any]
    ) -> bool:
        """Update user metadata"""
        if room_id in self.room_users and user_id in self.room_users[room_id]:
            self.room_users[room_id][user_id].update(updates)
            return True
        return False

    def get_user_data(self, room_id: str, user_id: str) -> Optional[Dict[str, Any]]:
        """Get user metadata"""
        return self.room_users.get(room_id, {}).get(user_id)

    def get_room_count(self) -> int:
        """Get total number of active rooms"""
        return len(self.rooms)

    def get_total_participants(self) -> int:
        """Get total number of participants across all rooms"""
        return sum(len(room) for room in self.rooms.values())


# Global room manager instance
room_manager = WebRTCRoomManager()


# =============================================================================
# FASTAPI APPLICATION
# =============================================================================

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.VERSION,
    description="Standalone Telehealth API with WebRTC signaling"
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS if settings.CORS_ORIGINS != ["*"] else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =============================================================================
# HEALTH & STATUS ENDPOINTS
# =============================================================================

@app.get("/health")
async def health_check():
    """Health check endpoint"""
    return {"status": "healthy", "service": settings.APP_NAME}


@app.get("/api/telehealth/status")
async def telehealth_status():
    """Get telehealth service status and capabilities"""
    return {
        "status": "operational",
        "version": settings.VERSION,
        "features": {
            "multi_party_calls": True,
            "max_participants": settings.MAX_ROOM_PARTICIPANTS,
            "screen_sharing": True,
            "recording": True,
            "chat": True,
            "file_sharing": True,
            "admin_controls": True,
            "hand_raising": True,
            "reactions": True
        },
        "active_rooms": room_manager.get_room_count(),
        "total_participants": room_manager.get_total_participants(),
        "supported_roles": [role.value for role in UserRole],
        "stun_servers": [
            "stun:stun.l.google.com:19302",
            "stun:stun1.l.google.com:19302"
        ],
        "turn_servers_available": True
    }


# =============================================================================
# AUTHENTICATION ENDPOINTS
# =============================================================================

@app.post("/api/auth/login", response_model=TokenResponse)
async def login(credentials: UserLogin):
    """
    Login and get JWT token.

    Demo users:
    - doctor1 / doctor123
    - patient1 / patient123
    - nurse1 / nurse123
    - specialist1 / specialist123
    """
    user = users_db.get(credentials.username)

    if not user or user["password"] != credentials.password:
        raise HTTPException(status_code=401, detail="Invalid credentials")

    # Generate simple token (use proper JWT in production)
    token = f"{user['id']}:{user['role'].value}:{uuid.uuid4().hex}"

    permissions = [p.value for p in ROLE_PERMISSIONS.get(user["role"], [])]

    return TokenResponse(
        access_token=token,
        expires_in=settings.JWT_EXPIRY_HOURS * 3600,
        user=UserResponse(
            id=user["id"],
            username=user["username"],
            name=user["name"],
            email=user["email"],
            role=user["role"],
            permissions=permissions
        )
    )


@app.post("/api/auth/register", response_model=UserResponse)
async def register(user_data: UserCreate):
    """Register a new user"""
    if user_data.username in users_db:
        raise HTTPException(status_code=400, detail="Username already exists")

    user_id = f"user-{uuid.uuid4().hex[:8]}"

    users_db[user_data.username] = {
        "id": user_id,
        "username": user_data.username,
        "password": user_data.password,  # Hash in production
        "name": user_data.name,
        "email": user_data.email,
        "role": user_data.role
    }

    permissions = [p.value for p in ROLE_PERMISSIONS.get(user_data.role, [])]

    return UserResponse(
        id=user_id,
        username=user_data.username,
        name=user_data.name,
        email=user_data.email,
        role=user_data.role,
        permissions=permissions
    )


@app.get("/api/auth/me")
async def get_current_user(authorization: str = None):
    """Get current user info from token"""
    # Simple token parsing (use proper JWT verification in production)
    if not authorization:
        raise HTTPException(status_code=401, detail="Not authenticated")

    try:
        token = authorization.replace("Bearer ", "")
        parts = token.split(":")
        user_id = parts[0]

        for username, user in users_db.items():
            if user["id"] == user_id:
                permissions = [p.value for p in ROLE_PERMISSIONS.get(user["role"], [])]
                return UserResponse(
                    id=user["id"],
                    username=user["username"],
                    name=user["name"],
                    email=user["email"],
                    role=user["role"],
                    permissions=permissions
                )
    except:
        pass

    raise HTTPException(status_code=401, detail="Invalid token")


# =============================================================================
# ROOM MANAGEMENT ENDPOINTS
# =============================================================================

@app.get("/api/telehealth/rooms")
async def list_rooms():
    """List all active telehealth rooms"""
    rooms = []

    for room_id in room_manager.rooms.keys():
        participants = room_manager.get_room_participants_with_data(room_id)
        metadata = rooms_metadata.get(room_id, {})

        rooms.append({
            "room_id": room_id,
            "name": metadata.get("name", f"Room {room_id}"),
            "participant_count": len(participants),
            "participants": [
                {
                    "user_id": p.get("user_id"),
                    "name": p.get("name", "Unknown"),
                    "role": p.get("role", "patient")
                }
                for p in participants
            ],
            "created_at": metadata.get("created_at", datetime.utcnow().isoformat()),
            "allow_recording": metadata.get("allow_recording", True)
        })

    return {"rooms": rooms, "total": len(rooms)}


@app.get("/api/telehealth/rooms/{room_id}")
async def get_room(room_id: str):
    """Get details of a specific room"""
    if room_id not in room_manager.rooms:
        raise HTTPException(status_code=404, detail="Room not found")

    participants = room_manager.get_room_participants_with_data(room_id)
    metadata = rooms_metadata.get(room_id, {})

    return RoomResponse(
        room_id=room_id,
        name=metadata.get("name", f"Room {room_id}"),
        created_at=metadata.get("created_at", datetime.utcnow().isoformat()),
        participant_count=len(participants),
        participants=participants,
        max_participants=metadata.get("max_participants", settings.MAX_ROOM_PARTICIPANTS),
        allow_recording=metadata.get("allow_recording", True),
        is_private=metadata.get("is_private", False)
    )


@app.post("/api/telehealth/rooms/create", response_model=RoomResponse)
async def create_room(room_data: RoomCreate):
    """Create a new telehealth room"""
    room_id = room_data.room_id or f"room-{uuid.uuid4().hex[:8]}"

    if room_id in room_manager.rooms:
        raise HTTPException(status_code=400, detail="Room already exists")

    # Store room metadata
    rooms_metadata[room_id] = {
        "name": room_data.name,
        "created_at": datetime.utcnow().isoformat(),
        "max_participants": room_data.max_participants,
        "allow_recording": room_data.allow_recording,
        "is_private": room_data.is_private
    }

    return RoomResponse(
        room_id=room_id,
        name=room_data.name,
        created_at=rooms_metadata[room_id]["created_at"],
        participant_count=0,
        participants=[],
        max_participants=room_data.max_participants,
        allow_recording=room_data.allow_recording,
        is_private=room_data.is_private
    )


# =============================================================================
# WEBRTC SIGNALING WEBSOCKET
# =============================================================================

@app.websocket("/ws/webrtc")
async def webrtc_signaling(websocket: WebSocket):
    """
    WebRTC signaling endpoint for video calls.

    Message Types:
    - join: Join a room
    - leave: Leave a room
    - offer/answer/ice-candidate: WebRTC negotiation
    - mute/unmute: Audio control
    - video-on/video-off: Video control
    - chat: In-call messaging
    - file-share/file-data: File transfer
    - recording-started/recording-stopped: Recording sync
    - kick/force-mute/force-disable-video: Admin controls
    - hand-raised/hand-lowered: Participant interactions
    - reaction: Emoji reactions
    - ping/pong: Keep-alive
    """
    await websocket.accept()

    current_room: Optional[str] = None
    current_user: Optional[str] = None

    try:
        while True:
            try:
                data = await asyncio.wait_for(
                    websocket.receive_text(),
                    timeout=settings.WEBSOCKET_PING_INTERVAL * 2
                )
            except asyncio.TimeoutError:
                # Send ping to keep connection alive
                try:
                    await websocket.send_text(json.dumps({"type": "ping"}))
                except:
                    break
                continue

            try:
                message = json.loads(data)
            except json.JSONDecodeError:
                await websocket.send_text(json.dumps({
                    "type": "error",
                    "message": "Invalid JSON"
                }))
                continue

            msg_type = message.get("type")
            room_id = message.get("roomId") or message.get("room_id")

            # Handle ping/pong
            if msg_type == "ping":
                await websocket.send_text(json.dumps({"type": "pong"}))
                continue

            if msg_type == "pong":
                continue

            # Handle join
            if msg_type == "join":
                user_id = message.get("userId") or message.get("user_id") or f"user-{uuid.uuid4().hex[:8]}"
                user_name = message.get("userName") or message.get("user_name") or "Anonymous"
                user_role = message.get("role", "patient")

                # Check room capacity
                if room_id in room_manager.rooms:
                    metadata = rooms_metadata.get(room_id, {})
                    max_participants = metadata.get("max_participants", settings.MAX_ROOM_PARTICIPANTS)
                    if len(room_manager.rooms[room_id]) >= max_participants:
                        await websocket.send_text(json.dumps({
                            "type": "error",
                            "message": "Room is full"
                        }))
                        continue

                # Leave previous room if any
                if current_room and current_user:
                    await room_manager.leave_room(current_room, current_user)
                    await room_manager.broadcast_to_room(current_room, {
                        "type": "user-left",
                        "userId": current_user
                    })

                # Join new room
                existing_participants = await room_manager.join_room(
                    room_id,
                    user_id,
                    websocket,
                    {
                        "name": user_name,
                        "role": user_role
                    }
                )

                current_room = room_id
                current_user = user_id

                # Send room info to the new user
                participants_data = room_manager.get_room_participants_with_data(room_id)
                await websocket.send_text(json.dumps({
                    "type": "room-info",
                    "roomId": room_id,
                    "userId": user_id,
                    "participants": participants_data,
                    "existingParticipants": existing_participants
                }))

                # Notify others
                await room_manager.broadcast_to_room(room_id, {
                    "type": "user-joined",
                    "userId": user_id,
                    "userName": user_name,
                    "role": user_role
                }, exclude_user=user_id)

                logger.info(f"User {user_id} ({user_name}) joined room {room_id}")

            # Handle leave
            elif msg_type == "leave":
                if current_room and current_user:
                    await room_manager.leave_room(current_room, current_user)
                    await room_manager.broadcast_to_room(current_room, {
                        "type": "user-left",
                        "userId": current_user
                    })
                    logger.info(f"User {current_user} left room {current_room}")
                    current_room = None
                    current_user = None

            # Handle WebRTC signaling (offer, answer, ice-candidate)
            elif msg_type in ["offer", "answer", "ice-candidate"]:
                target_user = message.get("to") or message.get("targetUserId")

                if current_room and target_user:
                    # Forward to specific user
                    forwarded = {
                        "type": msg_type,
                        "from": current_user,
                        "payload": message.get("payload") or message.get("data")
                    }
                    if msg_type == "ice-candidate":
                        forwarded["candidate"] = message.get("candidate")

                    await room_manager.send_to_user(current_room, target_user, forwarded)

            # Handle mute/unmute
            elif msg_type in ["mute", "unmute"]:
                if current_room and current_user:
                    is_muted = msg_type == "mute"
                    room_manager.update_user_data(current_room, current_user, {"is_muted": is_muted})
                    await room_manager.broadcast_to_room(current_room, {
                        "type": msg_type,
                        "userId": current_user
                    }, exclude_user=current_user)

            # Handle video on/off
            elif msg_type in ["video-on", "video-off"]:
                if current_room and current_user:
                    is_video_off = msg_type == "video-off"
                    room_manager.update_user_data(current_room, current_user, {"is_video_off": is_video_off})
                    await room_manager.broadcast_to_room(current_room, {
                        "type": msg_type,
                        "userId": current_user
                    }, exclude_user=current_user)

            # Handle screen sharing
            elif msg_type in ["screen-share-started", "screen-share-stopped"]:
                if current_room and current_user:
                    is_sharing = msg_type == "screen-share-started"
                    room_manager.update_user_data(current_room, current_user, {"is_screen_sharing": is_sharing})
                    await room_manager.broadcast_to_room(current_room, {
                        "type": msg_type,
                        "userId": current_user
                    }, exclude_user=current_user)

            # Handle chat messages
            elif msg_type == "chat":
                if current_room and current_user:
                    user_data = room_manager.get_user_data(current_room, current_user)
                    await room_manager.broadcast_to_room(current_room, {
                        "type": "chat",
                        "userId": current_user,
                        "userName": user_data.get("name", "Anonymous") if user_data else "Anonymous",
                        "message": message.get("message", ""),
                        "timestamp": datetime.utcnow().isoformat()
                    })

            # Handle file sharing
            elif msg_type in ["file-share", "file-data"]:
                if current_room:
                    target_user = message.get("to")
                    if target_user:
                        await room_manager.send_to_user(current_room, target_user, {
                            **message,
                            "from": current_user
                        })
                    else:
                        await room_manager.broadcast_to_room(current_room, {
                            **message,
                            "from": current_user
                        }, exclude_user=current_user)

            # Handle recording status
            elif msg_type in ["recording-started", "recording-stopped"]:
                if current_room and current_user:
                    await room_manager.broadcast_to_room(current_room, {
                        "type": msg_type,
                        "userId": current_user,
                        "timestamp": datetime.utcnow().isoformat()
                    })

            # Handle admin controls
            elif msg_type == "kick":
                target_user = message.get("targetUserId")
                if current_room and target_user:
                    # Check if user has kick permission (simplified)
                    user_data = room_manager.get_user_data(current_room, current_user)
                    if user_data and user_data.get("role") in ["doctor", "admin", "specialist"]:
                        await room_manager.send_to_user(current_room, target_user, {
                            "type": "kicked",
                            "by": current_user,
                            "reason": message.get("reason", "Removed by host")
                        })
                        await room_manager.leave_room(current_room, target_user)
                        await room_manager.broadcast_to_room(current_room, {
                            "type": "user-kicked",
                            "userId": target_user,
                            "by": current_user
                        })

            elif msg_type == "force-mute":
                target_user = message.get("targetUserId")
                if current_room and target_user:
                    user_data = room_manager.get_user_data(current_room, current_user)
                    if user_data and user_data.get("role") in ["doctor", "admin", "specialist"]:
                        room_manager.update_user_data(current_room, target_user, {"is_muted": True})
                        await room_manager.send_to_user(current_room, target_user, {
                            "type": "force-muted",
                            "by": current_user
                        })
                        await room_manager.broadcast_to_room(current_room, {
                            "type": "user-force-muted",
                            "userId": target_user,
                            "by": current_user
                        })

            elif msg_type == "force-disable-video":
                target_user = message.get("targetUserId")
                if current_room and target_user:
                    user_data = room_manager.get_user_data(current_room, current_user)
                    if user_data and user_data.get("role") in ["doctor", "admin", "specialist"]:
                        room_manager.update_user_data(current_room, target_user, {"is_video_off": True})
                        await room_manager.send_to_user(current_room, target_user, {
                            "type": "force-video-disabled",
                            "by": current_user
                        })
                        await room_manager.broadcast_to_room(current_room, {
                            "type": "user-video-disabled",
                            "userId": target_user,
                            "by": current_user
                        })

            # Handle hand raising
            elif msg_type in ["hand-raised", "hand-lowered"]:
                if current_room and current_user:
                    is_raised = msg_type == "hand-raised"
                    room_manager.update_user_data(current_room, current_user, {"is_hand_raised": is_raised})
                    await room_manager.broadcast_to_room(current_room, {
                        "type": msg_type,
                        "userId": current_user
                    })

            # Handle reactions
            elif msg_type == "reaction":
                if current_room and current_user:
                    user_data = room_manager.get_user_data(current_room, current_user)
                    await room_manager.broadcast_to_room(current_room, {
                        "type": "reaction",
                        "userId": current_user,
                        "userName": user_data.get("name", "Anonymous") if user_data else "Anonymous",
                        "reaction": message.get("reaction", ""),
                        "timestamp": datetime.utcnow().isoformat()
                    })

            else:
                logger.warning(f"Unknown message type: {msg_type}")

    except WebSocketDisconnect:
        logger.info(f"WebSocket disconnected: user={current_user}, room={current_room}")
    except Exception as e:
        logger.error(f"WebSocket error: {e}")
    finally:
        # Clean up on disconnect
        if current_room and current_user:
            await room_manager.leave_room(current_room, current_user)
            await room_manager.broadcast_to_room(current_room, {
                "type": "user-left",
                "userId": current_user
            })


# =============================================================================
# RECORDING ENDPOINTS
# =============================================================================

@app.post("/api/telehealth/recordings/upload")
async def upload_recording(
    room_id: str = Form(...),
    file: UploadFile = File(...),
    duration: Optional[float] = Form(None),
    uploaded_by: str = Form("anonymous")
):
    """Upload a call recording"""
    # Validate file type
    allowed_types = ["video/webm", "video/mp4", "audio/webm", "audio/mp4"]
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=400, detail=f"Invalid file type. Allowed: {allowed_types}")

    # Check file size
    contents = await file.read()
    size_mb = len(contents) / (1024 * 1024)
    if size_mb > settings.MAX_RECORDING_SIZE_MB:
        raise HTTPException(
            status_code=400,
            detail=f"File too large. Max size: {settings.MAX_RECORDING_SIZE_MB}MB"
        )

    # Generate filename
    timestamp = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
    ext = "webm" if "webm" in file.content_type else "mp4"
    filename = f"{room_id}_{timestamp}.{ext}"
    filepath = settings.RECORDINGS_DIR / filename

    # Save file
    with open(filepath, "wb") as f:
        f.write(contents)

    # Store metadata
    recordings_db[filename] = {
        "filename": filename,
        "room_id": room_id,
        "size_bytes": len(contents),
        "duration_seconds": duration,
        "created_at": datetime.utcnow().isoformat(),
        "uploaded_by": uploaded_by,
        "mime_type": file.content_type
    }

    logger.info(f"Recording uploaded: {filename} ({size_mb:.2f}MB)")

    return RecordingResponse(**recordings_db[filename])


@app.get("/api/telehealth/recordings/{filename}")
async def download_recording(filename: str):
    """Download a recording"""
    filepath = settings.RECORDINGS_DIR / filename

    if not filepath.exists():
        raise HTTPException(status_code=404, detail="Recording not found")

    metadata = recordings_db.get(filename, {})
    media_type = metadata.get("mime_type", "video/webm")

    return FileResponse(
        path=filepath,
        media_type=media_type,
        filename=filename
    )


@app.get("/api/telehealth/recordings")
async def list_recordings(room_id: Optional[str] = None):
    """List all recordings, optionally filtered by room"""
    recordings = list(recordings_db.values())

    if room_id:
        recordings = [r for r in recordings if r["room_id"] == room_id]

    # Sort by creation time (newest first)
    recordings.sort(key=lambda x: x["created_at"], reverse=True)

    return {"recordings": recordings, "total": len(recordings)}


@app.delete("/api/telehealth/recordings/{filename}")
async def delete_recording(filename: str):
    """Delete a recording"""
    filepath = settings.RECORDINGS_DIR / filename

    if not filepath.exists():
        raise HTTPException(status_code=404, detail="Recording not found")

    # Delete file
    filepath.unlink()

    # Remove metadata
    if filename in recordings_db:
        del recordings_db[filename]

    logger.info(f"Recording deleted: {filename}")

    return {"message": "Recording deleted", "filename": filename}


# =============================================================================
# MAIN ENTRY POINT
# =============================================================================

if __name__ == "__main__":
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8001,
        reload=settings.DEBUG,
        ws_ping_interval=settings.WEBSOCKET_PING_INTERVAL,
        ws_ping_timeout=settings.WEBSOCKET_PING_INTERVAL * 2
    )
