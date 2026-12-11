export type Role = 'owner' | 'editor' | 'viewer';

export interface Segment {
  strokeId: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  color: string;
  size: number;
}

export interface RoomUser {
  id: string; // socket id (changes on every connection)
  userId: string; // database id (stable)
  name: string;
  color: string;
  role: Role;
}

export interface ChatMessage {
  id: string;
  userId: string;
  name: string;
  text: string;
  at: number;
}

export interface CursorData {
  id: string;
  name: string;
  color: string;
  x: number; // 0..1
  y: number; // 0..1
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
}

export interface InitPayload {
  segments: Segment[];
  messages: ChatMessage[];
  me: { id: string; color: string; role: Role };
}
