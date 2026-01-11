"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Video, Users, Shield, Mic, MonitorUp, MessageSquare } from "lucide-react";

export default function HomePage() {
  const router = useRouter();
  const [roomId, setRoomId] = useState("");
  const [userName, setUserName] = useState("");
  const [role, setRole] = useState("patient");
  const [isJoining, setIsJoining] = useState(false);

  const handleJoinRoom = () => {
    if (!roomId.trim() || !userName.trim()) {
      alert("Please enter both Room ID and your name");
      return;
    }

    setIsJoining(true);

    // Navigate to telehealth page with query params
    const params = new URLSearchParams({
      roomId: roomId.trim(),
      userName: userName.trim(),
      role: role,
    });

    router.push(`/telehealth?${params.toString()}`);
  };

  const generateRoomId = () => {
    const id = `room-${Math.random().toString(36).substring(2, 8)}`;
    setRoomId(id);
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-muted flex items-center justify-center p-4">
      <div className="w-full max-w-4xl">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="flex items-center justify-center gap-3 mb-4">
            <Video className="h-12 w-12 text-primary" />
            <h1 className="text-4xl font-bold">Telehealth</h1>
          </div>
          <p className="text-muted-foreground text-lg">
            Secure video consultations for healthcare professionals and patients
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          {/* Join Room Card */}
          <Card className="shadow-lg">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5" />
                Join a Consultation
              </CardTitle>
              <CardDescription>
                Enter the room ID shared by your healthcare provider
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="roomId">Room ID</Label>
                <div className="flex gap-2">
                  <Input
                    id="roomId"
                    placeholder="Enter room ID"
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value)}
                  />
                  <Button variant="outline" onClick={generateRoomId}>
                    Generate
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="userName">Your Name</Label>
                <Input
                  id="userName"
                  placeholder="Enter your name"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="role">Your Role</Label>
                <Select value={role} onValueChange={setRole}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select your role" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="patient">Patient</SelectItem>
                    <SelectItem value="doctor">Doctor</SelectItem>
                    <SelectItem value="nurse">Nurse</SelectItem>
                    <SelectItem value="specialist">Specialist</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Button
                className="w-full"
                size="lg"
                onClick={handleJoinRoom}
                disabled={isJoining || !roomId.trim() || !userName.trim()}
              >
                {isJoining ? "Joining..." : "Join Consultation"}
              </Button>
            </CardContent>
          </Card>

          {/* Features Card */}
          <Card className="shadow-lg">
            <CardHeader>
              <CardTitle>Features</CardTitle>
              <CardDescription>
                Enterprise-grade telehealth capabilities
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <div className="p-2 bg-primary/10 rounded-lg">
                    <Video className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-medium">HD Video Calls</h3>
                    <p className="text-sm text-muted-foreground">
                      Crystal clear video with adaptive quality
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="p-2 bg-primary/10 rounded-lg">
                    <Users className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-medium">Multi-Party Calls</h3>
                    <p className="text-sm text-muted-foreground">
                      Up to 10 participants per consultation
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="p-2 bg-primary/10 rounded-lg">
                    <MonitorUp className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-medium">Screen Sharing</h3>
                    <p className="text-sm text-muted-foreground">
                      Share medical images and documents
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="p-2 bg-primary/10 rounded-lg">
                    <MessageSquare className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-medium">In-Call Chat</h3>
                    <p className="text-sm text-muted-foreground">
                      Text messaging during consultations
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="p-2 bg-primary/10 rounded-lg">
                    <Mic className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-medium">Call Recording</h3>
                    <p className="text-sm text-muted-foreground">
                      Record sessions for documentation
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="p-2 bg-primary/10 rounded-lg">
                    <Shield className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-medium">HIPAA Compliant</h3>
                    <p className="text-sm text-muted-foreground">
                      End-to-end encryption for patient privacy
                    </p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Demo Credentials */}
        <Card className="mt-6 bg-muted/50">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Demo Accounts</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
              <div>
                <p className="font-medium">Doctor</p>
                <p className="text-muted-foreground">doctor1 / doctor123</p>
              </div>
              <div>
                <p className="font-medium">Patient</p>
                <p className="text-muted-foreground">patient1 / patient123</p>
              </div>
              <div>
                <p className="font-medium">Nurse</p>
                <p className="text-muted-foreground">nurse1 / nurse123</p>
              </div>
              <div>
                <p className="font-medium">Specialist</p>
                <p className="text-muted-foreground">specialist1 / specialist123</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Footer */}
        <p className="text-center text-muted-foreground text-sm mt-8">
          Powered by WebRTC for secure peer-to-peer communication
        </p>
      </div>
    </div>
  );
}
